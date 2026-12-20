// Sincronización con el servidor de casa (PocketBase). Contrato: docs/direccion-creativa.md §10.7.
// SIN PROBAR contra un servidor real: ver docs/backend-notas.md.
//
// Primero local: toda escritura va a IndexedDB y marca la fila `_sync = "pendiente"` (esa es la cola).
// Aquí se sube la cola (talleres → vehículos → mantenimientos → lecturas_km → fotos, y al final los
// ficheros de las fotos) y se baja lo nuevo del servidor por cursor `updated`. Último en escribir gana
// por fila: `actualizado_en` (hora corregida con el desfase del servidor) y, si empata, `dispositivo` mayor.
// Estar fuera de casa NO es un error: es fase "fuera" y los cambios quedan pendientes.
import * as ajustes from "./ajustes.js";
import { tx, req, leer, SINCRONIZABLES } from "./db.js";
import { cambios, emitir } from "./eventos.js";
import { pocketbase as ad } from "./adaptador-pocketbase.js";
import { guardarBlobDescargado } from "./fotos.js";
import { kmFecha } from "../dominio/calculos.js";

/* ---------- Estado visible para la UI ---------- */
const st = { configurado: false, url: "", sesion: null, fase: "sin_configurar", ultima: null, pendientes: 0, errores: 0, mensaje: "" };
const oyentes = new Map();
let ultimoIntento = 0, fallos = 0, noAntes = 0, enCurso = null, descartados = 0;

/** Foto fija del estado para pintar la fila «Servidor de casa» (§8). Síncrona. */
export function estado() {
  return { ...st, sesion: st.sesion ? { ...st.sesion } : null };
}

/**
 * Escucha eventos. `on("estado", fn)` recibe el estado en cada cambio de fase, de pendientes o de
 * `ultima`; `on("terminada", fn)` recibe el resultado de cada ronda. Devuelve la función para quitar la escucha.
 */
export function on(tipo, fn) {
  if (!oyentes.has(tipo)) oyentes.set(tipo, new Set());
  oyentes.get(tipo).add(fn);
  return () => oyentes.get(tipo)?.delete(fn);
}
function avisar(tipo, datos) {
  for (const fn of oyentes.get(tipo) || []) {
    try {
      fn(datos);
    } catch (e) {
      console.error(e);
    }
  }
}
const emitirEstado = () => avisar("estado", estado());
function poner(fase, mensaje = "") {
  st.fase = fase;
  st.mensaje = mensaje;
  emitirEstado();
}

const cfg = async () => (await ajustes.obtener("sync", {})) || {};
const parche = async (p) => ajustes.guardar("sync", { ...(await cfg()), ...p });
const origen = () => (typeof location !== "undefined" ? location.origin : "");

/** Lee la configuración guardada y la refleja en el estado */
async function cargar() {
  const c = await cfg();
  st.configurado = !!(c.url || c.token);
  st.url = c.url || origen();
  st.sesion = c.token ? { usuario: c.usuario || "" } : null;
  st.ultima = c.ultima || null;
  if (!c.token && ["inactivo", "sin_configurar", "sesion_caducada"].includes(st.fase)) st.fase = c.url ? "inactivo" : "sin_configurar";
  if (c.token && st.fase === "sin_configurar") st.fase = "inactivo";
}

/** Cuenta lo pendiente (filas y ficheros) y los errores. Actualiza el estado. */
async function contar() {
  const r = await tx(SINCRONIZABLES, "readonly", async (s) => {
    let p = 0, e = 0;
    for (const n of SINCRONIZABLES) {
      p += await req(s[n].index("_sync").count("pendiente"));
      e += await req(s[n].index("_sync").count("error"));
    }
    for (const f of await req(s.fotos.getAll())) if (f._fichero === "pendiente" && f._sync === "ok" && !f.borrado && f.blob) p++;
    return { p, e };
  });
  const cambio = r.p !== st.pendientes || r.e !== st.errores;
  st.pendientes = r.p;
  st.errores = r.e;
  if (cambio) emitirEstado();
  return r.p;
}

/** Nº de cambios sin enviar (filas pendientes + ficheros de fotos por subir) */
export const pendientes = () => contar();

/* ---------- Configuración y sesión ---------- */
/** Guarda la dirección del servidor (por defecto, el origen de la app) y comprueba que responde. → {ok, mensaje} */
export async function configurar({ url } = {}) {
  let u = String(url ?? "").trim() || origen();
  if (!/^https?:\/\//i.test(u)) u = "https://" + u;
  try {
    u = new URL(u).origin;
  } catch (_) {
    return { ok: false, mensaje: "Esa dirección no es válida" };
  }
  // La dirección solo se guarda si el servidor responde (así una errata no deja la app atascada)
  const s = await ad.saludEn(u, { manual: true });
  if (!s.ok) return { ok: false, mensaje: s.actualizar ? "Hay una versión nueva de la app" : "No encuentro el servidor de casa" };
  const c = await cfg();
  if (c.url && c.url !== u) {
    // otro servidor: la sesión y los cursores del anterior no valen y el nuevo no tiene nuestros datos
    await parche({ url: u, token: "", usuario: "", cursores: {}, sincronizado: false, ultima: null });
    await marcarTodoPendiente();
  } else await parche({ url: u });
  await cargar();
  await contar().catch(() => {});
  emitirEstado();
  return { ok: true, mensaje: "Servidor de casa encontrado" };
}

/**
 * Olvida el servidor en este móvil: borra dirección, sesión y cursores y vuelve a «Sin configurar».
 * NO borra datos locales (quedan marcados como pendientes por si algún día se conecta a otro servidor).
 */
export async function olvidarServidor() {
  await parche({ url: "", token: "", usuario: "", cursores: {}, sincronizado: false, ultima: null });
  await marcarTodoPendiente();
  fallos = 0;
  noAntes = 0;
  st.fase = "sin_configurar";
  await cargar();
  st.mensaje = "";
  await contar().catch(() => {});
  emitirEstado();
}

/** Vuelve a marcar como pendiente todo lo ya enviado (sin cambiar su fecha), para enviarlo a un servidor nuevo */
async function marcarTodoPendiente() {
  await tx(SINCRONIZABLES, "readwrite", async (s) => {
    for (const n of SINCRONIZABLES) {
      for (const f of await req(s[n].getAll())) {
        if (f._sync !== "ok" && f._sync !== "error") continue;
        const nueva = { ...f, _sync: "pendiente", _nuevo: true };
        delete nueva._error;
        if (n === "fotos" && f.blob && !f.borrado) {
          nueva._fichero = "pendiente";
          delete nueva.archivo;
        }
        await req(s[n].put(nueva));
      }
    }
  });
}

/** Entra con correo y contraseña y lanza la primera sincronización. → {ok, mensaje} */
export async function iniciarSesion({ correo, contrasena } = {}) {
  if (!correo || !contrasena) return { ok: false, mensaje: "Escribe el correo y la contraseña" };
  const previa = await cfg();
  if (!previa.url) await parche({ url: origen() });
  try {
    await ad.login(String(correo).trim(), String(contrasena));
  } catch (e) {
    return { ok: false, mensaje: e.message || "No he podido entrar" };
  }
  // otra cuenta: se descarga todo de nuevo (los cursores eran de la anterior)
  if (previa.usuario && previa.usuario !== String(correo).trim()) await parche({ cursores: {}, sincronizado: false });
  fallos = 0;
  noAntes = 0;
  await cargar();
  poner("inactivo");
  sincronizar({ manual: true });
  return { ok: true, mensaje: "Has entrado" };
}

/** Cierra la sesión en este móvil: borra el token y los cursores. NO borra datos locales. */
export async function cerrarSesion() {
  await parche({ token: "", usuario: "", cursores: {}, sincronizado: false });
  await cargar();
  st.mensaje = "";
  emitirEstado();
}

/* ---------- Una ronda ---------- */
const VACIO = { ok: false, subidos: 0, bajados: 0, conflictos: 0, errores: 0 };
const espera = (n) => [5000, 30000, 120000][Math.min(Math.max(n, 1), 3) - 1];
const gana = (a, b) => (a.actualizado_en !== b.actualizado_en ? a.actualizado_en > b.actualizado_en : String(a.dispositivo || "") > String(b.dispositivo || ""));

/**
 * Una ronda: salud → desfase → subida de la cola → subida de ficheros → bajada incremental.
 * Si ya hay una en curso devuelve esa (no se solapan; entre pestañas, con navigator.locks).
 * @returns {{ok, subidos, bajados, conflictos, errores}}
 */
export function sincronizar({ manual = false } = {}) {
  if (enCurso) return enCurso;
  enCurso = conCerrojo(() => ejecutar(manual))
    .catch((e) => {
      console.warn("Sincronización interrumpida", e);
      poner("error", "No se ha podido sincronizar");
      return { ...VACIO };
    })
    .finally(() => {
      enCurso = null;
    });
  return enCurso;
}

function conCerrojo(fn) {
  if (typeof navigator !== "undefined" && navigator.locks?.request) {
    return navigator.locks.request("taller-sync", { ifAvailable: true }, (lock) => (lock ? fn() : { ...VACIO }));
  }
  return fn();
}

async function ejecutar(manual) {
  const c = await cfg();
  if (!c.token) {
    await cargar();
    emitirEstado();
    return { ...VACIO };
  }
  ultimoIntento = Date.now();
  descartados = 0;
  const r = { ok: false, subidos: 0, bajados: 0, conflictos: 0, errores: 0 };
  if (manual) poner("sincronizando");

  const fuera = (actualizar) => {
    fallos++;
    noAntes = Date.now() + espera(fallos);
    poner(actualizar ? "actualizar_app" : manual ? "sin_servidor" : "fuera");
  };

  const s = await ad.salud({ manual });
  if (!s.ok) {
    fuera(s.actualizar);
    await contar();
    return r;
  }
  const hora = Date.parse(s.hora);
  if (!Number.isNaN(hora)) await ajustes.fijarDesfase(hora - Date.now());
  poner("sincronizando");

  // Primera ronda (cursores vacíos): primero se BAJA lo del servidor, para que lo que haya allí gane a lo que
  // este móvil sembró (p. ej. los datos iniciales) y no se pise nada.
  const primera = !c.sincronizado;
  let bajado = false;
  if (primera) {
    try {
      await bajarTodo(r);
      bajado = true;
    } catch (e) {
      if (e.auth) poner("sesion_caducada");
      else fuera(false);
      await contar();
      return r;
    }
  }

  let corte = await subirCola(manual, r);
  if (!corte) corte = await subirFicheros(r);
  if (corte === "auth") {
    poner("sesion_caducada");
    await contar();
    return r;
  }
  if (corte === "red") {
    fuera(false);
    await contar();
    return r;
  }

  if (!bajado) {
    try {
      await bajarTodo(r);
    } catch (e) {
      if (e.auth) poner("sesion_caducada");
      else fuera(false);
      await contar();
      return r;
    }
  }
  await reconciliarKm().catch((e) => console.warn("reconciliarKm", e));

  fallos = 0;
  noAntes = 0;
  const ultima = new Date().toISOString();
  await parche({ ultima, sincronizado: true });
  st.ultima = ultima;
  await contar();
  const mensaje = descartados ? "Se ha conservado el cambio más reciente" : "";
  if (st.errores) poner("error", st.errores === 1 ? "1 cambio no se pudo enviar" : `${st.errores} cambios no se pudieron enviar`);
  else poner("ok", mensaje);
  r.ok = true;
  r.errores = st.errores;
  avisar("terminada", { ...r, descartados });
  precargarCoches().catch(() => {});
  return r;
}

/* ---------- Subida ---------- */
const porOrden = (a, b) => (a.actualizado_en < b.actualizado_en ? -1 : a.actualizado_en > b.actualizado_en ? 1 : 0);

async function filasPendientes(col, incluirErrores) {
  return tx([col], "readonly", async (s) => {
    const ix = s[col].index("_sync");
    const xs = await req(ix.getAll("pendiente"));
    if (incluirErrores) xs.push(...(await req(ix.getAll("error"))));
    return xs;
  });
}

/** Marca la fila como enviada, salvo que se editara mientras subía (entonces sigue pendiente) */
async function marcarSubida(col, enviada) {
  await tx([col], "readwrite", async (s) => {
    const f = await req(s[col].get(enviada.id));
    if (!f) return;
    const nueva = { ...f, _nuevo: false };
    if (f.actualizado_en === enviada.actualizado_en) {
      nueva._sync = "ok";
      delete nueva._error;
      if (col === "fotos" && (f.borrado || !f.blob)) nueva._fichero = "ok";
    }
    await req(s[col].put(nueva));
  });
}
async function marcarError(col, id, mensaje) {
  await tx([col], "readwrite", async (s) => {
    const f = await req(s[col].get(id));
    if (f) await req(s[col].put({ ...f, _sync: "error", _error: mensaje || "No se pudo enviar" }));
  });
}

async function rebasar(col, id, tsServidor) {
  const ms = Date.parse(tsServidor);
  if (Number.isNaN(ms)) return;
  const nuevo = new Date(ms + 1).toISOString();
  await tx([col], "readwrite", async (s) => {
    const f = await req(s[col].get(id));
    if (f && f._sync === "pendiente") await req(s[col].put({ ...f, actualizado_en: nuevo }));
  });
}

/** Sube las filas pendientes por orden de colección. Devuelve null o el motivo de corte ("red" | "auth"). */
async function subirCola(manual, r) {
  for (const col of SINCRONIZABLES) {
    const filas = (await filasPendientes(col, manual)).sort(porOrden);
    for (const fila of filas) {
      const res = await ad.subir(col, fila);
      if (res.estado === "ok") {
        await marcarSubida(col, fila);
        r.subidos++;
      } else if (res.estado === "conflicto") {
        // el servidor tiene algo más reciente (409): se adopta, salvo que lo local sea aún más nuevo
        const l = await aplicarLote(col, [res.registro]); // cuenta el descarte en `descartados` si lo local era más viejo
        // Si lo local sigue pareciendo más nuevo pero el servidor lo rechaza (reloj de este móvil adelantado), se
        // «rebasa» justo después de la versión del servidor para que la próxima ronda sí la acepte (sin bucle infinito)
        if (l.descartadas) await rebasar(col, fila.id, res.registro.actualizado_en);
        r.conflictos++;
      } else if (res.estado === "error") {
        await marcarError(col, fila.id, res.mensaje);
        r.errores++;
      } else return res.estado;
    }
  }
  return null;
}

/** Sube los ficheros de las fotos cuyo registro ya está en el servidor */
async function subirFicheros(r) {
  const fotos = await tx(["fotos"], "readonly", (s) => req(s.fotos.getAll()));
  for (const f of fotos) {
    if (f._fichero !== "pendiente" || f._sync !== "ok" || f.borrado || !f.blob) continue;
    const res = await ad.subirFichero(f.id, f.blob);
    if (res.estado === "ok") {
      await tx(["fotos"], "readwrite", async (s) => {
        const g = await req(s.fotos.get(f.id));
        if (g) await req(s.fotos.put({ ...g, _fichero: "ok", archivo: res.archivo || g.archivo || "" }));
      });
      r.subidos++;
    } else if (res.estado === "error") {
      await marcarError("fotos", f.id, res.mensaje);
      r.errores++;
    } else return res.estado;
  }
  return null;
}

/* ---------- Bajada ---------- */
/**
 * Aplica registros del servidor a IndexedDB. Una fila local pendiente y más reciente se conserva;
 * en otro caso gana el servidor. → {aplicadas, descartadas} (descartadas = cambios locales que se conservaron).
 */
async function aplicarLote(col, registros) {
  let aplicadas = 0, descartadas = 0;
  if (!registros.length) return { aplicadas, descartadas };
  await tx([col], "readwrite", async (s) => {
    for (const rec of registros) {
      const local = await req(s[col].get(rec.id));
      if (local && local._sync === "pendiente" && gana(local, rec)) {
        descartadas++;
        continue;
      }
      const { _updated, ...limpio } = rec;
      const perdido = local && local._sync === "pendiente"; // se descarta un cambio local más viejo
      if (local && local._sync === "ok" && local.actualizado_en === limpio.actualizado_en && local.dispositivo === limpio.dispositivo && (col !== "fotos" || (local.archivo || "") === (limpio.archivo || ""))) continue; // ya lo tenemos (no se reescribe cada ronda)
      const fila = { ...limpio, _sync: "ok", _nuevo: false };
      if (col === "fotos") {
        fila.blob = fila.borrado ? null : local?.blob ?? null;
        fila._fichero = fila.blob && local?._fichero === "pendiente" && !fila.archivo ? "pendiente" : "ok";
        if (!fila.archivo && local?.archivo) fila.archivo = local.archivo;
      }
      await req(s[col].put(fila));
      aplicadas++;
      if (perdido) descartados++;
    }
  });
  if (aplicadas) emitir(col, null, "sync");
  return { aplicadas, descartadas };
}

async function bajarTodo(r) {
  const ini = await cfg();
  const cursores = { ...(ini.cursores || {}) };
  for (const col of SINCRONIZABLES) {
    const { registros, cursor } = await ad.bajar(col, cursores[col] || "");
    const l = await aplicarLote(col, registros);
    r.bajados += l.aplicadas;
    descartados += l.descartadas;
    cursores[col] = cursor || cursores[col] || "";
    // Si a mitad de la ronda se cerró sesión, se olvidó el servidor o se cambió de cuenta, los cursores
    // viejos no se vuelven a escribir (con otro servidor o cuenta harían saltarse filas)
    const ya = await cfg();
    if (!ya.token || ya.url !== ini.url || ya.usuario !== ini.usuario) return;
    await parche({ cursores });
  }
}

/* ---------- Fotos bajo demanda ---------- */
const bajando = new Map();

/** Descarga el fichero de una foto del servidor, lo guarda en IndexedDB y devuelve el Blob (o null). Lo usa fotos.url(). */
export function descargarFoto(id, { avisar: avisar_ = false } = {}) {
  if (!bajando.has(id)) {
    bajando.set(
      id,
      (async () => {
        const c = await cfg();
        if (!c.token) return null;
        const fila = await leer("fotos", id);
        if (!fila || fila.borrado || !fila.archivo) return null;
        if (fila.blob) return fila.blob;
        const blob = await ad.descargarFichero(id, fila.archivo);
        if (blob) {
          await guardarBlobDescargado(id, blob);
          if (avisar_) emitir("fotos", id, "sync"); // la UI repinta al llegar
        }
        return blob;
      })().finally(() => bajando.delete(id)),
    );
  }
  return bajando.get(id);
}

/** Tras sincronizar, baja las fotos de los coches (salen en la portada) */
async function precargarCoches() {
  const { vs } = await tx(["vehiculos"], "readonly", async (s) => ({ vs: await req(s.vehiculos.getAll()) }));
  for (const v of vs) {
    if (v.borrado || !v.fotoId) continue;
    const f = await leer("fotos", v.fotoId);
    if (f && !f.borrado && !f.blob && f.archivo) await descargarFoto(v.fotoId, { avisar: true });
  }
}

/** Nunca retrocede km/kmFecha: si hay una lectura (de lecturas_km o de un mantenimiento) más reciente que la del
 *  vehículo —típico tras bajar una versión vieja de la fila del vehículo—, la adopta y la deja pendiente. */
async function reconciliarKm() {
  const s = await ajustes.sello();
  let cambios_ = 0;
  await tx(["vehiculos", "lecturas_km", "mantenimientos"], "readwrite", async (st_) => {
    const vs = (await req(st_.vehiculos.getAll())).filter((v) => !v.borrado);
    const ls = (await req(st_.lecturas_km.getAll())).filter((l) => !l.borrado);
    const ms = (await req(st_.mantenimientos.getAll())).filter((m) => !m.borrado && m.km != null);
    for (const v of vs) {
      const lect = [...ls.filter((l) => l.vid === v.id), ...ms.filter((m) => m.vid === v.id)];
      let mejor = null;
      for (const x of lect) if (!mejor || x.fecha > mejor.fecha || (x.fecha === mejor.fecha && x.km > mejor.km)) mejor = x;
      if (!mejor) continue;
      const f = kmFecha({ records: ms.filter((m) => m.vid === v.id) }, v);
      if (!f || mejor.fecha > f) {
        await req(st_.vehiculos.put(ajustes.sellar({ ...v, km: mejor.km, kmFecha: mejor.fecha }, s, v)));
        cambios_++;
      }
    }
  });
  if (cambios_) emitir("vehiculos", null, "sync");
}

/* ---------- Arranque y disparadores (solo con la app abierta, no en el service worker) ---------- */
let listoP = null;
export const listo = () => listoP;

/** Carga la configuración y engancha los disparadores. Se llama sola al importar el módulo en la página. */
export function iniciar() {
  if (listoP) return listoP;
  listoP = (async () => {
    await cargar();
    await contar().catch(() => {});
    emitirEstado();
    if (typeof window === "undefined") return;

    const intentar = (manual = false) => {
      if (!st.sesion) return;
      if (!manual && Date.now() < noAntes) return;
      sincronizar({ manual }).catch(() => {});
    };
    window.addEventListener("online", () => intentar());
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) intentar();
    });
    // cada 60 s si hay pendientes, cada 5 min si no
    setInterval(() => {
      if (document.hidden || !st.sesion || enCurso) return;
      const cada = st.pendientes > 0 ? 60000 : 300000;
      if (Date.now() - ultimoIntento >= cada) intentar();
    }, 15000);
    // tras guardar algo: intento rápido
    let t = null;
    cambios.addEventListener("cambio", (e) => {
      if (e.detail?.accion === "sync") return;
      contar().catch(() => {});
      if (!st.sesion) return;
      clearTimeout(t);
      t = setTimeout(() => intentar(), 1500);
    });
    if (st.sesion) intentar();
  })();
  return listoP;
}

if (typeof window !== "undefined") iniciar();

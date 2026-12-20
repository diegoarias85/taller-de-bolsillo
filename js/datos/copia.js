// Copia de seguridad: exportar / importar en el formato v3 del prototipo
//   { app:"taller-de-bolsillo", version:3, exportado, db:{ vehicles, records, talleres, ultimaCopia } }
// con las fotos como data URL. Al importar, los ids antiguos del prototipo (mazda, r1733…, w…) se
// convierten de forma DETERMINISTA a los ids de §10.8 y se reescriben todas las referencias.
// Restaurar es atómico (una sola transacción de IndexedDB: o todo o nada).
import { tx, req, ErrorDatos, SINCRONIZABLES } from "./db.js";
import { sello, sellar, guardar as guardarAjuste, obtener as obtenerAjuste } from "./ajustes.js";
import { emitir } from "./eventos.js";
import { cargarTodo } from "./instantanea.js";
import { blobADataURL, dataURLABlob, obtenerBlob } from "./fotos.js";
import { alPrimerGuardado } from "./almacenamiento.js";
import { nuevoId, slug, ID_PROTOTIPO, compararNatural } from "./ids.js";
import { hoyISO } from "../dominio/formato.js";
import { SEMILLA } from "../config.js";

const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const invalida = (m = "Ese archivo no es una copia de Taller de Bolsillo") => new ErrorDatos("copia-invalida", m);
const esObjeto = (x) => x && typeof x === "object" && !Array.isArray(x);
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0); // independiente del idioma

/* ============================ Validar ============================ */
function validar(datos) {
  if (!esObjeto(datos) || !Array.isArray(datos.vehicles) || !Array.isArray(datos.records)) throw invalida();
  const fechaOk = (x) => x == null || x === "" || RE_FECHA.test(String(x));
  for (const v of datos.vehicles) {
    if (!esObjeto(v) || typeof v.id !== "string" || typeof v.nombre !== "string") throw invalida();
    // el color acaba dentro de atributos y SVG: solo #hex
    if (v.color != null && v.color !== "" && !/^#[0-9a-fA-F]{3,8}$/.test(String(v.color))) throw invalida("Hay un color no válido en la copia");
    if (!fechaOk(v.itv) || !fechaOk(v.kmFecha) || !fechaOk(v.kmPospuesto) || (esObjeto(v.seguro) && !fechaOk(v.seguro.vence))) throw invalida("Hay una fecha no válida en la copia");
    if (v.kmLog != null && (!Array.isArray(v.kmLog) || v.kmLog.some((l) => !esObjeto(l) || !RE_FECHA.test(String(l.fecha)) || !Number.isFinite(Number(l.km))))) throw invalida("Hay una lectura de km no válida en la copia");
  }
  if (datos.ultimaCopia != null && !fechaOk(datos.ultimaCopia)) throw invalida("Hay una fecha no válida en la copia");
  for (const r of datos.records) {
    if (!esObjeto(r) || typeof r.id !== "string" || typeof r.vid !== "string" || !RE_FECHA.test(String(r.fecha)) || !Array.isArray(r.tareas)) throw invalida();
    // km y coste entran en los cálculos de avisos y gastos: o vacíos o números
    if ([r.km, r.coste].some((x) => x != null && x !== "" && !Number.isFinite(Number(x)))) throw invalida("Hay un número no válido en la copia");
  }
  if (datos.talleres != null && (!Array.isArray(datos.talleres) || datos.talleres.some((t) => !esObjeto(t) || typeof t.nombre !== "string"))) throw invalida();
}

const nFotosFacturas = (datos) => datos.records.reduce((a, r) => a + (Array.isArray(r.fotos) ? r.fotos.length : 0), 0);
const nFotosPapeles = (datos) => datos.vehicles.reduce((a, v) => a + Object.values(v.docs || {}).reduce((b, xs) => b + (Array.isArray(xs) ? xs.length : 0), 0), 0);

/**
 * Lee un archivo de copia (File/Blob o texto) y lo valida. Lanza `copia-invalida`.
 * @returns {{resumen:{vehiculos:number, nombres:string[], registros:number, fotos:number, fotosPapeles:number, ultimaCopia:string|null}, datos:object}}
 *   `fotos` = fotos de facturas (como el texto del prototipo); `datos` es lo que se pasa a restaurar().
 */
export async function leerCopia(file) {
  let json;
  try {
    const txt = typeof file === "string" ? file : await file.text();
    json = JSON.parse(txt);
  } catch (_) {
    throw invalida();
  }
  const datos = esObjeto(json) && esObjeto(json.db) ? json.db : json;
  validar(datos);
  const facturas = nFotosFacturas(datos), papeles = nFotosPapeles(datos);
  const enCopia = facturas + papeles + datos.vehicles.filter((v) => typeof v.foto === "string" && v.foto).length;
  let actuales = 0;
  try {
    actuales = (await tx(["fotos"], "readonly", (s) => req(s.fotos.getAll()))).filter((f) => !f.borrado && !/^fot-tmp-/.test(f.id)).length;
  } catch (_) {
    /* sin acceso a la base: no se puede comparar */
  }
  return {
    resumen: {
      vehiculos: datos.vehicles.length,
      nombres: datos.vehicles.map((v) => v.nombre),
      registros: datos.records.length,
      fotos: facturas,
      fotosPapeles: papeles,
      fotosEnCopia: enCopia, // todas las fotos que trae la copia
      fotosActuales: actuales, // fotos que hay ahora en este móvil
      fotosQueSePierden: Math.max(0, actuales - enCopia), // restaurar borrará esas (también en el servidor y en los demás móviles)
      ultimaCopia: datos.ultimaCopia ?? null,
    },
    datos,
  };
}

/* ====================== Convertir ids (pura) ====================== */
/**
 * Convierte una `db` del prototipo (o de esta app) a filas con ids §10.8. Función pura y determinista:
 * el mismo contenido da siempre los mismos ids, aunque cambie el orden de las filas.
 *  - vehículos: mazda→veh-mazda-cx5, kia→veh-kia-picanto, t3→veh-vw-t3; el resto, veh-<nombre>.
 *  - registros: mnt-<vehículo>-<AAAAMMDD>-<nn>; nn por orden «natural» del id antiguo (k18 < k19).
 *  - talleres: tal-<nombre>; lecturas de km (kmLog): km-<vehículo>-<AAAAMMDD>.
 *  - fotos: fot-<vehículo>-coche-01, fot-<vehículo>-<papel>-<nn>, fot-<registro>-factura-<nn>.
 * Los ids que ya están en el formato nuevo se respetan. Las fotos salen como `origen` (data URL o URL).
 */
export function convertirCopia(datos) {
  const vehs = datos.vehicles, recs = datos.records, tals = datos.talleres || [];

  /* vehículos */
  const usadosVeh = new Set(), mapaVeh = new Map();
  for (const v of vehs) {
    const fijo = ID_PROTOTIPO[v.id] || (/^veh-[a-z0-9-]+$/.test(v.id) ? v.id : null);
    if (fijo) {
      mapaVeh.set(v.id, fijo);
      usadosVeh.add(fijo);
    }
  }
  vehs
    .filter((v) => !mapaVeh.has(v.id))
    .sort((a, b) => compararNatural(a.id, b.id))
    .forEach((v) => {
      const id = nuevoId("vehiculo", { nombre: v.nombre }, usadosVeh);
      usadosVeh.add(id);
      mapaVeh.set(v.id, id);
    });
  const vehDe = (vid) => mapaVeh.get(vid) || "veh-" + slug(vid);

  /* registros */
  const usadosMnt = new Set(), idsMnt = new Array(recs.length).fill(null);
  recs.forEach((r, i) => {
    if (/^mnt-[a-z0-9-]+$/.test(r.id)) {
      idsMnt[i] = r.id;
      usadosMnt.add(r.id);
    }
  });
  recs
    .map((r, i) => i)
    .filter((i) => !idsMnt[i])
    .sort((a, b) => {
      const x = recs[a], y = recs[b];
      return cmp(vehDe(x.vid), vehDe(y.vid)) || cmp(x.fecha, y.fecha) || compararNatural(x.id, y.id) || a - b;
    })
    .forEach((i) => {
      idsMnt[i] = nuevoId("mantenimiento", { vehiculo: vehDe(recs[i].vid), fecha: recs[i].fecha }, usadosMnt);
      usadosMnt.add(idsMnt[i]);
    });

  /* talleres */
  const usadosTal = new Set(), idsTal = new Array(tals.length).fill(null);
  tals.forEach((t, i) => {
    if (typeof t.id === "string" && /^tal-[a-z0-9-]+$/.test(t.id)) {
      idsTal[i] = t.id;
      usadosTal.add(t.id);
    }
  });
  tals
    .map((t, i) => i)
    .filter((i) => !idsTal[i])
    .sort((a, b) => compararNatural(String(tals[a].id ?? ""), String(tals[b].id ?? "")) || a - b)
    .forEach((i) => {
      idsTal[i] = nuevoId("taller", { nombre: tals[i].nombre }, usadosTal);
      usadosTal.add(idsTal[i]);
    });

  /* fotos */
  const usadosFot = new Set(), fotos = [];
  const origenOk = (x) => typeof x === "string" && x.length > 0;
  const nuevaFoto = (origen, tipo, dueno, categoria, recorte, idFijo) => {
    const id = idFijo && /^fot-[a-z0-9-]+$/.test(idFijo) && !/^fot-tmp-/.test(idFijo) && !usadosFot.has(idFijo) ? idFijo : nuevoId("foto", { tipo, dueno, categoria }, usadosFot);
    usadosFot.add(id);
    fotos.push({ id, tipo, dueno, recorte: !!recorte, origen });
    return id;
  };

  const vehiculos = [], lecturas = [];
  vehs.forEach((v, i) => {
    const id = mapaVeh.get(v.id);
    const { foto, kmLog, docs, fotoId, ...resto } = v;
    const fila = { ...resto, id, orden: i };
    fila.km = Number(fila.km) || 0;
    if (!esObjeto(fila.seguro)) fila.seguro = { cia: "", vence: "" };
    fila.fotoId = origenOk(foto) ? nuevaFoto(foto, "vehiculo", id, null, v.fotoRecorte, fotoId) : null;
    if (esObjeto(docs)) {
      fila.docs = {};
      for (const [cat, xs] of Object.entries(docs)) fila.docs[cat] = (Array.isArray(xs) ? xs : []).filter(origenOk).map((o) => nuevaFoto(o, "papel", id, cat, false));
    }
    vehiculos.push(fila);
    const porDia = new Map();
    for (const l of Array.isArray(kmLog) ? kmLog : []) {
      if (esObjeto(l) && RE_FECHA.test(String(l.fecha)) && Number.isFinite(Number(l.km))) porDia.set(l.fecha, Number(l.km));
    }
    for (const [fecha, km] of porDia) lecturas.push({ id: nuevoId("lectura", { vehiculo: id, fecha }), vid: id, fecha, km });
  });

  const mantenimientos = recs.map((r, i) => {
    const id = idsMnt[i];
    const { fotos: fs, ...resto } = r;
    return {
      ...resto,
      id,
      vid: vehDe(r.vid),
      km: r.km ?? null,
      coste: r.coste ?? null,
      desc: r.desc ?? "",
      taller: r.taller ?? "",
      notas: r.notas ?? "",
      fotos: (Array.isArray(fs) ? fs : []).filter(origenOk).map((o) => nuevaFoto(o, "factura", id, null, false)),
    };
  });

  const talleres = tals.map((t, i) => ({ ...t, id: idsTal[i], tel: t.tel ?? "", dir: t.dir ?? "", notas: t.notas ?? "" }));

  return { vehiculos, mantenimientos, lecturas, talleres, fotos, ultimaCopia: datos.ultimaCopia ?? null };
}

/* ============================ Restaurar ============================ */
async function origenABlob(origen, base) {
  if (origen.startsWith("data:")) {
    const b = dataURLABlob(origen);
    if (!b) throw invalida("Hay una foto dañada en la copia");
    return b;
  }
  // Solo los datos iniciales (que pasan `base`) traen fotos por URL; una copia de un archivo las trae
  // siempre como data URL, así que una URL ahí no se descarga (evita peticiones a sitios que diga el archivo).
  if (!base) throw invalida("Hay una foto no válida en la copia");
  try {
    const r = await fetch(new URL(origen, base || (typeof location !== "undefined" ? location.href : undefined)));
    if (!r.ok) throw new Error(String(r.status));
    const b = await r.blob();
    // Algunos servidores de prueba no conocen .webp: se corrige el tipo por la extensión
    const porExt = { webp: "image/webp", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg" }[String(origen).split("?")[0].split(".").pop().toLowerCase()];
    return !/^image\//.test(b.type) && porExt ? new Blob([b], { type: porExt }) : b;
  } catch (_) {
    throw invalida("No se ha podido cargar la foto " + origen);
  }
}

/** Escribe `nuevas` en el almacén y marca como borrado (lógico) lo que había y no está en la copia */
async function reemplazar(sto, nuevas, s, alQuitar) {
  const previos = new Map((await req(sto.getAll())).map((f) => [f.id, f]));
  const ids = new Set();
  for (const f of nuevas) {
    ids.add(f.id);
    await req(sto.put(sellar({ ...f, borrado: false }, s, previos.get(f.id))));
  }
  for (const [id, p] of previos) {
    if (ids.has(id) || p.borrado) continue;
    if (/^fot-tmp-/.test(id)) await req(sto.delete(id)); // fotos provisionales: se tiran
    else await req(sto.put(sellar({ ...p, ...(alQuitar || {}), borrado: true }, s, p)));
  }
}

/**
 * Restaura una copia (`datos` = lo que devuelve leerCopia). SUSTITUYE los datos actuales: lo que hubiera
 * y no esté en la copia queda marcado como borrado (así, al sincronizar, el servidor queda igual que la
 * copia). Atómico. Opción `base`: URL para resolver fotos que no sean data URL (datos iniciales).
 * @returns {{vehiculos:number, registros:number, talleres:number, fotos:number}}
 */
export async function restaurar(datos, { base, sembrado = false } = {}) {
  validar(datos);
  const c = convertirCopia(datos);
  const blobs = new Map();
  for (const f of c.fotos) blobs.set(f.id, await origenABlob(f.origen, base));
  let s = await sello();
  // Datos «sembrados» (iniciales) en un móvil que aún no ha sincronizado nunca: con fecha antigua, para que lo que
  // ya haya en el servidor gane en la primera sincronización (que baja antes de subir) y no se pise nada.
  if (sembrado && !((await obtenerAjuste("sync", {})) || {}).sincronizado) s = { ...s, actualizado_en: "2000-01-01T00:00:00.000Z" };

  await tx([...SINCRONIZABLES, "ajustes"], "readwrite", async (st) => {
    await reemplazar(st.talleres, c.talleres, s);
    await reemplazar(st.vehiculos, c.vehiculos, s);
    await reemplazar(st.mantenimientos, c.mantenimientos, s);
    await reemplazar(st.lecturas_km, c.lecturas, s);

    // fotos: si ya había una igual (mismo id y tamaño) se deja como está, sin volver a subir el fichero
    const previas = new Map((await req(st.fotos.getAll())).map((f) => [f.id, f]));
    const filas = c.fotos.map((f) => {
      const blob = blobs.get(f.id), p = previas.get(f.id);
      if (p && !p.borrado && p.blob && p.blob.size === blob.size) return { ...p, tipo: f.tipo, dueno: f.dueno, recorte: f.recorte };
      return { id: f.id, tipo: f.tipo, dueno: f.dueno, recorte: f.recorte, creada: s.actualizado_en, blob, _fichero: "pendiente" };
    });
    await reemplazar(st.fotos, filas, s, { blob: null, _fichero: "ok" });

    await req(st.ajustes.put({ clave: "ultimaCopia", valor: c.ultimaCopia }));
  });

  emitir("todo", null, "restaurar");
  alPrimerGuardado();
  return { vehiculos: c.vehiculos.length, registros: c.mantenimientos.length, talleres: c.talleres.length, fotos: c.fotos.length };
}

/* ====================== Datos iniciales ====================== */
/** ¿Esta versión trae datos para empezar? (config.js: la pública no) */
export const hayDatosIniciales = () => !!SEMILLA;

/**
 * Carga los datos iniciales de config.js (en la versión de casa, los del Excel del prototipo con sus fotos).
 * Sustituye lo que hubiera: es lo que pide la UI en el primer arranque.
 */
export async function cargarDatosIniciales() {
  if (!SEMILLA) throw new ErrorDatos("no-encontrado", "Esta versión no trae datos iniciales");
  const URL_SEMILLA = new URL("../../" + SEMILLA, import.meta.url);
  let json;
  try {
    const r = await fetch(URL_SEMILLA, { cache: "no-cache" });
    if (!r.ok) throw new Error(String(r.status));
    json = await r.json();
  } catch (_) {
    throw new ErrorDatos("no-encontrado", "No se pueden cargar los datos iniciales");
  }
  return restaurar(esObjeto(json.db) ? json.db : json, { base: URL_SEMILLA.href, sembrado: true });
}

/* ============================ Exportar ============================ */
const quitarMeta = (o) => {
  const r = { ...o };
  for (const k of Object.keys(r)) if (k.startsWith("_")) delete r[k];
  for (const k of ["actualizado_en", "dispositivo", "borrado", "blob", "orden"]) delete r[k];
  return r;
};

/**
 * Genera la copia completa en formato v3 (legible por el prototipo y por esta app), con las fotos como data URL.
 * Anota `ultimaCopia` = hoy. La UI solo tiene que descargar el blob con ese nombre.
 * @returns {{nombre: string, blob: Blob, omitidas: number}}  `omitidas` = fotos que no se pudieron incluir (aún no descargadas del servidor y sin red): la UI debe avisar. nombre = «Copia Taller de Bolsillo DD-MM-AAAA HH.MM.json»
 */
export async function exportar() {
  const hoy = hoyISO();
  const db = await cargarTodo();
  let omitidas = 0;
  const dataDe = async (id) => {
    try {
      // descarga del servidor las que falten en este móvil; si no se puede, se omite y se cuenta
      return await blobADataURL(await obtenerBlob(id, { forzar: true }));
    } catch (_) {
      omitidas++;
      return null;
    }
  };
  const lista = async (ids) => (await Promise.all((ids || []).map(dataDe))).filter(Boolean);

  const vehicles = [];
  for (const v of db.vehicles) {
    const o = quitarMeta(v);
    delete o.fotoId;
    delete o.docs;
    o.foto = v.fotoId ? await dataDe(v.fotoId) : null;
    if (v.docs) {
      o.docs = {};
      for (const [cat, ids] of Object.entries(v.docs)) o.docs[cat] = await lista(ids);
    }
    vehicles.push(o);
  }
  const records = [];
  for (const r of db.records) records.push({ ...quitarMeta(r), fotos: await lista(r.fotos) });
  const talleres = db.talleres.map(quitarMeta);

  const txt = JSON.stringify({ app: "taller-de-bolsillo", version: 3, exportado: new Date().toISOString(), db: { vehicles, records, talleres, ultimaCopia: hoy } });
  const blob = new Blob([txt], { type: "application/json" });

  await guardarAjuste("ultimaCopia", hoy);
  emitir("ajustes", "ultimaCopia", "editar");
  const t = new Date(), dd = n => String(n).padStart(2, "0");
  const nombre = `Copia Taller de Bolsillo ${dd(t.getDate())}-${dd(t.getMonth() + 1)}-${t.getFullYear()} ${dd(t.getHours())}.${dd(t.getMinutes())}.json`;
  return { nombre, blob, omitidas };
}

// Adaptador de PocketBase (fetch nativo, sin SDK). Hecho para este proyecto.
// SIN PROBAR contra un servidor real: ver docs/backend-notas.md.
//
// Traduce entre el modelo local (nombres del prototipo: vid, desc, dir, kmFecha…) y los campos en
// snake_case de PocketBase (vehiculo, descripcion, direccion, km_fecha…), §10.8.
// Configuración y sesión viven en ajustes "sync": {url, token, usuario, desfase, cursores, ultima}.
import * as ajustes from "./ajustes.js";

export const VERSION_ESQUEMA = 1; // la que entiende esta app (hook /api/taller/salud)

const cfg = async () => (await ajustes.obtener("sync", {})) || {};
async function parche(p) {
  await ajustes.guardar("sync", { ...(await cfg()), ...p });
}
export async function base() {
  const c = await cfg();
  return String(c.url || (typeof location !== "undefined" ? location.origin : "")).replace(/\/+$/, "");
}

/** fetch contra el servidor con la sesión y un tiempo máximo */
async function f(ruta, opciones = {}, timeout = 10000) {
  const c = await cfg();
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeout);
  const cab = { ...(opciones.headers || {}) };
  if (c.token) cab.Authorization = c.token;
  try {
    return await fetch((await base()) + ruta, { ...opciones, headers: cab, signal: ac.signal });
  } finally {
    clearTimeout(t);
  }
}

const JSONH = { "Content-Type": "application/json" };
const mensajeDe = async (r, defecto) => {
  try {
    return (await r.json()).message || defecto;
  } catch (_) {
    return defecto;
  }
};

/* ============ Traducción local <-> servidor ============ */
/* local -> servidor (sin los campos de sincronización, que se añaden aparte) */
const A = {
  vehiculos: (v) => ({
    nombre: v.nombre ?? "", marca: v.marca ?? "", modelo: v.modelo ?? "", version: v.version ?? "", anio: String(v.anio ?? ""), matricula: v.matricula ?? "", bastidor: v.bastidor ?? "",
    combustible: v.combustible ?? "", km: Number(v.km) || 0, km_fecha: v.kmFecha || "", km_pospuesto: v.kmPospuesto || "", color: v.color || "",
    tipo: v.tipo || "coche", itv: v.itv || "", seguro: v.seguro || {}, neumatico: v.neumatico ?? "", foto_id: v.fotoId || "",
    foto_recorte: !!v.fotoRecorte, foto_propia: !!v.fotoPropia, foto_quitada: !!v.fotoQuitada, foto_v: Number(v.fotoV) || 0,
    intervalos: v.intervalos ?? null, docs: v.docs ?? null, orden: Number(v.orden) || 0, itv_info: v.itvInfo ?? null,
  }),
  mantenimientos: (r) => ({
    vehiculo: r.vid, fecha: r.fecha, km: r.km ?? null, descripcion: r.desc ?? "", tareas: r.tareas || [], coste: r.coste ?? null,
    taller: r.taller ?? "", notas: r.notas ?? "", fotos: r.fotos || [], itv: r.itv ?? null,
  }),
  lecturas_km: (l) => ({ vehiculo: l.vid, fecha: l.fecha, km: Number(l.km) || 0 }),
  talleres: (t) => ({ nombre: t.nombre ?? "", tel: t.tel ?? "", direccion: t.dir ?? "", notas: t.notas ?? "" }),
  fotos: (x) => ({ tipo: x.tipo || "factura", dueno: x.dueno || "", recorte: !!x.recorte, creada: x.creada || "" }),
};

/* servidor -> local */
const B = {
  vehiculos: (s) => {
    const v = {
      id: s.id, nombre: s.nombre, modelo: s.modelo, anio: s.anio, matricula: s.matricula, bastidor: s.bastidor, combustible: s.combustible,
      km: s.km, color: s.color, tipo: s.tipo, itv: s.itv, seguro: s.seguro && typeof s.seguro === "object" ? s.seguro : { cia: "", vence: "" },
      neumatico: s.neumatico, fotoId: s.foto_id || null, fotoRecorte: !!s.foto_recorte, orden: s.orden,
    };
    if (s.marca) { v.marca = s.marca; v.version = s.version || ""; }   // vehículos de la V012 en adelante (ver partesVehiculo)
    if (s.km_fecha) v.kmFecha = s.km_fecha;
    if (s.km_pospuesto) v.kmPospuesto = s.km_pospuesto;
    if (s.foto_propia) v.fotoPropia = true;
    if (s.foto_quitada) v.fotoQuitada = true;
    if (s.foto_v) v.fotoV = s.foto_v;
    if (s.intervalos) v.intervalos = s.intervalos;
    if (s.docs) v.docs = s.docs;
    if (s.itv_info && typeof s.itv_info === "object") v.itvInfo = s.itv_info;
    return v;
  },
  mantenimientos: (s) => {
    const r = {
      id: s.id, vid: s.vehiculo, fecha: s.fecha, km: s.km ?? null, desc: s.descripcion, tareas: Array.isArray(s.tareas) ? s.tareas : [], coste: s.coste ?? null,
      taller: s.taller, notas: s.notas, fotos: Array.isArray(s.fotos) ? s.fotos : [],
    };
    if (s.itv && typeof s.itv === "object") r.itv = s.itv;
    return r;
  },
  lecturas_km: (s) => ({ id: s.id, vid: s.vehiculo, fecha: s.fecha, km: s.km }),
  talleres: (s) => ({ id: s.id, nombre: s.nombre, tel: s.tel, dir: s.direccion, notas: s.notas }),
  fotos: (s) => ({ id: s.id, tipo: s.tipo, dueno: s.dueno || null, recorte: !!s.recorte, creada: s.creada, archivo: s.archivo || "" }),
};

/** "2026-12-02 10:00:00.123Z" (PocketBase) -> "2026-12-02T10:00:00.123Z" (ISO). "" si no es válida. */
export function isoDe(x) {
  const t = Date.parse(String(x ?? "").replace(" ", "T"));
  return Number.isNaN(t) ? "" : new Date(t).toISOString();
}

/** Fila local -> cuerpo para PocketBase */
export function aServidor(col, fila) {
  return { id: fila.id, ...A[col](fila), actualizado_en: fila.actualizado_en, dispositivo: fila.dispositivo || "", borrado: !!fila.borrado };
}
/** Registro de PocketBase -> fila local (sin campos locales _sync/_nuevo). Conserva `updated` del servidor en `_updated`. */
export function deServidor(col, s) {
  return { ...B[col](s), actualizado_en: isoDe(s.actualizado_en), dispositivo: s.dispositivo || "", borrado: !!s.borrado, _updated: s.updated || "" };
}

/* ============ API del adaptador ============ */
export const pocketbase = {
  nombre: "pocketbase",

  /** «En casa» = /api/taller/salud responde en ≤ 1,5 s (3 s si lo pidió el usuario) */
  async salud({ manual = false } = {}) {
    try {
      const r = await f("/api/taller/salud", { cache: "no-store" }, manual ? 3000 : 1500);
      if (!r.ok) return { ok: false };
      const j = await r.json();
      if (!j.ok) return { ok: false };
      if (j.version_esquema > VERSION_ESQUEMA) return { ok: false, actualizar: true };
      return { ok: true, hora: j.hora };
    } catch (_) {
      return { ok: false };
    }
  },

  /** Como salud() pero contra una dirección concreta (sin guardarla): para comprobar antes de configurar */
  async saludEn(url, { manual = true } = {}) {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), manual ? 3000 : 1500);
    try {
      const r = await fetch(String(url).replace(/\/+$/, "") + "/api/taller/salud", { cache: "no-store", signal: ac.signal });
      if (!r.ok) return { ok: false };
      const j = await r.json();
      if (!j.ok) return { ok: false };
      if (j.version_esquema > VERSION_ESQUEMA) return { ok: false, actualizar: true };
      return { ok: true, hora: j.hora };
    } catch (_) {
      return { ok: false };
    } finally {
      clearTimeout(t);
    }
  },

  /** Entra con correo y contraseña (colección users). Guarda el token, no la contraseña. */
  async login(correo, contrasena) {
    let r;
    try {
      r = await f("/api/collections/users/auth-with-password", { method: "POST", headers: JSONH, body: JSON.stringify({ identity: correo, password: contrasena }) });
    } catch (_) {
      throw new Error("No encuentro el servidor de casa");
    }
    if (!r.ok) throw new Error(r.status === 400 ? "No he podido entrar. Revisa el correo y la contraseña" : "No he podido entrar (error " + r.status + ")");
    const j = await r.json();
    await parche({ token: j.token, usuario: j.record?.email || correo });
    return j.record;
  },

  /** Renueva el token. true si lo ha conseguido. */
  async refrescar() {
    try {
      const r = await f("/api/collections/users/auth-refresh", { method: "POST" });
      if (!r.ok) return false;
      const j = await r.json();
      await parche({ token: j.token });
      return true;
    } catch (_) {
      return false;
    }
  },

  /**
   * Sube una fila. Resultado: {estado:"ok", registro} · {estado:"conflicto", registro} (el servidor tiene
   * una versión más reciente: 409) · {estado:"error", mensaje} (rechazada, 400) · "auth" · "red".
   */
  async subir(col, fila) {
    const cuerpo = aServidor(col, fila);
    const { id, ...sinId } = cuerpo;
    const post = () => f(`/api/collections/${col}/records`, { method: "POST", headers: JSONH, body: JSON.stringify(cuerpo) });
    const patch = () => f(`/api/collections/${col}/records/${id}`, { method: "PATCH", headers: JSONH, body: JSON.stringify(sinId) });
    try {
      let r;
      if (fila._nuevo) {
        r = await post();
        // 400: puede que ya exista (reintento tras cortarse la red, o mismo id creado en otro móvil) -> se trata como edición
        if (r.status === 400) {
          const g = await f(`/api/collections/${col}/records/${id}`);
          if (g.ok) r = await patch();
        }
      } else {
        r = await patch();
        if (r.status === 404) r = await post(); // el servidor no lo tiene (p. ej. se restauró una copia vieja)
      }
      if (r.ok) return { estado: "ok", registro: deServidor(col, await r.json()) };
      if (r.status === 409) {
        const g = await f(`/api/collections/${col}/records/${id}`);
        return g.ok ? { estado: "conflicto", registro: deServidor(col, await g.json()) } : { estado: "red" };
      }
      if (r.status === 400 || r.status === 404) return { estado: "error", mensaje: await mensajeDe(r, "No se pudo enviar al servidor de casa") };
      if (r.status === 401 || r.status === 403) return (await this.refrescar()) ? { estado: "red" } : { estado: "auth" };
      return { estado: "red" };
    } catch (_) {
      return { estado: "red" };
    }
  },

  /** Descarga incremental de una colección con cursor `updated` (>=). Devuelve {registros, cursor}. Lanza si falla. */
  async bajar(col, cursor) {
    const registros = [];
    let nuevo = cursor || "";
    for (let pagina = 1; pagina < 200; pagina++) {
      const filtro = cursor ? `&filter=${encodeURIComponent(`updated>="${cursor}"`)}` : "";
      const r = await f(`/api/collections/${col}/records?sort=updated,id&perPage=200&skipTotal=1&page=${pagina}${filtro}`);
      if (r.status === 401 || r.status === 403) {
        const e = new Error("auth");
        e.auth = true;
        throw e;
      }
      if (!r.ok) throw new Error("bajada " + r.status);
      const j = await r.json();
      for (const it of j.items) {
        const fila = deServidor(col, it);
        registros.push(fila);
        if (it.updated && it.updated > nuevo) nuevo = it.updated;
      }
      if (j.items.length < 200) break;
    }
    return { registros, cursor: nuevo };
  },

  /** Sube el fichero de una foto (el registro ya debe existir en el servidor). → {estado, archivo?} */
  async subirFichero(id, blob) {
    try {
      const ext = /png/.test(blob.type) ? "png" : /webp/.test(blob.type) ? "webp" : "jpg";
      const fd = new FormData();
      fd.append("archivo", blob, `${id}.${ext}`);
      const r = await f(`/api/collections/fotos/records/${id}`, { method: "PATCH", body: fd }, 60000);
      if (r.ok) return { estado: "ok", archivo: (await r.json()).archivo || "" };
      if (r.status === 400 || r.status === 404) return { estado: "error", mensaje: await mensajeDe(r, "No se pudo enviar la foto") };
      if (r.status === 401 || r.status === 403) return (await this.refrescar()) ? { estado: "red" } : { estado: "auth" };
      return { estado: "red" };
    } catch (_) {
      return { estado: "red" };
    }
  },

  /** Dirección del fichero (sin token). `thumb`: "120x120" o "640x0" (miniaturas definidas en la migración). */
  async urlFichero(id, nombre, { thumb } = {}) {
    return `${await base()}/api/files/fotos/${id}/${encodeURIComponent(nombre)}${thumb ? `?thumb=${encodeURIComponent(thumb)}` : ""}`;
  },

  /** Descarga un fichero de foto (campo `protected`: necesita token de fichero, que dura unos minutos). → Blob o null */
  async descargarFichero(id, nombre, opciones = {}) {
    try {
      const rt = await f("/api/files/token", { method: "POST" });
      if (!rt.ok) return null;
      const { token } = await rt.json();
      const url = (await this.urlFichero(id, nombre, opciones)) + (opciones.thumb ? "&" : "?") + "token=" + encodeURIComponent(token);
      const ac = new AbortController();
      const t = setTimeout(() => ac.abort(), 60000);
      try {
        const r = await fetch(url, { signal: ac.signal });
        return r.ok ? await r.blob() : null;
      } finally {
        clearTimeout(t);
      }
    } catch (_) {
      return null;
    }
  },
};

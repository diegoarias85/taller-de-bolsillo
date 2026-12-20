// Fotos: una fila por foto en el almacén `fotos` (metadatos + Blob). Id legible (§10.8).
//   Foto { id, tipo:"vehiculo"|"factura"|"papel", dueno, recorte, creada, blob, archivo?, _fichero }
//
// Ciclo de vida: la UI sube una foto (desdeArchivo) ANTES de que exista el vehículo o el registro que
// la usa, así que nace con un id provisional «fot-tmp-…» (no se sincroniza). Al guardar el vehículo o el
// registro que la referencia, vehiculos.guardar / registros.guardar la «adoptan»: le ponen su id
// definitivo (p. ej. fot-mazda-cx5-factura-01), el dueño y la dejan pendiente de enviar. Los ids
// provisionales sin adoptar se limpian a las 24 h.
import { tx, req, leer, ErrorDatos, sinBlob } from "./db.js";
import { sello, sellar } from "./ajustes.js";
import { emitir, cambios } from "./eventos.js";
import { nuevoId, idFotoProvisional, esProvisional } from "./ids.js";
import { alPrimerGuardado } from "./almacenamiento.js";
import { PUBLICA } from "../config.js";

const urls = new Map(); // id -> object URL
const enCurso = new Map(); // id -> Promise<string|null>

/* ---------- Conversión ---------- */
export function blobADataURL(blob) {
  return new Promise((ok, ko) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.onerror = () => ko(r.error);
    r.readAsDataURL(blob);
  });
}

/** "data:image/webp;base64,AAAA" -> Blob (null si no es un data URL válido) */
export function dataURLABlob(durl) {
  const m = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(String(durl));
  if (!m) return null;
  try {
    const mime = m[1] || "application/octet-stream";
    if (m[2]) {
      const bin = atob(m[3]);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new Blob([bytes], { type: mime });
    }
    return new Blob([decodeURIComponent(m[3])], { type: mime });
  } catch (_) {
    return null;
  }
}

/** Caja del contenido no transparente (alfa > 20) con un margen del 3 %; null si no hay nada que recortar. */
function recortarTransparente(g, w, h) {
  let d;
  try { d = g.getImageData(0, 0, w, h).data; } catch (_) { return null; }
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (d[(y * w + x) * 4 + 3] > 20) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
  const m = Math.round(Math.max(cw, ch) * 0.03);
  if (x0 <= m && y0 <= m && w - 1 - x1 <= m && h - 1 - y1 <= m) return null; /* ya está ajustada */
  return { x: x0, y: y0, cw, ch, px: m, py: m, w: cw + 2 * m, h: ch + 2 * m };
}

/* ---------- Reducir una imagen (usa createImageBitmap / canvas: único módulo con APIs de imagen) ---------- */
async function reducirImagen(file, max, documento) {
  let bmp;
  try {
    bmp = await createImageBitmap(file);
  } catch (_) {
    throw new ErrorDatos("imagen-invalida", "No se ha podido leer esa imagen");
  }
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * s));
  const h = Math.max(1, Math.round(bmp.height * s));
  const c = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, h) : Object.assign(document.createElement("canvas"), { width: w, height: h });
  const g = c.getContext("2d");
  if (documento) {
    g.fillStyle = "#fff";
    g.fillRect(0, 0, w, h);
  }
  g.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  const alpha = !documento && (file.type === "image/png" || file.type === "image/webp");
  const tipo = alpha ? "image/webp" : "image/jpeg";
  const calidad = documento ? 0.7 : 0.82;
  if (alpha) {
    /* Recorta los márgenes transparentes y deja un margen uniforme del 3 %: así todas las fotos
       recortadas ocupan lo mismo en su tarjeta (antes un coche con mucho aire salía diminuto). */
    const r = recortarTransparente(g, w, h);
    if (r) {
      const c2 = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(r.w, r.h) : Object.assign(document.createElement("canvas"), { width: r.w, height: r.h });
      c2.getContext("2d").drawImage(c, r.x, r.y, r.cw, r.ch, r.px, r.py, r.cw, r.ch);
      const b2 = c2.convertToBlob ? await c2.convertToBlob({ type: tipo, quality: calidad }) : await new Promise((ok) => c2.toBlob(ok, tipo, calidad));
      if (b2) return { blob: b2, alpha };
    }
  }
  const blob = c.convertToBlob ? await c.convertToBlob({ type: tipo, quality: calidad }) : await new Promise((ok) => c.toBlob(ok, tipo, calidad));
  if (!blob) throw new ErrorDatos("imagen-invalida", "No se ha podido leer esa imagen");
  return { blob, alpha };
}

/**
 * Reduce y guarda una foto elegida por el usuario. Como el prototipo: lado mayor `max` px; las PNG/WebP
 * de foto de coche conservan la transparencia (WebP); los documentos van sobre blanco en JPEG.
 * Opciones extra: tipo ("vehiculo"|"factura"|"papel"), dueno, categoria (para papeles: permiso|ficha|seguro|otros).
 * Sin `dueno` la foto es provisional y la adopta vehiculos.guardar / registros.guardar.
 * @returns {{id: string, recorte: boolean}}
 */
export async function desdeArchivo(file, { max = 1000, documento = false, tipo, dueno, categoria } = {}) {
  const { blob, alpha } = await reducirImagen(file, max, documento);
  const id = await guardarBlob(blob, tipo || (documento ? "factura" : "vehiculo"), { dueno, categoria, recorte: alpha });
  return { id, recorte: alpha };
}

/** Guarda un Blob ya preparado y devuelve su id. */
export async function guardarBlob(blob, tipo, { dueno = null, categoria, recorte = false } = {}) {
  const s = await sello();
  const id = await tx(["fotos"], "readwrite", async (st) => {
    let nuevo;
    if (dueno) {
      const usados = new Set(await req(st.fotos.getAllKeys()));
      nuevo = nuevoId("foto", { tipo, dueno, categoria }, usados);
    } else nuevo = idFotoProvisional(tipo);
    const fila = sellar({ id: nuevo, tipo, dueno, recorte: !!recorte, creada: s.actualizado_en, blob, _fichero: "pendiente" }, s);
    if (!dueno) fila._sync = "local"; // provisional: aún no entra en la cola de envío
    await req(st.fotos.put(fila));
    return nuevo;
  });
  if (dueno) emitir("fotos", id, "crear"); // una foto provisional no cambia nada de lo que se ve: no repinta
  alPrimerGuardado();
  return id;
}

/* ---------- Lectura ---------- */
/** Blob de la foto: el local, o (si hay servidor) descargado bajo demanda. null si no se puede. */
const fallosRed = new Map(); // id -> hora del último intento fallido de descarga (no se reintenta durante 3 min)
const ESPERA_FALLO = 3 * 60 * 1000;
const bajandoFondo = new Set();
const huboFallo = (id) => Date.now() - (fallosRed.get(id) || 0) < ESPERA_FALLO;

async function descargar(id) {
  try {
    if (PUBLICA) return null;                 // versión pública: no hay servidor del que bajar fotos
    const sync = await import("./sync.js");
    const b = await sync.descargarFoto(id);
    if (b) fallosRed.delete(id);
    else fallosRed.set(id, Date.now());
    return b;
  } catch (_) {
    fallosRed.set(id, Date.now());
    return null;
  }
}

/** Descarga en segundo plano; al llegar, el evento «cambio» (almacen "fotos", accion "sync") hace que la UI repinte. */
function descargarEnFondo(id) {
  if (bajandoFondo.has(id) || huboFallo(id)) return;
  bajandoFondo.add(id);
  descargar(id)
    .then((b) => {
      if (b) emitir("fotos", id, "sync");
    })
    .finally(() => bajandoFondo.delete(id));
}

/**
 * Blob de la foto: el local; si no está y `red` es true, lo descarga del servidor y espera.
 * Con red:false no espera nunca: lanza la descarga en segundo plano y devuelve null.
 */
async function blobDe(id, { red = true } = {}) {
  const f = await leer("fotos", id);
  if (!f || f.borrado) return null;
  if (f.blob) return f.blob;
  if (!red) {
    descargarEnFondo(id);
    return null;
  }
  if (huboFallo(id)) return null;
  return descargar(id);
}

/** Olvida las URL en caché (p. ej. tras restaurar una copia, que puede reutilizar ids con otra imagen) */
export function invalidarUrls() {
  const viejas = [...urls.values()];
  urls.clear();
  fallosRed.clear();
  setTimeout(() => viejas.forEach((u) => URL.revokeObjectURL(u)), 30000); // da tiempo a repintar
}
cambios.addEventListener("cambio", (e) => {
  if (e.detail?.accion === "restaurar") invalidarUrls();
});

/**
 * URL de objeto (blob:) para un <img>. Se reutiliza mientras la página viva. Devuelve null si no hay foto.
 * `{red:false}`: solo mira lo local (nunca espera a la red). Si falta el fichero y hay servidor, lo baja en
 * segundo plano y avisa con el evento «cambio» {almacen:"fotos", accion:"sync"} para repintar. Los fallos de red se
 * recuerdan 3 minutos. Usa red:false al pintar vistas.
 */
export function url(id, { red = true } = {}) {
  if (!id) return Promise.resolve(null);
  if (urls.has(id)) return Promise.resolve(urls.get(id));
  const clave = id + (red ? "|r" : "|l");
  if (!enCurso.has(clave)) {
    enCurso.set(
      clave,
      blobDe(id, { red })
        .then((b) => {
          if (!b) return null;
          if (urls.has(id)) return urls.get(id);
          const u = URL.createObjectURL(b);
          urls.set(id, u);
          return u;
        })
        .finally(() => enCurso.delete(clave)),
    );
  }
  return enCurso.get(clave);
}

/** Blob de la foto (descargándolo del servidor si hace falta). `forzar` ignora los fallos recientes de red. */
export async function obtenerBlob(id, { forzar = false } = {}) {
  if (forzar) fallosRed.delete(id);
  const b = await blobDe(id);
  if (!b) throw new ErrorDatos("no-encontrado", "No se encuentra la foto " + id);
  return b;
}

/** Metadatos de la foto (sin el Blob) o null */
export async function meta(id) {
  const f = await leer("fotos", id);
  return f && !f.borrado ? sinBlob(f) : null;
}

/* ---------- Borrado ---------- */
function soltarUrl(id) {
  const u = urls.get(id);
  if (u) {
    URL.revokeObjectURL(u);
    urls.delete(id);
  }
}

/** Borra la foto (lógico, y libera el Blob). */
export async function eliminar(id) {
  const s = await sello();
  await tx(["fotos"], "readwrite", (st) => borrarEnTx(st.fotos, id, s));
  soltarUrl(id);
  if (!esProvisional(id)) emitir("fotos", id, "eliminar");
}

/* ---------- Piezas para otras transacciones (vehiculos.js, registros.js, copia.js) ---------- */
/** Borrado lógico dentro de una transacción en curso */
export async function borrarEnTx(sf, id, s) {
  const f = await req(sf.get(id));
  if (!f) return;
  if (esProvisional(id)) {
    await req(sf.delete(id));
    return;
  }
  const fila = { ...f, borrado: true, blob: null, _fichero: "ok" };
  sellar(fila, s, f);
  await req(sf.put(fila));
}

/**
 * Da id definitivo y dueño a una foto provisional (dentro de una transacción en curso).
 * Devuelve el id (el nuevo si se renombró, el mismo si ya era definitivo o no existe).
 */
export async function adoptarEnTx(sf, id, { tipo, dueno, categoria, s }) {
  if (!id || !esProvisional(id)) return id;
  const f = await req(sf.get(id));
  if (!f) return id;
  const usados = new Set(await req(sf.getAllKeys()));
  const nuevo = nuevoId("foto", { tipo, dueno, categoria }, usados);
  await req(sf.delete(id));
  const fila = { ...f, id: nuevo, tipo, dueno, borrado: false, _fichero: f.blob ? "pendiente" : "ok" };
  delete fila.archivo;
  sellar(fila, s, undefined);
  await req(sf.put(fila));
  return nuevo;
}

/** Elimina las fotos provisionales con más de 24 h (subidas pero nunca asociadas a nada) */
export async function limpiarHuerfanas() {
  if (typeof IDBKeyRange === "undefined") return 0;
  const limite = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  return tx(["fotos"], "readwrite", async (st) => {
    const filas = await req(st.fotos.getAll(IDBKeyRange.bound("fot-tmp-", "fot-tmp-￿")));
    let n = 0;
    for (const f of filas) {
      if ((f.creada || "") < limite) {
        await req(st.fotos.delete(f.id));
        n++;
      }
    }
    return n;
  });
}

/** Guarda el Blob de una foto que llegó del servidor sin tocar su estado de sincronización */
export async function guardarBlobDescargado(id, blob) {
  await tx(["fotos"], "readwrite", async (st) => {
    const f = await req(st.fotos.get(id));
    if (!f || f.borrado || f.blob) return;
    await req(st.fotos.put({ ...f, blob, _fichero: "ok" }));
  });
}

// Limpieza oportunista al cargar la app (no en el service worker)
if (typeof window !== "undefined") setTimeout(() => limpiarHuerfanas().catch(() => {}), 8000);

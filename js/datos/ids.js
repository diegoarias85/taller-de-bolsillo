// Ids legibles y estructurados (docs/direccion-creativa.md §10.8).
// Solo a-z, 0-9 y "-", máximo 64 caracteres, inmutables. Funciones puras, sin DOM ni IndexedDB.
//
//   vehiculo       veh-<marca>-<modelo>                       veh-mazda-cx5
//   mantenimiento  mnt-<vehículo sin prefijo>-<AAAAMMDD>-<nn> mnt-mazda-cx5-20260314-01
//   lectura de km  km-<vehículo sin prefijo>-<AAAAMMDD>       km-kia-picanto-20261202
//   taller         tal-<nombre>                               tal-talleres-garcia
//   foto           fot-<vehículo|mantenimiento sin prefijo>-<coche|factura|permiso|ficha|seguro|otros>-<nn>

export const MAX_ID = 64;
export const RE_ID = /^[a-z0-9-]{1,64}$/;

/** Ids del prototipo que se convierten a mano (decisión de diseño) */
export const ID_PROTOTIPO = { mazda: "veh-mazda-cx5", kia: "veh-kia-picanto", t3: "veh-vw-t3" };

/** "Peugeot 308 SW" -> "peugeot-308-sw" (sin tildes ni símbolos) */
export function slug(txt, max = 40) {
  const s = String(txt ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/g, "");
  return s || "sin-nombre";
}

/** Quita el prefijo de tipo: "veh-mazda-cx5" -> "mazda-cx5" */
export const sinPrefijo = (id) => String(id ?? "").replace(/^(veh|mnt|km|tal|fot)-/, "");

/** "2026-03-14" -> "20260314" */
export function fechaCompacta(fecha) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(fecha ?? ""));
  if (!m) throw new Error("Fecha no válida para un id: " + fecha);
  return m[1] + m[2] + m[3];
}

const dos = (n) => String(n).padStart(2, "0");

/** Une base y sufijo sin pasar de 64 caracteres (se recorta la base, nunca el sufijo) */
function unir(base, sufijo = "") {
  const b = base.slice(0, MAX_ID - sufijo.length).replace(/-+$/g, "");
  return b + sufijo;
}

const comoSet = (x) => (x instanceof Set ? x : new Set(x || []));

/** Primer id libre: base, base-2, base-3… */
function libreSimple(base, usados) {
  let id = unir(base);
  for (let i = 2; usados.has(id); i++) id = unir(base, "-" + i);
  return id;
}
/** Primer id libre con número de 2 cifras: base-01, base-02… */
function libreNumerado(base, usados) {
  let id;
  for (let n = 1; ; n++) {
    id = unir(base, "-" + dos(n));
    if (!usados.has(id)) return id;
  }
}

/**
 * Crea un id nuevo y único.
 *   nuevoId("vehiculo",      {nombre} | {marca, modelo}, existentes)
 *   nuevoId("mantenimiento", {vehiculo, fecha},          existentes)
 *   nuevoId("lectura",       {vehiculo, fecha})          (una por día: no se numera)
 *   nuevoId("taller",        {nombre},                   existentes)
 *   nuevoId("foto",          {tipo:"vehiculo"|"factura"|"papel", dueno, categoria?}, existentes)
 * `existentes`: Set o array con los ids ya usados (incluidos los borrados). Devuelve un string.
 */
export function nuevoId(tipo, partes = {}, existentes = []) {
  const usados = comoSet(existentes);
  switch (tipo) {
    case "vehiculo": {
      const nombre = partes.marca ? `${partes.marca} ${partes.modelo || ""}` : partes.nombre;
      return libreSimple("veh-" + slug(nombre), usados);
    }
    case "taller":
      return libreSimple("tal-" + slug(partes.nombre), usados);
    case "mantenimiento":
      return libreNumerado(`mnt-${sinPrefijo(partes.vehiculo)}-${fechaCompacta(partes.fecha)}`, usados);
    case "lectura":
      return unir(`km-${sinPrefijo(partes.vehiculo)}-${fechaCompacta(partes.fecha)}`);
    case "foto": {
      const t = partes.tipo;
      const cat = t === "vehiculo" ? "coche" : t === "factura" ? "factura" : slug(partes.categoria || "otros", 10);
      return libreNumerado(`fot-${sinPrefijo(partes.dueno)}-${cat}`, usados);
    }
    default:
      throw new Error("Tipo de id desconocido: " + tipo);
  }
}

/** Id provisional de una foto aún sin dueño (se renombra al guardar el vehículo o el registro) */
export function idFotoProvisional(tipo = "otros") {
  return `fot-tmp-${slug(tipo, 10)}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}
export const esProvisional = (id) => /^fot-tmp-/.test(String(id ?? ""));

/** Comparación «natural» (k2 < k10), independiente del idioma del navegador */
export function compararNatural(a, b) {
  const tr = (s) => String(s).match(/\d+|\D+/g) || [];
  const x = tr(a), y = tr(b);
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    if (x[i] === y[i]) continue;
    const nx = /^\d/.test(x[i]), ny = /^\d/.test(y[i]);
    if (nx && ny) {
      const dif = Number(x[i]) - Number(y[i]);
      if (dif) return dif;
      continue;
    }
    return x[i] < y[i] ? -1 : 1;
  }
  return x.length - y.length;
}

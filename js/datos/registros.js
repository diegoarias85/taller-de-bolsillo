// Registros de mantenimiento. En el contrato del frontend este módulo se llama «registros»; en IndexedDB y
// en PocketBase la colección es `mantenimientos` (§10.8). Ids: mnt-<vehículo>-<AAAAMMDD>-<nn>.
//   Registro { id, vid, fecha:"AAAA-MM-DD", km|null, desc, tareas:[tipo], coste|null, taller, notas, fotos:[fotoId] }
import { tx, req, ErrorDatos } from "./db.js";
import { sello, sellar } from "./ajustes.js";
import { emitir } from "./eventos.js";
import { nuevoId, RE_ID } from "./ids.js";
import { adoptarEnTx, borrarEnTx } from "./fotos.js";
import { alPrimerGuardado } from "./almacenamiento.js";
import { kmFecha } from "../dominio/calculos.js";
import { hoyISO } from "../dominio/formato.js";
import { ponerLecturaEnTx } from "./vehiculos.js";
import { LIMITES, recortar } from "./limites.js";

const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const numOrNull = (x) => (x == null || x === "" ? null : Number(x));

function limpiar(r) {
  const o = { ...r };
  for (const k of Object.keys(o)) if (k.startsWith("_")) delete o[k];
  for (const k of ["actualizado_en", "dispositivo", "borrado"]) delete o[k];
  return o;
}

/** Registros vivos (opcionalmente solo los de un vehículo), de la fecha más antigua a la más reciente */
export async function listar({ vid } = {}) {
  const xs = vid ? await tx(["mantenimientos"], "readonly", (st) => req(st.mantenimientos.index("vid").getAll(vid))) : await tx(["mantenimientos"], "readonly", (st) => req(st.mantenimientos.getAll()));
  return xs.filter((r) => !r.borrado).sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.id < b.id ? -1 : 1));
}

/** Un registro. Lanza `no-encontrado` si no existe o está borrado. */
export async function obtener(id) {
  const r = await tx(["mantenimientos"], "readonly", (st) => req(st.mantenimientos.get(id)));
  if (!r || r.borrado) throw new ErrorDatos("no-encontrado", "No existe el registro " + id);
  return r;
}

/** ¿Los km que muestra el vehículo salieron de este registro? */
const esFuente = (v, r) => !!v && !!r && r.km != null && r.km === v.km && r.fecha === v.kmFecha;

/** Vuelve a sacar los km del vehículo de la última lectura que quede (registros y lecturas a mano, sin fechas futuras).
    Se usa al corregir, mover o borrar el registro del que salían. Si no queda ninguna, no los toca. Devuelve los km nuevos o null. */
async function recalcularKmEnTx(st, vid, s) {
  const v = await req(st.vehiculos.get(vid));
  if (!v || v.borrado) return null;
  const hoy = hoyISO();
  const xs = [...await req(st.mantenimientos.index("vid").getAll(vid)), ...await req(st.lecturas_km.index("vid").getAll(vid))]
    .filter((x) => !x.borrado && x.km != null && x.fecha <= hoy)
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.km - a.km);
  const u = xs[0];
  if (!u || (u.km === v.km && u.fecha === v.kmFecha)) return null;
  await req(st.vehiculos.put(sellar({ ...v, km: u.km, kmFecha: u.fecha }, s, v)));
  return u.km;
}

/**
 * Crea o actualiza un registro. Para crear no pongas `id` (se genera mnt-<vehículo>-<fecha>-<nn>).
 * El id no cambia aunque cambies la fecha. Si el registro trae km y es igual o más reciente que la
 * última lectura del vehículo, actualiza `km` y `kmFecha` del vehículo (como el prototipo). Si los km del vehículo
 * salían de este registro y se corrige, se recalculan.
 * @returns el registro guardado
 */
export async function guardar(r) {
  if (!r || typeof r !== "object") throw new Error("Registro no válido");
  if (typeof r.vid !== "string" || !r.vid) throw new ErrorDatos("no-encontrado", "Falta el vehículo del registro");
  if (!RE_FECHA.test(String(r.fecha))) throw new Error("Fecha no válida");
  if (!Array.isArray(r.tareas)) throw new Error("Faltan los trabajos realizados");
  const s = await sello();
  const id = await tx(["mantenimientos", "vehiculos", "lecturas_km", "fotos"], "readwrite", async (st) => {
    const v = await req(st.vehiculos.get(r.vid));
    if (!v || v.borrado) throw new ErrorDatos("no-encontrado", "No existe el vehículo " + r.vid);
    const previo = r.id ? await req(st.mantenimientos.get(r.id)) : undefined;
    if (previo?.borrado) throw new ErrorDatos("no-encontrado", "El registro se ha borrado desde otro dispositivo");
    let id = r.id;
    if (!previo && !(id && RE_ID.test(id) && id.startsWith("mnt-"))) {
      id = nuevoId("mantenimiento", { vehiculo: r.vid, fecha: r.fecha }, new Set(await req(st.mantenimientos.getAllKeys())));
    }
    const fila = {
      ...recortar(limpiar(r), "registro"),
      id,
      km: numOrNull(r.km),
      coste: numOrNull(r.coste),
      desc: String(r.desc ?? "").slice(0, LIMITES.registro.desc),
      tareas: [...r.tareas],
      taller: String(r.taller ?? "").slice(0, LIMITES.registro.taller),
      notas: String(r.notas ?? "").slice(0, LIMITES.registro.notas),
      borrado: false,
    };
    fila.fotos = [];
    for (const pid of r.fotos || []) fila.fotos.push(await adoptarEnTx(st.fotos, pid, { tipo: "factura", dueno: id, s }));
    const ahora = new Set(fila.fotos);
    for (const fid of previo?.fotos || []) if (!ahora.has(fid)) await borrarEnTx(st.fotos, fid, s);
    await req(st.mantenimientos.put(sellar(fila, s, previo)));

    // ¿pasa a ser la lectura actual del vehículo?
    const hoy = hoyISO(), vPrevio = !previo ? null : previo.vid === r.vid ? v : await req(st.vehiculos.get(previo.vid));
    const cambia = previo && (previo.km !== fila.km || previo.fecha !== fila.fecha || previo.vid !== fila.vid);
    const corrige = cambia && esFuente(vPrevio, previo);
    if (corrige) await recalcularKmEnTx(st, previo.vid, s);
    if (fila.km != null && fila.fecha <= hoy && !(corrige && previo.vid === fila.vid)) {
      const recs = (await req(st.mantenimientos.index("vid").getAll(r.vid))).filter((x) => !x.borrado);
      const f = kmFecha({ records: recs }, v);
      if (!f || f > hoy || fila.fecha > f || (fila.fecha === f && fila.km > v.km)) {
        /* La lectura que se sustituye se guarda si no consta en ningún sitio: así se puede volver a ella si esta era una errata */
        if (f && f <= hoy && v.km > 0 && !recs.some((x) => x.fecha === f && x.km === v.km)
          && !(await req(st.lecturas_km.index("vid").getAll(r.vid))).some((x) => !x.borrado && x.fecha === f)) {
          await ponerLecturaEnTx(st, r.vid, f, v.km, s);
        }
        await req(st.vehiculos.put(sellar({ ...v, km: fila.km, kmFecha: fila.fecha }, s, v)));
      }
    }
    return id;
  });
  emitir("mantenimientos", id, "editar");
  alPrimerGuardado();
  return obtener(id);
}

/** Borra el registro (lógico) y sus fotos. Si los km del vehículo salían de él, vuelven a la lectura anterior:
    en ese caso devuelve los km nuevos; si no, null. */
export async function eliminar(id) {
  const s = await sello();
  const km = await tx(["mantenimientos", "vehiculos", "lecturas_km", "fotos"], "readwrite", async (st) => {
    const r = await req(st.mantenimientos.get(id));
    if (!r || r.borrado) throw new ErrorDatos("no-encontrado", "No existe el registro " + id);
    for (const fid of r.fotos || []) await borrarEnTx(st.fotos, fid, s);
    await req(st.mantenimientos.put(sellar({ ...r, borrado: true }, s, r)));
    return esFuente(await req(st.vehiculos.get(r.vid)), r) ? recalcularKmEnTx(st, r.vid, s) : null;
  });
  emitir("mantenimientos", id, "eliminar");
  return km ?? null;
}

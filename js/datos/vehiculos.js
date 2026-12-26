// Vehículos (almacén `vehiculos`). Las lecturas de km viven en su propio almacén (`lecturas_km`, §10.8)
// pero hacia la UI se ven como `v.kmLog` (forma del prototipo).
//   Vehiculo { id, nombre, modelo, anio, matricula, bastidor, combustible, km, kmFecha?, kmLog?, kmPospuesto?,
//              color, tipo, itv, seguro:{cia,vence,poliza}, neumatico, fotoId|null, fotoRecorte, fotoPropia?,
//              fotoQuitada?, fotoV?, intervalos?, docs?:{permiso:[fotoId],…}, orden }
import { tx, req, ErrorDatos } from "./db.js";
import { sello, sellar } from "./ajustes.js";
import { emitir } from "./eventos.js";
import { nuevoId, RE_ID } from "./ids.js";
import { adoptarEnTx, borrarEnTx } from "./fotos.js";
import { alPrimerGuardado } from "./almacenamiento.js";
import { hoyISO } from "../dominio/formato.js";
import { recortar } from "./limites.js";

const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Quita de lo que llega de la UI los campos que gestiona la capa de datos */
function limpiar(v) {
  const o = { ...v };
  for (const k of Object.keys(o)) if (k.startsWith("_")) delete o[k];
  for (const k of ["actualizado_en", "dispositivo", "borrado", "kmLog"]) delete o[k];
  return o;
}

const idsFotos = (v) => [v?.fotoId, ...Object.values(v?.docs || {}).flat()].filter(Boolean);

/** Adjunta kmLog (de lecturas_km) a una fila de vehículo */
export function conLecturas(v, lecturas) {
  const log = lecturas.filter((l) => l.vid === v.id && !l.borrado).map((l) => ({ fecha: l.fecha, km: l.km })).sort((a, b) => a.fecha.localeCompare(b.fecha));
  const o = { ...v };
  if (log.length) o.kmLog = log;
  return o;
}

/** Vehículos vivos ordenados (orden, id) con kmLog; lectura consistente en una sola transacción */
export async function listar() {
  const { vs, ls } = await tx(["vehiculos", "lecturas_km"], "readonly", async (st) => ({
    vs: await req(st.vehiculos.getAll()),
    ls: await req(st.lecturas_km.getAll()),
  }));
  return vs
    .filter((v) => !v.borrado)
    .sort((a, b) => (a.orden ?? 1e9) - (b.orden ?? 1e9) || (a.id < b.id ? -1 : 1))
    .map((v) => conLecturas(v, ls));
}

/** Un vehículo con kmLog. Lanza `no-encontrado` si no existe o está borrado. */
export async function obtener(id) {
  const { v, ls } = await tx(["vehiculos", "lecturas_km"], "readonly", async (st) => ({
    v: await req(st.vehiculos.get(id)),
    ls: await req(st.lecturas_km.index("vid").getAll(id)),
  }));
  if (!v || v.borrado) throw new ErrorDatos("no-encontrado", "No existe el vehículo " + id);
  return conLecturas(v, ls);
}

/** Escribe (o actualiza) la lectura de km de un día dentro de una transacción en curso */
export async function ponerLecturaEnTx(st, vid, fecha, km, s) {
  const id = nuevoId("lectura", { vehiculo: vid, fecha });
  const previo = await req(st.lecturas_km.get(id));
  await req(st.lecturas_km.put(sellar({ id, vid, fecha, km }, s, previo)));
  return id;
}

/**
 * Crea o actualiza un vehículo. Para crear no pongas `id` (se genera `veh-<nombre>`).
 * Si cambian los km se anota una lectura de hoy (como el prototipo). Las fotos provisionales
 * (`fotoId`, `docs`) se adoptan aquí; las que ya no se usan se borran.
 * @returns el vehículo guardado (con kmLog)
 */
export async function guardar(v) {
  if (!v || typeof v !== "object") throw new Error("Vehículo no válido");
  const s = await sello();
  const hoy = hoyISO();
  const id = await tx(["vehiculos", "lecturas_km", "fotos"], "readwrite", async (st) => {
    let previo = v.id ? await req(st.vehiculos.get(v.id)) : undefined;
    // Borrado en otro móvil: no se resucita al guardar con una copia vieja en pantalla
    if (previo?.borrado) throw new ErrorDatos("no-encontrado", "El vehículo se ha borrado desde otro dispositivo");
    let id = v.id;
    if (!previo && !(id && RE_ID.test(id) && id.startsWith("veh-"))) {
      id = nuevoId("vehiculo", { nombre: v.nombre }, new Set(await req(st.vehiculos.getAllKeys())));
    }
    const fila = { ...recortar(limpiar(v), "vehiculo"), id };
    if (fila.seguro && typeof fila.seguro === "object") fila.seguro = recortar(fila.seguro, "seguro");
    fila.km = Number(fila.km) || 0;
    if (!previo) fila.kmFecha ||= hoy;
    else if (fila.km !== previo.km) {
      fila.kmFecha = hoy;
      await ponerLecturaEnTx(st, id, hoy, fila.km, s);
    } else if (!fila.kmFecha && previo.kmFecha) fila.kmFecha = previo.kmFecha;

    if (fila.fotoId) fila.fotoId = await adoptarEnTx(st.fotos, fila.fotoId, { tipo: "vehiculo", dueno: id, s });
    if (fila.docs) {
      const docs = {};
      for (const [cat, xs] of Object.entries(fila.docs)) {
        docs[cat] = [];
        for (const pid of xs || []) docs[cat].push(await adoptarEnTx(st.fotos, pid, { tipo: "papel", dueno: id, categoria: cat, s }));
      }
      fila.docs = docs;
    }
    // fotos que ya no cuelgan de este vehículo
    const ahora = new Set(idsFotos(fila));
    for (const fid of idsFotos(previo)) if (!ahora.has(fid)) await borrarEnTx(st.fotos, fid, s);

    if (previo?.orden != null) fila.orden = previo.orden;
    else if (fila.orden == null) {
      const todos = await req(st.vehiculos.getAll());
      fila.orden = todos.reduce((m, x) => Math.max(m, x.orden ?? -1), -1) + 1;
    }
    fila.borrado = false;
    await req(st.vehiculos.put(sellar(fila, s, previo)));
    return id;
  });
  emitir("vehiculos", id, "editar");
  alPrimerGuardado();
  return obtener(id);
}

/** Borra el vehículo y, en cascada, sus registros, lecturas y fotos (borrado lógico). */
export async function eliminar(id) {
  const s = await sello();
  await tx(["vehiculos", "mantenimientos", "lecturas_km", "fotos"], "readwrite", async (st) => {
    const v = await req(st.vehiculos.get(id));
    if (!v || v.borrado) throw new ErrorDatos("no-encontrado", "No existe el vehículo " + id);
    const recs = await req(st.mantenimientos.index("vid").getAll(id));
    const duenos = [id, ...recs.map((r) => r.id)];
    for (const r of recs) if (!r.borrado) await req(st.mantenimientos.put(sellar({ ...r, borrado: true }, s, r)));
    for (const l of await req(st.lecturas_km.index("vid").getAll(id))) {
      if (!l.borrado) await req(st.lecturas_km.put(sellar({ ...l, borrado: true }, s, l)));
    }
    for (const d of duenos) {
      for (const f of await req(st.fotos.index("dueno").getAll(d))) if (!f.borrado) await borrarEnTx(st.fotos, f.id, s);
    }
    await req(st.vehiculos.put(sellar({ ...v, borrado: true }, s, v)));
  });
  emitir("vehiculos", id, "eliminar");
}

/**
 * Anota una lectura de km ({fecha:"AAAA-MM-DD", km}). Si es igual o más reciente que la última, pasa a
 * ser la lectura actual del vehículo y se quita el «posponer» de la pregunta mensual.
 */
export async function guardarLecturaKm(id, { fecha, km }) {
  if (!RE_FECHA.test(String(fecha))) throw new Error("Fecha no válida");
  km = Number(km);
  if (!Number.isFinite(km) || km < 0) throw new Error("Kilómetros no válidos");
  const s = await sello();
  await tx(["vehiculos", "lecturas_km"], "readwrite", async (st) => {
    const v = await req(st.vehiculos.get(id));
    if (!v || v.borrado) throw new ErrorDatos("no-encontrado", "No existe el vehículo " + id);
    await ponerLecturaEnTx(st, id, fecha, km, s);
    const nuevo = { ...v };
    if (!v.kmFecha || fecha >= v.kmFecha || v.kmFecha > hoyISO()) {      // una fecha futura es una errata: no bloquea
      nuevo.km = km;
      nuevo.kmFecha = fecha;
    }
    delete nuevo.kmPospuesto;
    await req(st.vehiculos.put(sellar(nuevo, s, v)));
  });
  emitir("vehiculos", id, "editar");
  alPrimerGuardado();
  return obtener(id);
}

/** Pospone la pregunta mensual de km de esos vehículos hasta `hasta` ("AAAA-MM-DD" o Date) */
export async function posponerPreguntaKm(ids, hasta) {
  const f = hasta instanceof Date ? hoyISO(hasta) : String(hasta);
  if (!RE_FECHA.test(f)) throw new Error("Fecha no válida");
  const s = await sello();
  await tx(["vehiculos"], "readwrite", async (st) => {
    for (const id of ids || []) {
      const v = await req(st.vehiculos.get(id));
      if (v && !v.borrado) await req(st.vehiculos.put(sellar({ ...v, kmPospuesto: f }, s, v)));
    }
  });
  for (const id of ids || []) emitir("vehiculos", id, "editar");
}

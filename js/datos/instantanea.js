// Foto fija de todos los datos vivos, con la forma del prototipo (con `fotoId` en vez de data URL),
// para que las vistas y el dominio la usen igual que `db` en el prototipo.
import { tx, req } from "./db.js";
import { conLecturas } from "./vehiculos.js";
import { compararNatural } from "./ids.js";

/** @returns {{vehicles: object[], records: object[], talleres: object[], ultimaCopia: string|null}} */
export async function cargarTodo() {
  const r = await tx(["vehiculos", "mantenimientos", "lecturas_km", "talleres", "ajustes"], "readonly", async (st) => ({
    vs: await req(st.vehiculos.getAll()),
    ms: await req(st.mantenimientos.getAll()),
    ls: await req(st.lecturas_km.getAll()),
    ts: await req(st.talleres.getAll()),
    ultima: await req(st.ajustes.get("ultimaCopia")),
  }));
  const vivos = (xs) => xs.filter((x) => !x.borrado);
  return {
    vehicles: vivos(r.vs)
      .sort((a, b) => (a.orden ?? 1e9) - (b.orden ?? 1e9) || (a.id < b.id ? -1 : 1))
      .map((v) => conLecturas(v, r.ls)),
    // fecha y, en empates, orden de alta (el nn del id: -01 antes que -02, también con 3 cifras)
    records: vivos(r.ms).sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : compararNatural(a.id, b.id))),
    talleres: vivos(r.ts).sort((a, b) => (a.id < b.id ? -1 : 1)),
    ultimaCopia: r.ultima?.valor ?? null,
  };
}

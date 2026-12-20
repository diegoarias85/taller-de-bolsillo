// Talleres guardados (contactos). Ids: tal-<nombre>, inmutables aunque se renombre el taller.
//   Taller { id, nombre, tel, dir, notas }
// Los nombres «sueltos» que solo aparecen en los registros no son filas: los agrega dominio/calculos.talleresAgregado.
import { tx, req, ErrorDatos } from "./db.js";
import { sello, sellar } from "./ajustes.js";
import { emitir } from "./eventos.js";
import { nuevoId, RE_ID } from "./ids.js";
import { alPrimerGuardado } from "./almacenamiento.js";
import { mismo } from "../dominio/calculos.js";
import { recortar } from "./limites.js";

export async function listar() {
  const xs = await tx(["talleres"], "readonly", (st) => req(st.talleres.getAll()));
  return xs.filter((t) => !t.borrado).sort((a, b) => (a.id < b.id ? -1 : 1));
}

/** Renombra el taller en los registros (dentro de una transacción en curso) */
async function renombrarEnTx(st, antes, despues, s) {
  let n = 0;
  for (const r of await req(st.mantenimientos.getAll())) {
    if (!r.borrado && mismo(r.taller, antes) && r.taller !== despues) {
      await req(st.mantenimientos.put(sellar({ ...r, taller: despues }, s, r)));
      n++;
    }
  }
  return n;
}

/**
 * Crea o actualiza un taller. Para crear no pongas `id`. Si cambia el nombre, los registros que
 * lo usaban pasan a llevar el nombre nuevo (como el prototipo): no hace falta llamar a renombrar().
 * @returns el taller guardado
 */
export async function guardar(t) {
  t = recortar(t || {}, "taller");
  const nombre = String(t?.nombre ?? "").trim();
  if (!nombre) throw new Error("El taller necesita un nombre");
  const s = await sello();
  const id = await tx(["talleres", "mantenimientos"], "readwrite", async (st) => {
    const previo = t.id ? await req(st.talleres.get(t.id)) : undefined;
    if (previo?.borrado) throw new ErrorDatos("no-encontrado", "El taller se ha borrado desde otro dispositivo");
    let id = t.id;
    if (!previo && !(id && RE_ID.test(id) && id.startsWith("tal-"))) {
      id = nuevoId("taller", { nombre }, new Set(await req(st.talleres.getAllKeys())));
    }
    const fila = { id, nombre, tel: String(t.tel ?? "").trim(), dir: String(t.dir ?? "").trim(), notas: String(t.notas ?? "").trim(), borrado: false };
    if (previo && previo.nombre && !mismo(previo.nombre, nombre)) await renombrarEnTx(st, previo.nombre, nombre, s);
    await req(st.talleres.put(sellar(fila, s, previo)));
    return id;
  });
  emitir("talleres", id, "editar");
  alPrimerGuardado();
  const g = (await listar()).find((x) => x.id === id);
  return g;
}

/** Borra el contacto (lógico). Los trabajos hechos en ese taller se conservan. */
export async function eliminar(id) {
  const s = await sello();
  await tx(["talleres"], "readwrite", async (st) => {
    const t = await req(st.talleres.get(id));
    if (!t || t.borrado) throw new ErrorDatos("no-encontrado", "No existe el taller " + id);
    await req(st.talleres.put(sellar({ ...t, borrado: true }, s, t)));
  });
  emitir("talleres", id, "eliminar");
}

/** Cambia el nombre del taller en todos los registros que lo usan. Devuelve cuántos cambió. */
export async function renombrar(antes, despues) {
  const nuevo = String(despues ?? "").trim();
  if (!nuevo) throw new Error("El taller necesita un nombre");
  const s = await sello();
  const n = await tx(["mantenimientos"], "readwrite", (st) => renombrarEnTx(st, antes, nuevo, s));
  if (n) emitir("mantenimientos", null, "editar");
  return n;
}

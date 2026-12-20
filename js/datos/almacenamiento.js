// Persistencia y cuota del almacenamiento del navegador.
import * as ajustes from "./ajustes.js";

let intentado = false;

/** Pide al navegador que no borre los datos si falta espacio. Devuelve true/false y lo recuerda en ajustes. */
export async function pedirPersistencia() {
  let ok = false;
  try {
    if (typeof navigator !== "undefined" && navigator.storage?.persist) {
      ok = (await navigator.storage.persisted?.()) || (await navigator.storage.persist());
    }
  } catch (_) {
    ok = false;
  }
  try {
    await ajustes.guardar("persistencia", { concedida: !!ok, fecha: new Date().toISOString() });
  } catch (_) {
    /* sin espacio para guardar el ajuste: no es grave */
  }
  return !!ok;
}

/** Para llamar tras cada escritura: pide la persistencia solo la primera vez (en segundo plano) */
export function alPrimerGuardado() {
  if (intentado) return;
  intentado = true;
  pedirPersistencia().catch(() => {});
}

/** {usado, cuota} en bytes (null si el navegador no lo da) */
export async function estimacion() {
  try {
    const e = await navigator.storage.estimate();
    return { usado: e.usage ?? null, cuota: e.quota ?? null };
  } catch (_) {
    return { usado: null, cuota: null };
  }
}

/** Último resultado de pedirPersistencia() guardado en ajustes: {concedida, fecha} o null */
export const estadoPersistencia = () => ajustes.obtener("persistencia", null);

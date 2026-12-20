/* Errores de la capa de datos traducidos a los textos del prototipo (§10.2: sin-espacio, copia-invalida, no-encontrado). */
import { toast } from "./capas.js";

export const TXT_SIN_ESPACIO = "No queda espacio para guardar. Prueba con una foto más pequeña.";

export function msgError(e, porDefecto = "No se ha podido guardar") {
  switch (e?.code) {
    case "sin-espacio": return TXT_SIN_ESPACIO;
    case "copia-invalida": return "Ese archivo no es una copia de Taller de Bolsillo";
    case "no-encontrado": return "No se ha encontrado ese dato. Puede que se haya eliminado desde otro dispositivo.";
    default: return porDefecto;
  }
}

/** Ejecuta una escritura. Devuelve {ok:true, v} o {ok:false} (ya con su toast). */
export async function guardando(fn, porDefecto) {
  try { return { ok: true, v: await fn() }; }
  catch (e) { console.error("[taller]", e); toast(msgError(e, porDefecto)); return { ok: false }; }
}

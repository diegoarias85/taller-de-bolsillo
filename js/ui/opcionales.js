/* Módulos que la app NO necesita para funcionar (sincronización y notificaciones). Se cargan bajo demanda y,
   si alguno no existe o falla, la interfaz sigue funcionando sin esa pieza.
   En la versión pública (config.js) no hay sincronización: modSync() da null, como si no existiera. */
import { PUBLICA } from "../config.js";
const cache = {};

function cargar(clave, ruta) {
  return cache[clave] ||= import(ruta).catch(e => { console.warn(`[taller] módulo opcional no disponible: ${ruta}`, e); return null; });
}

export const modSync = () => (PUBLICA ? Promise.resolve(null) : cargar("sync", "../datos/sync.js"));
export const modNotif = () => cargar("notif", "../notificaciones/index.js");

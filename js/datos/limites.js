// Longitudes máximas de los campos de texto: las del servidor (server/pb_migrations/1795000000_esquema_inicial.js).
// La UI las usa como `maxlength` y los `guardar` recortan por si acaso, para que ninguna fila quede
// rechazada (400) para siempre en la sincronización.
export const LIMITES = {
  vehiculo: { nombre: 80, marca: 40, modelo: 80, version: 80, anio: 8, matricula: 20, bastidor: 40, combustible: 20, color: 9, tipo: 20, neumatico: 40 },
  seguro: { cia: 80, poliza: 40 },
  registro: { desc: 1000, taller: 120, notas: 2000 },
  taller: { nombre: 120, tel: 40, dir: 200, notas: 1000 },
};

/** Copia `obj` recortando los textos que superen el límite de `tabla` (clave de LIMITES) */
export function recortar(obj, tabla) {
  const lim = LIMITES[tabla] || {};
  const o = { ...obj };
  for (const [k, max] of Object.entries(lim)) if (typeof o[k] === "string" && o[k].length > max) o[k] = o[k].slice(0, max);
  return o;
}

/* Utilidades de DOM y texto (sin dependencias). */
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
/**
 * Lee un número escrito a la española. Los campos numéricos son type="text" con inputmode: un
 * type="number" con «120.500» o «45,555» queda no válido y el móvil bloquea «Guardar» sin decir nada.
 *  - entero (km, meses): se quitan puntos, comas y espacios → «120.500» = 120500
 *  - decimal (euros): «45,50», «1.234,56», «45.5» y «1.234» (miles) valen; se redondea a céntimos
 * → número, null si está vacío, NaN si no se entiende.
 */
export function leerNumero(txt, { decimal = false } = {}) {
  let s = String(txt ?? "").trim().replace(/\s|€|km/gi, "");
  if (s === "") return null;
  if (!decimal) return /^\d[\d.,]*$/.test(s) ? Number(s.replace(/[.,]/g, "")) : NaN;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");           // coma decimal: los puntos son miles
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");           // «1.234» = mil doscientos
  if (!/^\d+(\.\d+)?$/.test(s)) return NaN;
  return Math.round(Number(s) * 100) / 100;
}
/* Movimiento reducido: la lógica que espere animaciones debe tener esta rama (motion.md §7) */
export const reducido = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

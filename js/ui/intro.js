/* Pantalla de entrada (#intro de index.html; estilos y coreografía en css/motion.css).
   Se queda como mínimo lo que dura su animación y se retira en cuanto la app ha pintado la primera vista.
   Con movimiento reducido no se enseña (motion.css la oculta) y aquí se quita al momento. */

const MIN_MS = 2300;      // «Arranque»: la última letra del nombre termina hacia 2,27 s
const SALIDA_MS = 450;    // = introSale en motion.css

let fin = null;

/** La app que hay detrás vuelve a ser accesible (index.html la marca inert mientras dura la entrada). */
function liberar() {
  document.documentElement.classList.remove("intro");
  for (const id of ["app", "dock"]) { const e = document.getElementById(id); if (e) e.inert = false; }
}

/** Retira la entrada. Devuelve una promesa que se resuelve cuando ya no está (para abrir hojas después). */
export function cerrarIntro() {
  if (fin) return fin;
  const el = document.getElementById("intro");
  if (!el) { liberar(); return (fin = Promise.resolve()); }
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    el.remove(); liberar();
    return (fin = Promise.resolve());
  }
  /* Se cuenta desde el primer fotograma de la entrada (index.html lo apunta), no desde el inicio de la carga:
     en un móvil lento la primera pintura llega tarde y, si no, la salida cortaría el nombre y el lema. */
  const t0 = window.__intro0 ?? performance.now();
  const espera = Math.max(0, MIN_MS - (performance.now() - t0));
  fin = new Promise(ok => setTimeout(() => {
    el.classList.add("sale");
    liberar();                               // la portada empieza su fade-up mientras la entrada se va
    setTimeout(() => { el.remove(); ok(); }, SALIDA_MS + 50);
  }, espera));
  return fin;
}

// Eventos de cambio de datos. La UI escucha `cambios` ("cambio") y repinta.
// También se difunde a las otras pestañas / al service worker con BroadcastChannel("taller-datos").
//
//   cambios.addEventListener("cambio", (e) => e.detail /* {almacen, id, accion} */)
//   accion ∈ "crear" | "editar" | "eliminar" | "restaurar" | "sync"

export const cambios = new EventTarget();

const canal = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("taller-datos") : null;

function despachar(detail) {
  let ev;
  try {
    ev = new CustomEvent("cambio", { detail });
  } catch (_) {
    ev = new Event("cambio");
    ev.detail = detail;
  }
  cambios.dispatchEvent(ev);
}

if (canal) canal.onmessage = (e) => despachar(e.data);

/** Avisa de un cambio (local y a las demás pestañas). `id` puede ser null si afecta a muchas filas. */
export function emitir(almacen, id = null, accion = "editar") {
  const detail = { almacen, id, accion };
  despachar(detail);
  try {
    canal?.postMessage(detail);
  } catch (_) {
    /* canal cerrado */
  }
}

/** Atajo: on(fn) -> función para quitar la escucha */
export function alCambiar(fn) {
  const h = (e) => fn(e.detail);
  cambios.addEventListener("cambio", h);
  return () => cambios.removeEventListener("cambio", h);
}

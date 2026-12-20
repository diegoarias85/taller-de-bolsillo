/* Rutas por hash (§10.5): #/inicio · #/vehiculos · #/vehiculo/{id} · #/avisos · #/gastos · #/mas · #/talleres.
   El botón atrás de Android y los enlaces de las notificaciones funcionan porque cada vista es una URL. */
import { st } from "./estado.js";
import { pedirRender } from "./render.js";
import { esperaCierre } from "./capas.js";

const VISTAS = new Set(["inicio", "vehiculos", "vehiculo", "avisos", "gastos", "mas", "talleres"]);

export const hashDe = (view, vid = null) => "#/" + view + (view === "vehiculo" && vid ? "/" + encodeURIComponent(vid) : "");

export function leerHash(h = location.hash) {
  const [v, id] = h.replace(/^#\/?/, "").split("/");
  const view = VISTAS.has(v) ? v : "inicio";
  const vid = view === "vehiculo" && id ? decodeURIComponent(id) : null;
  return view === "vehiculo" && !vid ? { view: "vehiculos", vid: null } : { view, vid };
}

/** Pone st.view / st.vid según la URL. Devuelve true si la vista mostrada ha cambiado. */
function aplicar() {
  const { view, vid } = leerHash();
  const cambio = view !== st.view || vid !== st.vid;
  st.view = view;
  st.vid = vid;
  return cambio;
}

/** Navega a una vista. Si ya estás en ella, solo repinta en silencio (p. ej. pulsar su botón del dock). */
export async function go(view, vid = null) {
  await esperaCierre();                       // si acabamos de cerrar una hoja, espera a que el historial se asiente
  const destino = hashDe(view, vid);
  if (location.hash === destino) { pedirRender("silencioso"); return; }
  location.hash = destino;                    // dispara hashchange -> entrada
}

export function iniciarRutas() {
  addEventListener("hashchange", () => {
    if (aplicar()) pedirRender("entrada"); else pedirRender("silencioso");
    window.scrollTo({ top: 0 });
  });
  aplicar();
  if (!location.hash) history.replaceState(history.state, "", "#/inicio");
  return pedirRender("entrada");              // primera pintura
}

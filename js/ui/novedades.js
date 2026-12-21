/* Novedades de cada versión (app/novedades.json).
   - Al llegar una versión nueva, el aviso «Hay una versión nueva» ofrece «Novedades»: se ven los cambios ANTES de actualizar.
   - En Ajustes, «Novedades» enseña los cambios de la versión instalada y de las anteriores.
   novedades.json se pide siempre a la red (el service worker no lo sirve de caché si hay conexión),
   así la versión instalada puede leer la lista de la versión que aún no se ha aplicado.
   Formato: [{ "numero": "V011", "fecha": "AAAA-MM-DD", "cambios": ["…", { "txt": "…", "casa": true }] }, …] (la más nueva primero).
   Un cambio con "casa": true solo se enseña en la versión de casa (la que se conecta al servidor), no en la pública. */
import { PUBLICA } from "../config.js";
import { sheet, sheetHead } from "./capas.js";
import { esc } from "./util.js";
import { fmtD } from "./puente.js";
import { extra } from "./vista-mas.js";
import { versionApp } from "./render.js";

const numeroDe = v => (/^V(\d+)$/.exec(v || "") || [])[1] | 0;

async function cargar() {
  try {
    const r = await fetch("./novedades.json?t=" + Date.now(), { cache: "no-store" });
    if (!r.ok) return null;
    const lista = await r.json();
    return Array.isArray(lista) ? lista : null;
  } catch { return null; }
}

const textos = n => (n.cambios || []).map(c => (typeof c === "string" ? { txt: c } : c)).filter(c => c?.txt && !(PUBLICA && c.casa));

function bloque(n) {
  const cs = textos(n);
  if (!cs.length) return "";
  return `<section class="nov"><h3>${esc(n.numero)}${n.fecha ? ` <span class="muted small">· ${fmtD(n.fecha)}</span>` : ""}</h3>
   <ul class="lista-pts stack g4">${cs.map(c => `<li>${esc(c.txt)}</li>`).join("")}</ul></section>`;
}

/** Hoja de novedades.
 *  pendiente = true: versión nueva aún sin aplicar → cambios posteriores a la instalada + botón «Actualizar ahora».
 *  pendiente = false: la instalada y las anteriores. */
export async function verNovedades({ pendiente = false, alActualizar } = {}) {
  const lista = await cargar();
  const actual = numeroDe(extra.version);
  let elegidas = [], titulo = "Novedades";
  if (lista) {
    if (pendiente) {
      elegidas = actual ? lista.filter(n => numeroDe(n.numero) > actual) : lista.slice(0, 1);
      if (!elegidas.length) elegidas = lista.slice(0, 1);
      titulo = "Qué trae la versión nueva";
    } else {
      elegidas = actual ? lista.filter(n => numeroDe(n.numero) <= actual) : lista;
      elegidas = elegidas.filter(n => textos(n).length).slice(0, 6);   // las que no tienen nada que enseñar aquí no cuentan
    }
  }
  const cuerpo = elegidas.map(bloque).join("") ||
    `<p class="muted">${lista ? "Esta versión trae mejoras internas, sin cambios visibles." : "No se han podido cargar las novedades. Comprueba la conexión e inténtalo otra vez."}</p>`;
  sheet(`${sheetHead(titulo)}<div class="stack g14">${cuerpo}
   ${pendiente ? `<p class="small muted">Tus datos no se tocan al actualizar.</p><button class="btn green" type="button" id="nov-act">Actualizar ahora</button>` : ""}</div>`);
  const b = document.getElementById("nov-act");
  if (b) b.onclick = () => { b.disabled = true; b.textContent = "Actualizando…"; alActualizar?.(); };
  if (pendiente && elegidas[0]) marcarVistas(elegidas[0].numero);   // ya las ha leído: no se repiten al abrir la versión nueva
}

/* Tras actualizar, la primera vez que se abre la versión nueva se enseñan sus novedades (una sola vez).
   Hace falta porque las versiones anteriores a esta no tenían el botón «Novedades» en el aviso. */
const CLAVE = "taller-novedades-vistas";
const marcarVistas = numero => { try { if (numeroDe(numero) > numeroDe(localStorage.getItem(CLAVE))) localStorage.setItem(CLAVE, numero); } catch {} };

export async function novedadesTrasActualizar({ hayDatos, hojaAbierta }) {
  let actual = extra.version;
  for (let i = 0; i < 10 && !actual; i++) {
    actual = await Promise.race([versionApp().catch(() => null), new Promise(r => setTimeout(() => r(null), 1000))]);
    if (!actual) await new Promise(r => setTimeout(r, 1000));
  }
  if (!/^V\d+$/.test(actual || "")) return;
  let vistas = null;
  try { vistas = localStorage.getItem(CLAVE); } catch { return; }
  marcarVistas(actual);
  /* Instalación nueva (sin datos): no hay nada que contar. Ya vistas: tampoco. */
  if (numeroDe(vistas) >= numeroDe(actual) || (!vistas && !hayDatos())) return;
  if (hojaAbierta()) return;
  const lista = await cargar();
  const nuevas = (lista || []).filter(n => numeroDe(n.numero) > numeroDe(vistas) && numeroDe(n.numero) <= numeroDe(actual) && textos(n).length);
  if (!nuevas.length || hojaAbierta()) return;
  sheet(`${sheetHead("Novedades de la " + esc(actual))}<div class="stack g14">${nuevas.slice(0, 3).map(bloque).join("")}
   <button class="btn green" type="button" data-close>Entendido</button></div>`);
}

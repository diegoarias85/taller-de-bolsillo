/* Capas: hoja modal, visor de fotos, panel a pantalla completa (tutorial) y toasts.
   El botón atrás de Android cierra primero el visor y después la hoja: cada capa abierta añade una
   entrada al historial (misma URL) y se retira con history.back() al cerrarla desde la interfaz.
   Los cierres son instantáneos (sin animación), como el prototipo. */
import { $ } from "./util.js";
import { ic } from "./iconos.js";

let focoAntes = null;
let capas = 0;                 // entradas de historial que hemos añadido
let ignorarPop = null;         // resolver de una espera de history.back() provocada por nosotros
let espera = Promise.resolve();

/** Promesa que se resuelve cuando termina el history.back() de cerrar una capa (para navegar justo después) */
export const esperaCierre = () => espera;

function empujar() {
  history.pushState({ capa: 1 }, "", location.href);
  capas++;
}
function soltar(porAtras) {
  if (porAtras) { capas = Math.max(0, capas - 1); return; }
  if (capas > 0 && history.state?.capa) {
    capas--;
    espera = new Promise(res => {
      ignorarPop = res;
      setTimeout(() => { if (ignorarPop === res) { ignorarPop = null; res(); } }, 400);
      history.back();
    });
  } else if (capas > 0) capas--;
}
addEventListener("popstate", () => {
  if (ignorarPop) { const r = ignorarPop; ignorarPop = null; r(); return; }
  if (document.querySelector(".visor")) { cerrarVisor({ porAtras: true }); return; }
  if (panelAbierto()) { cerrarPanel({ porAtras: true }); return; }
  if (sheetAbierta()) closeSheet({ porAtras: true });
});

/* Con una hoja, el panel o el visor abiertos, lo de detrás no recibe foco ni lectura (inert); con el visor, tampoco la hoja */
function actualizarInert() {
  const hoja = !!$("#layer").innerHTML, vis = !!document.querySelector(".visor") || panelAbierto();
  $("#app")?.toggleAttribute("inert", hoja || vis);
  $("#dock")?.toggleAttribute("inert", hoja || vis);
  $("#layer")?.toggleAttribute("inert", vis);
}

/* ---------- Hoja ---------- */
export const sheetAbierta = () => !!$("#layer").innerHTML;

/* Si el repintado de fondo sustituye el botón que abrió la hoja, el foco vuelve a su equivalente (mismo data-*) */
const ATTRS = ["act", "rec", "car", "go", "doc", "taller"];
let focoSel = null;
function selectorDe(el) {
  if (!el?.dataset) return null;
  const a = ATTRS.find(k => el.dataset[k] !== undefined);
  return a ? `[data-${a}="${CSS.escape(el.dataset[a])}"]` : null;
}
function devolverFoco() {
  if (focoAntes?.isConnected) focoAntes.focus({ preventScroll: true });
  else if (focoSel) document.querySelector(focoSel)?.focus({ preventScroll: true });
  focoAntes = null; focoSel = null;
}

export function sheet(html, { estatica = false } = {}) {
  const layer = $("#layer");
  if (!layer.innerHTML) { focoAntes = document.activeElement; focoSel = selectorDe(focoAntes); empujar(); }
  layer.innerHTML = `<div class="scrim" data-close${estatica ? " data-estatica" : ""}><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-t">${html}</div></div>`;
  $("#layer .sheet h2")?.setAttribute("id", "sheet-t");
  actualizarInert();
  $("#layer .sheet [data-close]")?.focus({ preventScroll: true });
}

export function closeSheet({ porAtras = false } = {}) {
  const layer = $("#layer");
  if (!layer.innerHTML) return;
  layer.innerHTML = "";
  actualizarInert();
  devolverFoco();
  soltar(porAtras);
}

export const sheetHead = t => `<div class="row between sheet-h"><h2>${t}</h2><button class="round" data-close aria-label="Cerrar">${ic("x")}</button></div>`;

/** Botón de dos pasos: la primera pulsación cambia el texto («Pulsa otra vez para …»), la segunda ejecuta.
    Si no se confirma en 4 s o el botón pierde el foco, vuelve a su estado inicial (QA C6). */
export function confirmar(btn, txt, fn) {
  const original = btn.textContent;
  let t = null;
  const desarmar = () => { clearTimeout(t); if (!btn.dataset.armed) return; delete btn.dataset.armed; btn.textContent = original; };
  btn.setAttribute("aria-live", "polite");
  btn.onclick = () => {
    if (btn.dataset.armed) { clearTimeout(t); fn(); return; }
    btn.dataset.armed = 1; btn.textContent = txt;
    t = setTimeout(desarmar, 4000);
  };
  btn.addEventListener("blur", () => setTimeout(desarmar, 150));
}

/* ---------- Visor de fotos (facturas, tickets, papeles) ---------- */
/** urls: lista de URLs ya resueltas */
export function visor(urls, i = 0) {
  const habia = document.querySelector(".visor");
  const antes = habia ? habia._antes : document.activeElement;
  document.querySelectorAll(".visor").forEach(x => x.remove());
  if (!urls.length) return;
  const el = document.createElement("div");
  el.className = "visor";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-modal", "true");
  el.setAttribute("aria-label", "Factura o ticket");
  const pinta = () => {
    el.innerHTML = `<img src="${urls[i]}" alt="Foto ${i + 1} de ${urls.length}">
   <div class="visor-bar">${urls.length > 1 ? `<button type="button" data-v="-1" aria-label="Anterior">${ic("back")}</button><span class="num">${i + 1} / ${urls.length}</span><button type="button" data-v="1" aria-label="Siguiente">${ic("next")}</button>` : "<span></span>"}<button type="button" data-v="x" aria-label="Cerrar">${ic("x")}</button></div>`;
  };
  pinta();
  el.onclick = e => {
    e.stopPropagation();
    const b = e.target.closest("[data-v]");
    if (!b) { if (e.target === el) cerrarVisor(); return; }
    if (b.dataset.v === "x") cerrarVisor();
    else { i = (i + +b.dataset.v + urls.length) % urls.length; pinta(); }
  };
  el._antes = antes;
  if (!habia) empujar();
  document.body.append(el);
  actualizarInert();
  el.querySelector('[data-v="x"]')?.focus();
}

export function cerrarVisor({ porAtras = false } = {}) {
  const els = document.querySelectorAll(".visor");
  if (!els.length) return;
  els.forEach(x => x.remove());
  actualizarInert();
  els.forEach(x => { const a = x._antes; a?.isConnected && a.focus?.(); });
  soltar(porAtras);
}

/* ---------- Panel a pantalla completa (tutorial) ---------- */
let panelEl = null, panelFin = null, panelFoco = null, panelSel = null;
export const panelAbierto = () => !!panelEl;

/** Pone `el` como capa modal a pantalla completa. `alCerrar` se llama al cerrarla, con el historial ya asentado
    (así puede abrir una hoja justo después). */
export function panel(el, alCerrar) {
  if (panelEl) return;
  panelEl = el; panelFin = alCerrar || null;
  panelFoco = document.activeElement; panelSel = selectorDe(panelFoco);
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-modal", "true");
  empujar();
  document.body.append(el);
  actualizarInert();
}

export async function cerrarPanel({ porAtras = false } = {}) {
  if (!panelEl) return;
  const fin = panelFin;
  panelEl.remove();
  panelEl = panelFin = null;
  actualizarInert();
  if (panelFoco?.isConnected) panelFoco.focus({ preventScroll: true });
  else if (panelSel) document.querySelector(panelSel)?.focus({ preventScroll: true });
  panelFoco = panelSel = null;
  soltar(porAtras);
  if (!porAtras) await espera;
  fin?.();
}

/* ---------- Toasts ---------- */
const TOAST_MS = 2400;   // --toast-hold

export function toast(t) {
  document.querySelectorAll(".toast:not([data-persist])").forEach(x => x.remove());
  const el = document.createElement("div");
  el.className = "toast";
  el.setAttribute("role", "status");
  el.textContent = t;
  document.body.append(el);
  setTimeout(() => el.remove(), TOAST_MS);
}

/** Toast persistente de «Hay una versión nueva» con acción «Actualizar» (componentes.md 2.4) */
export function toastVersionNueva(alActualizar, alVerNovedades) {
  if (document.querySelector(".toast-act")) return;
  const el = document.createElement("div");
  el.className = "toast toast-act";
  el.setAttribute("role", "status");
  el.dataset.persist = "";
  el.innerHTML = `<span>Hay una versión nueva</span>${alVerNovedades ? `<button class="chip" type="button" data-nov>Novedades</button>` : ""}<button class="chip" type="button" data-actualizar>Actualizar</button>`;
  const b = el.querySelector("[data-actualizar]");
  b.onclick = () => { b.disabled = true; b.textContent = "Actualizando…"; alActualizar(); };
  const n = el.querySelector("[data-nov]");
  if (n) n.onclick = () => alVerNovedades();
  document.body.append(el);
}

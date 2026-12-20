/* Repintado de la vista y del dock.
   - pedirRender(movimiento) junta las peticiones (eventos de datos, guardados, sync) en un solo repintado.
   - movimiento = "entrada" (cambia la vista: fadeUp + barras + medidor), "datos" (solo barras de Gastos) o
     "silencioso" (nada; por defecto). Se escribe en data-motion del .view (design/motion.md §4.1). */
import { $, $$ } from "./util.js";
import { ic } from "./iconos.js";
import { st, ctx, ahora } from "./estado.js";
import { cargarTodo } from "../datos/instantanea.js";
import { precargar, alLlegarFoto } from "./fotos-ui.js";
import { avisos } from "./puente.js";
import { vInicio, vVehiculos, vAvisos } from "./vistas-inicio.js";
import { vVehiculo, fotosDeFicha } from "./vista-ficha.js";
import { vGastos } from "./vista-gastos.js";
import { vMas, extra } from "./vista-mas.js";
import { vTalleres } from "./vista-talleres.js";
import { modSync, modNotif } from "./opcionales.js";

const VISTAS = { inicio: vInicio, vehiculos: vVehiculos, vehiculo: vVehiculo, avisos: vAvisos, gastos: vGastos, mas: vMas, talleres: vTalleres };
const PRIO = { silencioso: 0, datos: 1, entrada: 2 };

let pendiente = null, bucleP = null;
const oyentes = new Set();

/** Se llama cuando termina cada repintado (main.js lo usa para la bienvenida y el tema) */
export const alRenderizar = fn => { oyentes.add(fn); return () => oyentes.delete(fn); };

export function pedirRender(mov = "silencioso") {
  if (!pendiente || PRIO[mov] > PRIO[pendiente]) pendiente = mov;
  return bucleP ||= bucle();
}

async function bucle() {
  try {
    while (pendiente) {
      const mov = pendiente;
      pendiente = null;
      try { await render(mov); } catch (e) { console.error("[taller] error al pintar", e); if (!$("#app").firstElementChild) pintarFallo(); }
    }
  } finally { bucleP = null; }
  oyentes.forEach(fn => { try { fn(); } catch (e) { console.error(e); } });
}

async function render(mov) {
  ctx.hoy = ahora();                                 // «hoy» se recalcula en cada render
  ctx.db = await cargarTodo();
  ctx.cargado = true;

  /* Una ficha de un vehículo que ya no existe vuelve a Inicio */
  if (st.view === "vehiculo" && !ctx.db.vehicles.some(v => v.id === st.vid)) {
    st.view = "inicio"; st.vid = null;
    if (location.hash !== "#/inicio") history.replaceState(history.state, "", "#/inicio");
  }

  /* Datos de fuera que necesita «Más» (opcionales: si fallan, esa fila queda en su estado «sin servicio») */
  if (st.view === "mas") await cargarExtra();

  /* Fotos que las plantillas leen en síncrono */
  const ids = ctx.db.vehicles.map(v => v.fotoId);
  if (st.view === "vehiculo") ids.push(...fotosDeFicha(ctx.db.vehicles.find(v => v.id === st.vid)));
  await precargar(ids);

  /* Conservar posición al repintar sin cambiar de vista */
  const conservar = mov !== "entrada";
  const y = window.scrollY, gl = $(".garage")?.scrollLeft ?? 0, cl = $(".chips")?.scrollLeft ?? 0;

  /* Lo que se está escribiendo en la pregunta mensual de km no se pierde si llega un repintado de fondo */
  const escrito = conservar ? $$(".kmrow input").map(i => [i.closest(".kmrow").dataset.kmv, i.value, i === document.activeElement]) : [];

  const app = $("#app");
  /* QA C4: el repintado no debe tirar el foco. Se recuerda el control enfocado por su data-* y se devuelve. */
  const act = document.activeElement, enApp = app.contains(act) && act !== app;
  const selFoco = conservar && enApp ? selectorFoco(act) : null;
  const primera = !app.firstElementChild;
  app.innerHTML = `<div class="view" data-motion="${mov}">${VISTAS[st.view]()}</div>`;
  const h1 = app.querySelector("h1");
  document.title = h1 && st.view !== "inicio" ? `${h1.textContent} · Taller de Bolsillo` : "Taller de Bolsillo";
  if (selFoco) app.querySelector(selFoco)?.focus({ preventScroll: true });
  else if (mov === "entrada" && !primera && !document.querySelector("#layer .sheet") && h1) {
    /* Al cambiar de vista, el foco va al título (teclado y TalkBack empiezan por arriba de la nueva pantalla) */
    h1.tabIndex = -1; h1.focus({ preventScroll: true });
  }
  [...app.firstElementChild.children].forEach((el, i) => el.style.setProperty("--i", Math.min(i, 8)));

  if (conservar) {
    const g = $(".garage"), c = $(".chips");
    if (g) g.scrollLeft = gl;
    if (c) c.scrollLeft = cl;
    if (window.scrollY !== y) window.scrollTo({ top: y });
    escrito.forEach(([id, val, foco]) => {
      const inp = $$(".kmrow").find(f => f.dataset.kmv === id)?.querySelector("input");
      if (!inp) return;
      inp.value = val;
      if (foco) inp.focus({ preventScroll: true });
    });
  }
  pintarDock();
}

/* La primera pintura falló (IndexedDB bloqueada, navegación privada, disco lleno…): en vez de una pantalla
   en blanco, un aviso con «Reintentar». Los datos no se tocan. */
function pintarFallo() {
  const app = $("#app");
  app.innerHTML = `<div class="view"><section class="card" style="padding:20px;display:grid;gap:12px;margin-top:24px">
   <h1>No se han podido abrir tus datos</h1>
   <p class="muted">Puede pasar en navegación privada, sin espacio libre o si la app está abierta en otra pestaña. Tus datos siguen guardados.</p>
   <button class="btn green" type="button">Reintentar</button></section></div>`;
  app.querySelector("button").onclick = () => location.reload();   // la conexión a la base se abre de cero
}

const ATTRS_FOCO =["act", "car", "go", "rec", "doc", "taller", "filtro", "modo", "kmv"];
function selectorFoco(el) {
  const c = el.closest(ATTRS_FOCO.map(a => `[data-${a}]`).join(","));
  if (!c) return null;
  const a = ATTRS_FOCO.find(k => c.dataset[k] !== undefined);
  return `[data-${a}="${CSS.escape(c.dataset[a])}"]`;
}

/* Nada de fuera hace esperar al pintado más de TOPE_EXTRA_MS (p. ej. serviceWorker.ready puede no resolverse nunca) */
const TOPE_EXTRA_MS = 300;
const conTope = p => Promise.race([p, new Promise(r => setTimeout(() => r(null), TOPE_EXTRA_MS))]);

/* Versión de la app = la del service worker que controla la página (hash del contenido, la misma que sw.js) */
export function versionApp() {
  const sw = navigator.serviceWorker?.controller;
  if (!sw) return Promise.resolve(null);
  return new Promise(ok => {
    const ch = new MessageChannel();
    ch.port1.onmessage = e => ok(e.data?.numero || e.data?.version || null);   // «V003»; el hash si el SW es anterior a la numeración
    sw.postMessage({ tipo: "VERSION?" }, [ch.port2]);
  });
}

/* Si la versión no llega a tiempo (SW recién actualizado o lento), se sigue esperando en segundo plano
   y Ajustes se repinta en cuanto llega, en vez de quedarse en «versión sin instalar» */
let esperandoVersion = false;
function versionEnSegundoPlano() {
  if (esperandoVersion) return;
  esperandoVersion = true;
  const fijar = v => {
    if (!v || extra.version) return;
    extra.version = v;
    if (st.view === "mas") pedirRender("silencioso");
  };
  const preguntar = () => versionApp().then(fijar).catch(() => {});
  if (navigator.serviceWorker?.controller) preguntar();
  navigator.serviceWorker?.addEventListener("controllerchange", preguntar);
}

let reintentoNotif = false;
async function cargarExtra() {
  extra.instalable = !!ctx.instalable;
  if (!extra.version) extra.version = await conTope(versionApp().catch(() => null));
  if (!extra.version) versionEnSegundoPlano();
  const [n, s] = await Promise.all([
    conTope((async () => { const m = await modNotif(); return m ? await (m.estado ?? m.default?.estado)?.() : null; })().catch(() => null)),
    conTope((async () => { const m = await modSync(); return m ? await (m.estado ?? m.default?.estado)?.() : null; })().catch(() => null)),
  ]);
  /* Si el estado tarda más del tope (móvil lento al abrir), se conserva el último conocido en vez de pintar «No disponible» */
  extra.notif = n ?? extra.notif; extra.sync = s ?? extra.sync;
  if (!n && !reintentoNotif) { reintentoNotif = true; setTimeout(() => { if (st.view === "mas") pedirRender("silencioso"); }, 800); }   // un solo reintento
  if (n) reintentoNotif = false;
}

/* Una foto que llega de fuera (descarga en segundo plano) repinta sin animación */
alLlegarFoto(() => pedirRender("silencioso"));

/* ---------- Dock: se crea una vez y se actualiza en sitio (conserva el foco) ---------- */
const DOCK = [["inicio", "Inicio", "home"], ["vehiculos", "Vehículos", "car"], ["nuevo", "Añadir mantenimiento", "plus"], ["avisos", "Avisos", "bell"], ["mas", "Ajustes", "gear"]];

function pintarDock() {
  const nav = $("#dock");
  if (!nav.children.length) {
    nav.innerHTML = DOCK.map(([k, l, i]) => k === "nuevo"
      ? `<button class="add" data-act="mant" aria-label="${l}">${ic(i, 2)}</button>`
      : `<button data-go="${k}" aria-label="${l}">${ic(i)}</button>`).join("");
  }
  const n = avisos().length, cur = st.view === "vehiculo" ? "vehiculos" : st.view === "talleres" || st.view === "gastos" ? "mas" : st.view;
  $$("button[data-go]", nav).forEach(b => {
    if (b.dataset.go === cur) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    if (b.dataset.go === "avisos") {
      let bd = b.querySelector(".badge");
      if (n) {
        if (!bd) { bd = document.createElement("span"); bd.className = "badge"; bd.setAttribute("aria-hidden", "true"); b.append(bd); }
        bd.textContent = n;
        b.setAttribute("aria-label", `Avisos, ${n} ${n === 1 ? "pendiente" : "pendientes"}`);
      } else {
        bd?.remove();
        b.setAttribute("aria-label", "Avisos");
      }
    }
  });
}

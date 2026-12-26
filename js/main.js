/* Taller de Bolsillo - arranque de la interfaz.
   Lee y escribe solo a través de ./datos, ./dominio y ./notificaciones (contrato §10).
   Aquí se conectan: rutas, clics delegados, tema, service worker, instalación, notificaciones y sincronización. */
import { cambios } from "./datos/eventos.js";
import * as ajustes from "./datos/ajustes.js";
import { st, ctx, ahora } from "./ui/estado.js";
import { $, $$ } from "./ui/util.js";
import { V, talleres } from "./ui/puente.js";
import { toast, closeSheet, sheetAbierta, cerrarVisor, cerrarPanel, panelAbierto, visor, toastVersionNueva, pedirCierre, hayCambios } from "./ui/capas.js";
import { pedirRender, alRenderizar } from "./ui/render.js";
import { iniciarRutas, go, leerHash } from "./ui/ruta.js";
import { urlsDe, invalidarUrls } from "./ui/fotos-ui.js";
import { extra, parchearFilaServidor } from "./ui/vista-mas.js";
import { modSync, modNotif } from "./ui/opcionales.js";
import { formVehiculo, formFoto } from "./ui/hoja-vehiculo.js";
import { formMant } from "./ui/hoja-mant.js";
import { formKm, enviarKmMes, posponerKm } from "./ui/hoja-km.js";
import { formIntervalos } from "./ui/hoja-intervalos.js";
import { formItv, formItvResultado } from "./ui/hoja-itv.js";
import { formDocs } from "./ui/hoja-docs.js";
import { formHistorial } from "./ui/hoja-historial.js";
import { formTaller } from "./ui/hoja-taller.js";
import { exportar, importar } from "./ui/hoja-copia.js";
import { formServidor, parchearHojaServidor } from "./ui/hoja-servidor.js";
import { mostrarBienvenidaSiToca } from "./ui/hoja-bienvenida.js";
import { verTutorial } from "./ui/tutorial.js";
import { cerrarIntro } from "./ui/intro.js";
import { verNovedades, novedadesTrasActualizar } from "./ui/novedades.js";

/* ---------- Tema (se recuerda entre sesiones y actualiza theme-color) ---------- */
const COLOR_TEMA = { light: "#eceef1", dark: "#111317" };

function aplicarTema(t) {
  const r = document.documentElement;
  if (t === "light" || t === "dark") {
    r.dataset.theme = t;
    try { localStorage.setItem("taller-tema", t); } catch (_) { /* solo evita el destello al cargar */ }
    $$('meta[name="theme-color"]').forEach(m => { m.removeAttribute("media"); m.content = COLOR_TEMA[t]; });
  }
}
function temaActualOscuro() {
  const r = document.documentElement;
  return r.dataset.theme ? r.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
}
async function alternarTema() {
  const nuevo = temaActualOscuro() ? "light" : "dark";
  aplicarTema(nuevo);
  try { await ajustes.guardar("tema", nuevo); } catch (_) { /* el tema ya está aplicado */ }
}

/* ---------- Copiar al portapapeles ---------- */
function copiar(txt, ok) {
  if (!txt) return;
  Promise.resolve().then(() => navigator.clipboard.writeText(txt)).then(() => toast(ok), () => toast("No se ha podido copiar"));
}

/* ---------- Buscar recambios ----------
   Copia la matrícula (sin espacios) y abre la tienda en otra pestaña para pegarla en su buscador.
   La matrícula no viaja en la dirección: solo la pega la persona si quiere. window.open va en el
   mismo clic, sin await delante, para que el navegador no lo bloquee. */
const TIENDA_RECAMBIOS = "https://www.autodoc.es/";
function buscarRecambios() {
  const m = (V(st.vid)?.matricula || "").replace(/[\s-]+/g, "").toUpperCase();
  if (m) {
    let copia;      // se lanza antes de abrir la tienda: después la app pierde el foco y el navegador lo negaría
    try { copia = navigator.clipboard.writeText(m); } catch (e) { copia = Promise.reject(e); }
    copia.then(() => toast(`Matrícula ${m} copiada: pégala en el buscador de la tienda`), () => toast("Abre la tienda y escribe la matrícula"));
  }
  window.open(TIENDA_RECAMBIOS, "_blank", "noopener");
}

/* ---------- Instalación ---------- */
const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

addEventListener("beforeinstallprompt", e => {
  e.preventDefault();
  if (standalone()) return;
  ctx.promptInstalacion = e;
  ctx.instalable = true;
  if (st.view === "mas") pedirRender("silencioso");
});
addEventListener("appinstalled", () => {
  ctx.promptInstalacion = null; ctx.instalable = false;
  ajustes.guardar("instalada", true).catch(() => {});
  toast("Taller de Bolsillo instalada");
  if (st.view === "mas") pedirRender("silencioso");
});
async function instalar() {
  const p = ctx.promptInstalacion;
  if (!p) return;
  p.prompt();
  try { await p.userChoice; } catch (_) { /* cerrado sin elegir */ }
  ctx.promptInstalacion = null; ctx.instalable = false;
  pedirRender("silencioso");
}

/* ---------- Notificaciones ---------- */
const TXT_BLOQUEADAS = "El móvil las tiene bloqueadas: Ajustes › Aplicaciones › Taller de Bolsillo › Notificaciones";

async function cambiarNotificaciones(sw) {
  const n = await modNotif();
  const sub = $("#not-sub");
  if (!n) { sw.checked = false; toast("Las notificaciones no están disponibles"); return; }
  try {
    if (sw.checked) {
      sw.disabled = true;
      if (sub) sub.textContent = "Esperando tu respuesta…";
      const r = await (n.activar ?? n.default?.activar)();
      toast(r?.ok !== false ? "Notificaciones activadas"
        : r.motivo === "denegado" ? TXT_BLOQUEADAS
        : "No se han activado las notificaciones");
    } else {
      await (n.desactivar ?? n.default?.desactivar)();
      toast("Notificaciones desactivadas");
    }
  } catch (e) { console.warn("[taller] notificaciones", e); }
  pedirRender("silencioso");             // vuelve a leer notificaciones.estado(): activadas, apagadas o bloqueadas
}

/* Aviso de prueba: no mira los vehículos ni toca lo ya avisado (avisosEnviados) */
async function enviarAvisoPrueba() {
  const n = await modNotif();
  const permiso = typeof Notification === "undefined" ? "no-soportado" : Notification.permission;
  if (!n || permiso === "no-soportado") { toast("Las notificaciones no están disponibles"); return; }
  if (permiso !== "granted") {
    toast(permiso === "denied" ? TXT_BLOQUEADAS : "Activa primero las notificaciones, en la fila de arriba");
    return;
  }
  let ok = false;
  try {
    ok = await (n.mostrarAviso ?? n.default?.mostrarAviso)({
      titulo: "Taller de Bolsillo · aviso de prueba", cuerpo: "Así te llegarán los avisos de tus vehículos",
      tag: "prueba-" + Date.now(), url: "#/mas"        // tag distinto cada vez: si se repitiera, Android lo cambiaría sin sonar
    });
  } catch (e) { console.warn("[taller] aviso de prueba", e); }
  toast(ok ? "Aviso de prueba enviado" : "No se ha podido enviar el aviso");
}

/* ---------- Service worker y versión nueva ---------- */
let pidiendoActualizar = false;

async function actualizarApp() {
  pidiendoActualizar = true;
  const reg = await navigator.serviceWorker.getRegistration();
  (reg?.waiting || reg?.installing || navigator.serviceWorker.controller)?.postMessage({ tipo: "SKIP_WAITING" });
  setTimeout(() => location.reload(), 3000);        // por si el nuevo service worker ya había tomado el control
}

/* Hash de la versión de un service worker; null si no contesta en 2 s (en la duda, se avisa) */
function versionDe(sw) {
  if (!sw) return Promise.resolve(null);
  return new Promise(ok => {
    const ch = new MessageChannel();
    ch.port1.onmessage = e => ok(e.data?.version || null);
    setTimeout(() => ok(null), 2000);
    sw.postMessage({ tipo: "VERSION?" }, [ch.port2]);
  });
}

async function registrarSW() {
  if (!("serviceWorker" in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.register("./sw.js", { type: "module", scope: "./" });
    /* Ya actualizando: no se vuelve a ofrecer (el SW nuevo puede avisar otra vez antes de recargar).
       Tras recargar, el navegador puede instalar otra vez la MISMA versión: se activa sin avisar (y sin recargar).
       Al abrir las novedades se quita el aviso: la hoja ya trae su propio «Actualizar ahora» y el aviso la tapaba. */
    const hayNueva = async () => {
      if (pidiendoActualizar) return;
      const nuevo = reg.waiting || reg.installing;
      if (!nuevo) return;                                // ya se ha activado: no queda nada que ofrecer
      const [suya, actual] = await Promise.all([versionDe(nuevo), versionDe(navigator.serviceWorker.controller)]);
      if (pidiendoActualizar) return;
      if (suya && suya === actual) { nuevo.postMessage({ tipo: "SKIP_WAITING" }); return; }
      toastVersionNueva(actualizarApp, () => {
        document.querySelector(".toast-act")?.remove();
        verNovedades({ pendiente: true, alActualizar: actualizarApp });
      });
    };
    if (reg.waiting && navigator.serviceWorker.controller) hayNueva();
    reg.addEventListener("updatefound", () => {
      const w = reg.installing;
      w?.addEventListener("statechange", () => { if (w.state === "installed" && navigator.serviceWorker.controller) hayNueva(); });
    });
    navigator.serviceWorker.addEventListener("message", e => {
      if (e.data?.tipo === "VERSION_NUEVA") hayNueva();
      /* Pulsar una notificación con la app abierta: el SW pide ir a la ruta del aviso (#/vehiculo/…, #/avisos, #/inicio) */
      if (e.data?.tipo === "NAVEGAR" && typeof e.data.hash === "string" && e.data.hash.startsWith("#/")) {
        if (panelAbierto()) return;           // con el tutorial abierto no se cambia de pantalla por detrás
        if (hayCambios()) { toast("Tienes un formulario sin guardar. Ciérralo o guárdalo para ver el aviso."); return; }
        cerrarVisor(); closeSheet();
        const { view, vid } = leerHash(e.data.hash);
        go(view, vid);
      }
    });
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (pidiendoActualizar) location.reload(); });
  } catch (e) { console.warn("[taller] no se pudo registrar el service worker", e); }
}

/* ---------- Sincronización con el servidor de casa ---------- */
async function iniciarSync() {
  try {
    const m = await modSync();
    const s = m && (m.estado ? m : m.default);
    if (!s) return;
    /* sync.js se inicia solo al importarse (abrir, volver a primer plano, online, tras guardar, cada 60 s / 5 min). Aquí
       solo se escucha su estado para pintarlo: se parchean nodos, nunca se repinta la vista ni la hoja (motion.md §6.7). */
    const pintar = est => {
      /* El libro de la ficha marca lo pendiente de enviar: se repinta cuando cambia lo que queda por subir */
      const antes = extra.sync;
      if (st.view === "vehiculo" && (!antes || antes.pendientes !== est?.pendientes || antes.errores !== est?.errores || antes.configurado !== est?.configurado)) pedirRender("silencioso");
      extra.sync = est;
      parchearFilaServidor(est);
      parchearHojaServidor(est);
    };
    s.on?.("estado", pintar);
    pintar(await s.estado());
  } catch (e) { console.warn("[taller] sincronización no disponible", e); }
}

/* ---------- Clics delegados ---------- */
const ACCIONES = {
  mant: () => formMant(), km: formKm, exportar, docs: () => formDocs(), historial: formHistorial, intervalos: formIntervalos,
  "km-posponer": posponerKm, "taller-nuevo": () => formTaller(),
  "copiar-vin": () => copiar(V(st.vid)?.bastidor, "Nº de bastidor copiado"),
  "copiar-poliza": () => copiar(V(st.vid)?.seguro?.poliza, "Nº de póliza copiado"),
  recambios: buscarRecambios, itv: formItv,
  foto: formFoto, nuevo: () => formVehiculo(), editar: () => formVehiculo(V(st.vid)),
  tema: alternarTema, servidor: formServidor, instalar, novedades: () => verNovedades(), tutorial: () => verTutorial(), "aviso-prueba": enviarAvisoPrueba
};

document.addEventListener("click", async e => {
  const t = e.target.closest("[data-go],[data-car],[data-act],[data-filtro],[data-close],[data-rec],[data-modo],[data-doc],[data-taller]");
  if (!t) return;
  if (t.dataset.close !== undefined) { if (t === e.target || t.tagName === "BUTTON") pedirCierre(); return; }
  if (t.dataset.go) go(t.dataset.go);
  else if (t.dataset.car) go("vehiculo", t.dataset.car);
  else if (t.dataset.rec) { const r = ctx.db.records.find(x => x.id === t.dataset.rec); r?.itv ? formItvResultado(r) : formMant(r); }
  else if (t.dataset.filtro) { st.filtro = t.dataset.filtro; pedirRender("datos"); }
  else if (t.dataset.modo) { st.modo = t.dataset.modo; pedirRender("datos"); }
  else if (t.dataset.doc) {
    const xs = V(st.vid)?.docs?.[t.dataset.doc];
    if (xs?.length) { const u = await urlsDe(xs); u.length ? visor(u.map(x => x.url), 0) : formDocs(t.dataset.doc); }
    else formDocs(t.dataset.doc);
  }
  else if (t.dataset.taller !== undefined) formTaller(talleres().find(x => x.nombre === t.dataset.taller));
  else ACCIONES[t.dataset.act]?.();
});

document.addEventListener("submit", e => {
  const fm = e.target.closest(".kmrow");
  if (!fm) return;
  e.preventDefault();
  enviarKmMes(fm);
});
/* Si se cambia la cifra después de un aviso de km que no encaja, hay que volver a confirmar */
document.addEventListener("input", e => { if (e.target.closest?.(".kmrow")) delete e.target.dataset.ok; });
document.addEventListener("change", e => {
  if (e.target.id === "imp-file" && e.target.files[0]) { importar(e.target.files[0]); e.target.value = ""; }
  else if (e.target.id === "sw-notif") cambiarNotificaciones(e.target);
});
document.addEventListener("keydown", e => {
  if (e.key !== "Escape") return;
  if (document.querySelector(".visor")) cerrarVisor(); else if (panelAbierto()) cerrarPanel(); else if (sheetAbierta()) pedirCierre();
});

/* ---------- La fecha «hoy» se recalcula cuando la app vuelve a primer plano en otro día ---------- */
function otroDia() { return ahora().toDateString() !== ctx.hoy.toDateString(); }
document.addEventListener("visibilitychange", () => { if (!document.hidden && otroDia()) pedirRender("silencioso"); });
addEventListener("focus", () => { if (otroDia()) pedirRender("silencioso"); });

/* ---------- Datos que cambian (otra pestaña, sincronización, escritura propia): repintado en silencio ---------- */
cambios.addEventListener("cambio", e => {
  /* M1: tras restaurar o borrar/cambiar fotos, las URLs resueltas pueden ser de una imagen vieja */
  const d = e.detail || {};
  if (d.almacen === "todo" || d.accion === "restaurar") invalidarUrls();
  else if (d.almacen === "fotos" && d.id && d.accion !== "crear") invalidarUrls(d.id);
  pedirRender("silencioso");
});

/* ---------- Arranque ---------- */
(async function arrancar() {
  try { aplicarTema(await ajustes.obtener("tema")); } catch (_) { /* sin tema guardado: manda el del sistema */ }
  registrarSW();
  try { await iniciarRutas(); }         // primera pintura (entrada), detrás de la pantalla de entrada
  finally { await cerrarIntro(); }      // la portada hace su fade-up al irse la entrada
  mostrarBienvenidaSiToca();
  iniciarSync();
  novedadesTrasActualizar({ hayDatos: () => ctx.db.vehicles.length > 0, hojaAbierta: () => sheetAbierta() || panelAbierto() }).catch(() => {});
  try {
    const n = await modNotif();
    await (n?.comprobarYNotificar ?? n?.default?.comprobarYNotificar)?.("apertura");
  } catch (e) { console.warn("[taller] notificaciones", e); }
})();

/* Por si algo repinta tras un cambio de datos en una instalación vacía (p. ej. al terminar de bajar datos del servidor) */
alRenderizar(() => { if (ctx.db.vehicles.length && sheetAbierta() && $("#bv-file")) closeSheet(); });

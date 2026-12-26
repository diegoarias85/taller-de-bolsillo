/* Vista: Más (#/mas). Ajustes, notificaciones, servidor de casa, instalación y copia de seguridad. */
import { ctx } from "./estado.js";
import { ic } from "./iconos.js";
import { plural, fmtD } from "./puente.js";
import { describir, etiquetaSync } from "./servidor-ui.js";
import { PUBLICA } from "../config.js";

/* Lo que Más necesita saber de fuera (lo rellena render.js antes de pintar) */
export const extra = { notif: null, sync: null, instalable: false, version: null };

function filaNotificaciones() {
  const n = extra.notif;
  let ctl, sub;
  if (!n || !n.soportado) {
    ctl = `<span class="tag t-none">No disponible</span>`;
    sub = "Este navegador no permite avisos";
  } else if (n.permiso === "denied") {
    ctl = `<span class="tag t-warn">Bloqueadas</span>`;
    sub = "Bloqueadas en el móvil. En Android: Ajustes › Aplicaciones › Taller de Bolsillo › Notificaciones, y permítelas. Luego vuelve aquí";
  } else {
    const on = !!n.activas && n.permiso === "granted";
    ctl = `<label class="sw"><input type="checkbox" role="switch" id="sw-notif" data-notif aria-label="Notificaciones" aria-describedby="not-sub" ${on ? "checked" : ""}><span></span></label>`;
    /* Los dos casos raros dicen qué falla: el permiso del móvil o el ajuste guardado en la app */
    sub = on ? `Activadas. Te aviso al abrir la app${n.periodicSync ? " y en segundo plano cuando el móvil lo permite" : ""}`
      : n.activas ? "El móvil ha retirado el permiso. Actívalas otra vez y acepta el aviso; si no sale, mira Ajustes › Aplicaciones › Taller de Bolsillo › Notificaciones"
      : n.permiso === "granted" ? "El móvil da permiso, pero están apagadas en la app"
      : "Avisos de km, ITV, seguro y mantenimientos";
  }
  return `<div class="li"><span class="ico">${ic("bell")}</span><div style="min-width:0"><b class="b5">Notificaciones</b><div class="sub" id="not-sub">${sub}</div></div>${ctl}</div>`;
}

/* Un aviso inventado al momento, para ver cómo llegan al móvil. Con ellas bloqueadas ya sale la ayuda en la fila de arriba. */
function filaAvisoPrueba() {
  const n = extra.notif;
  if (!n?.soportado || n.permiso === "denied") return "";
  return `<button class="li carousel" data-act="aviso-prueba"><span class="ico">${ic("bell")}</span><span class="fila-txt"><b>Enviar aviso de prueba</b><span class="sub">Para ver cómo te llegan</span></span><span class="muted">›</span></button>`;
}

export function filaServidor(s = extra.sync) {
  if (PUBLICA) return "";                  // versión pública: sin servidor de casa
  const d = describir(s);
  return `<button class="li carousel" data-act="servidor" id="srv-row"><span class="ico">${ic("server")}</span>
   <span class="fila-txt"><b>Servidor de casa</b><span class="sub" id="srv-sub">${d.sub}</span></span>
   <span id="srv-tag">${etiquetaSync(d)}</span></button>`;
}

function filaInstalar() {
  if (!extra.instalable) return "";
  return `<button class="li carousel" data-act="instalar"><span class="ico">${ic("install")}</span>
   <span class="fila-txt"><b>Instalar en el móvil</b><span class="sub">Ábrela como una app, a pantalla completa y sin conexión</span></span><span class="muted">›</span></button>`;
}

export function vMas() {
  const db = ctx.db;
  const nf = db.records.reduce((a, r) => a + (r.fotos?.length || 0), 0);
  return `<header class="head"><div style="flex:1"><h1>Ajustes</h1><p class="sub">Gastos, talleres, avisos y copias de seguridad</p></div></header>
  <section class="card"><div class="list">
   <button class="li carousel" data-act="nuevo"><span class="ico">${ic("plus")}</span><span>Añadir vehículo</span><span class="muted">›</span></button>
   <button class="li carousel" data-go="gastos"><span class="ico">${ic("chart")}</span><span>Gastos</span><span class="muted">›</span></button>
   <button class="li carousel" data-go="talleres"><span class="ico">${ic("store")}</span><span>Mis talleres</span><span class="muted">›</span></button>
   <button class="li carousel" data-act="tema"><span class="ico">${ic("moon")}</span><span>Cambiar tema claro / oscuro</span><span class="muted">›</span></button>
   ${filaNotificaciones()}
   ${filaAvisoPrueba()}
   ${filaServidor()}
   ${filaInstalar()}
  </div></section>
  <section class="card"><h2>Copia de seguridad</h2><p class="sub" style="margin-bottom:6px">${plural(db.vehicles.length, "vehículo")}, ${plural(db.records.length, "registro")}${nf ? ` y ${plural(nf, "foto de facturas", "fotos de facturas")}` : ""}. ${db.ultimaCopia ? `Última copia: ${fmtD(db.ultimaCopia)}.` : "Aún no has hecho ninguna copia."}</p>
   <div class="list">
    <button class="li carousel" data-act="exportar"><span class="ico">${ic("save")}</span><span>Guardar copia en un archivo</span><span class="muted">›</span></button>
    <label class="li carousel" for="imp-file"><span class="ico">${ic("upload")}</span><span>Restaurar desde una copia</span><span class="muted">›</span></label>
   </div><input id="imp-file" type="file" accept=".json,application/json" class="so"></section>
  <section class="card"><div class="list">
   <button class="li carousel" data-act="tutorial"><span class="ico">${ic("car")}</span><span>Ver el tutorial</span><span class="muted">›</span></button>
   <button class="li carousel" data-act="novedades"><span class="ico">${ic("doc")}</span><span>Novedades de la app</span><span class="muted">›</span></button>
  </div></section>
  <p class="small muted version-app">Taller de Bolsillo · ${extra.version ? `<span class="num">${/^V\d+$/.test(extra.version) ? extra.version : "versión " + extra.version.slice(0, 7)}</span>` : "versión sin instalar"}</p>`;
}

/** Actualiza en sitio la fila de «Servidor de casa» (sin repintar la vista). */
export function parchearFilaServidor(s) {
  const sub = document.getElementById("srv-sub"), tag = document.getElementById("srv-tag");
  if (!sub || !tag) return;
  const d = describir(s);
  if (sub.textContent !== d.sub) sub.textContent = d.sub;
  const act = tag.firstElementChild;
  if (!act || act.textContent !== d.etiqueta || !act.classList.contains(d.clase)) {
    tag.innerHTML = etiquetaSync(d);
    tag.firstElementChild.classList.add("m-fade");
  }
}

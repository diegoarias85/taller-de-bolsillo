/* Hoja «Servidor de casa» (dirección creativa §8): estado, «Sincronizar ahora», entrada con correo y contraseña
   y «Cerrar sesión en este móvil». Solo componentes existentes.
   Reglas de movimiento (motion.md §6): los eventos de estado parchean nodos, nunca repintan la hoja ni la vista;
   «Sincronizando…» solo se ve en una sincronización pedida a mano, si dura más de 400 ms y al menos 700 ms. */
import { $, esc } from "./util.js";
import { sheet, sheetHead, toast, confirmar } from "./capas.js";
import { modSync } from "./opcionales.js";
import { describir, etiquetaSync, uiSync, cuandoTxt, hace } from "./servidor-ui.js";
import { parchearFilaServidor, extra } from "./vista-mas.js";

const S = m => (m && (m.estado ? m : m.default)) || null;
const espera = ms => new Promise(r => setTimeout(r, ms));
let claveAcc = "";

async function estadoActual() {
  const s = S(await modSync());
  extra.sync = s ? await s.estado() : null;
  return extra.sync;
}

/* ---------- Hoja ---------- */
export async function formServidor() {
  const s = await estadoActual();
  sheet(`${sheetHead("Servidor de casa")}
  <div id="srv-hoja" class="stack g14">
   <div class="row between" style="gap:10px;align-items:flex-start"><p class="sub m0" id="srv-h-sub"></p><span id="srv-h-tag"></span></div>
   <div class="kmbox"><div><span class="muted small">Último sincronizado</span><b class="num" id="srv-h-ult"></b><span class="muted small num" id="srv-h-ult2"></span></div>
    <div><span class="muted small">Pendientes</span><b class="num" id="srv-h-pen"></b><span class="muted small" id="srv-h-pen2"></span></div></div>
   <p class="small t-txt-bad" id="srv-h-err" role="alert" hidden></p>
   <ul class="small t-txt-bad lista-pts" id="srv-h-filas" hidden></ul>
   <div id="srv-acc" class="stack"></div>
  </div>`, { estatica: false });
  claveAcc = "";
  pintarHoja(s);
}

/** Actualiza en sitio la hoja abierta (si la hay). Solo reconstruye la zona de acciones si cambia la sesión. */
export function parchearHojaServidor(s) {
  if (!$("#srv-hoja")) return;
  pintarHoja(s);
}

function pintarHoja(s) {
  const d = describir(s), conf = !!s?.configurado, ses = !!s?.sesion;
  $("#srv-h-sub").textContent = d.sub;
  const tg = $("#srv-h-tag");
  if (tg.firstElementChild?.textContent !== d.etiqueta || !tg.firstElementChild?.classList.contains(d.clase)) {
    tg.innerHTML = etiquetaSync(d);
    tg.firstElementChild.classList.add("m-fade");
  }
  const pend = s?.pendientes || 0;
  $("#srv-h-ult").textContent = s?.ultima ? cuandoTxt(s.ultima) : "Nunca";
  $("#srv-h-ult2").textContent = s?.ultima ? hace(s.ultima) : "Aún sin sincronizar";
  $("#srv-h-pen").textContent = pend;
  $("#srv-h-pen2").textContent = pend ? "Se enviarán al conectar" : "Todo enviado";
  const er = $("#srv-h-err");
  if (d.error) { er.hidden = false; if (er.textContent !== d.error) er.textContent = d.error; } else { er.hidden = true; er.textContent = ""; }
  pintarFilasError(s);
  const clave = `${conf}|${ses}|${s?.fase === "sesion_caducada"}`;
  if (clave !== claveAcc) { claveAcc = clave; pintarAcciones(s); }
}

/** Botones «Cambiar dirección» y «Olvidar servidor» (A3): olvidan dirección, sesión y cursores; los datos del móvil se conservan */
function botonesOlvidar() {
  return `<div class="stack g8 mt-6">
    <button class="btn soft" type="button" id="srv-cambiar">Cambiar dirección</button>
    <button class="btn danger" type="button" id="srv-olvidar">Olvidar servidor</button></div>`;
}
function enlazarOlvidar() {
  const hacer = async (irAForm, txt) => {
    try {
      await S(await modSync()).olvidarServidor();
      toast(irAForm ? "Servidor olvidado. Escribe la nueva dirección" : "Servidor olvidado en este móvil");
    } catch (_) { toast("No se ha podido olvidar el servidor"); return; }
    const n = await estadoActual(); claveAcc = ""; pintarHoja(n); parchearFilaServidor(n);
    if (irAForm) $("#srv-url")?.focus({ preventScroll: true });
  };
  const c = $("#srv-cambiar"), o = $("#srv-olvidar");
  if (c) confirmar(c, "Pulsa otra vez para cambiarla (se cierra la sesión)", () => hacer(true));
  if (o) confirmar(o, "Pulsa otra vez para olvidarlo (tus datos siguen aquí)", () => hacer(false));
}

function pintarAcciones(s) {
  /* Sesión caducada: se enseña directamente «Entrar» con el correo ya puesto (antes había que cerrar sesión primero) */
  const acc = $("#srv-acc"), conf = !!s?.configurado, caducada = s?.fase === "sesion_caducada", ses = !!s?.sesion && !caducada;
  const correo = caducada ? s?.sesion?.usuario || "" : "";
  const url = conf ? s.url : "";
  const dir = `<div><p class="small muted mb-2">Servidor</p><p class="sub m0 vin">${esc(url)}</p></div>`;
  if (conf && ses) {
    acc.innerHTML = `<button class="btn green" type="button" id="srv-sync">Sincronizar ahora</button>${dir}
     <p class="small muted">Sesión de ${esc(s.sesion.usuario || "")}</p>
     <button class="btn soft" type="button" id="srv-salir">Cerrar sesión en este móvil</button>${botonesOlvidar()}`;
    $("#srv-sync").onclick = () => sincronizarManual();
    $("#srv-salir").onclick = async () => {
      try { await S(await modSync()).cerrarSesion(); toast("Sesión cerrada en este móvil"); }
      catch (_) { toast("No se ha podido cerrar la sesión"); }
      const n = await estadoActual(); claveAcc = ""; pintarHoja(n); parchearFilaServidor(n);
    };
    enlazarOlvidar();
    return;
  }
  const origen = /^https?:/.test(location.origin) ? location.origin : "";
  acc.innerHTML = `<form id="f-srv" data-libre>
    ${conf ? dir : `<label>Dirección del servidor<input id="srv-url" type="url" inputmode="url" required value="${esc(origen)}" placeholder="https://mi-servidor" autocomplete="off"></label>`}
    <label>Correo<input id="srv-mail" type="email" required autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="254" value="${esc(correo)}"></label>
    <label>Contraseña<input id="srv-pass" type="password" required autocomplete="current-password"></label>
    <button class="btn green" type="submit">Entrar</button></form>${conf ? botonesOlvidar() : ""}`;
  $("#f-srv").onsubmit = async e => { e.preventDefault(); await entrar(conf); };
  if (conf) enlazarOlvidar();
}

/** Filas que el servidor ha rechazado (con su motivo): sin esto la fila queda en error sin explicación (M5) */
async function filasConError() {
  try {
    const { todos } = await import("../datos/db.js");
    const out = [];
    for (const [alm, etiq, nombre] of [["vehiculos", "Vehículo", v => v.nombre || `${v.marca || ""} ${v.modelo || ""}`], ["mantenimientos", "Trabajo", r => `${r.desc || (r.tareas || []).join(", ") || "Trabajo"} · ${r.fecha || ""}`], ["talleres", "Taller", t => t.nombre], ["lecturas_km", "Lectura de km", l => l.fecha || ""]]) {
      for (const f of await todos(alm)) if (f._sync === "error" && !f.borrado) out.push(`${etiq} «${String(nombre(f)).trim()}»: ${f._error || "no se pudo enviar"}`);
    }
    return out;
  } catch (_) { return []; }
}
let pintandoErr = 0;
async function pintarFilasError(s) {
  const el = $("#srv-h-filas");
  if (!el) return;
  const mi = ++pintandoErr;
  const lista = (s?.errores || 0) > 0 ? await filasConError() : [];
  if (mi !== pintandoErr || !$("#srv-h-filas")) return;
  const html = lista.slice(0, 6).map(x => `<li>${esc(x)}</li>`).join("");
  if (el.innerHTML !== html) el.innerHTML = html;
  el.hidden = !html;
}

async function entrar(yaConfigurado) {
  const sy = S(await modSync());
  if (!sy) { toast("La sincronización no está disponible en esta versión"); return; }
  const btn = $("#f-srv .btn");
  btn.disabled = true; btn.setAttribute("aria-busy", "true");
  mostrarSincronizando(true);
  const er = $("#srv-h-err");
  try {
    if (!yaConfigurado) {
      const c = await sy.configurar({ url: $("#srv-url").value.trim().replace(/\/+$/, "") });
      if (c && c.ok === false) { er.hidden = false; er.textContent = c.mensaje || "No encuentro el servidor de casa"; toast("No encuentro el servidor de casa"); return; }
    }
    const r = await sy.iniciarSesion({ correo: $("#srv-mail").value.trim(), contrasena: $("#srv-pass").value });
    if (r && r.ok === false) { er.hidden = false; er.textContent = r.mensaje || "No se ha podido entrar. Revisa el correo y la contraseña."; return; }
    toast("Sesión iniciada");
  } catch (e) {
    er.hidden = false; er.textContent = e?.message || "No se ha podido entrar. Revisa el correo y la contraseña.";
  } finally {
    mostrarSincronizando(false);
    if (btn.isConnected) { btn.disabled = false; btn.removeAttribute("aria-busy"); }
    const n = await estadoActual(); parchearHojaServidor(n); parchearFilaServidor(n);
  }
}

/* ---------- Sincronizar ahora (manual) ---------- */
function mostrarSincronizando(on) {
  uiSync.mostrando = on;
  const s = extra.sync;
  parchearFilaServidor(s);
  if ($("#srv-hoja")) pintarHoja(s);
}

let enCurso = null;
export function sincronizarManual() {
  return enCurso ||= (async () => {
    const sy = S(await modSync());
    if (!sy) { toast("La sincronización no está disponible en esta versión"); return null; }
    const btn = $("#srv-sync");
    if (btn) { btn.disabled = true; btn.setAttribute("aria-busy", "true"); }
    let mostrado = 0, res = null;
    const t = setTimeout(() => { mostrado = Date.now(); mostrarSincronizando(true); }, 400);
    try { res = await sy.sincronizar({ manual: true }); }
    catch (e) { console.error("[taller] sincronizar", e); res = { ok: false }; }
    clearTimeout(t);
    if (mostrado) await espera(Math.max(0, 700 - (Date.now() - mostrado)));
    mostrarSincronizando(false);
    const s = await estadoActual();
    if ($("#srv-sync")) { $("#srv-sync").disabled = false; $("#srv-sync").removeAttribute("aria-busy"); }
    parchearHojaServidor(s); parchearFilaServidor(s);
    toast(textoResultado(res, s));
    return res;
  })().finally(() => { enCurso = null; });
}

function textoResultado(res, s) {
  if (res?.ok) return s?.mensaje || "Sincronizado";
  if (s?.fase === "sesion_caducada") return "Hay que volver a entrar";
  if (s?.fase === "sin_servidor" || s?.fase === "fuera") return "No encuentro el servidor de casa";
  return s?.mensaje || "No se ha podido sincronizar";
}

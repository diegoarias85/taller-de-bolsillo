// Notificaciones locales (sin servidor): se calculan con el dominio al abrir la app y, si el navegador lo
// permite, en segundo plano con Periodic Background Sync (etiqueta "revisar-avisos", mínimo 12 h; best effort).
// Funciona en la página y en el service worker (no usa DOM).
//
// Qué avisa: km del mes (kmPendientes), ITV y seguro (por fecha) y mantenimientos pronto/vencidos.
// Sin repetir: un aviso por cambio de estado (pronto -> vencido cuenta como cambio) y, si sigue vencido,
// un recordatorio semanal. El registro de lo ya avisado vive en ajustes "avisosEnviados".
import { cargarTodo } from "../datos/instantanea.js";
import * as ajustes from "../datos/ajustes.js";
import { avisos, kmPendientes } from "../dominio/calculos.js";
import { hoyISO, dias } from "../dominio/formato.js";

export const ETIQUETA_PERIODIC = "revisar-avisos";
const SEMANA = 7 * 24 * 3600 * 1000;
const RANGO = { warn: 1, bad: 2 };

/* ---------- Cálculo (puro) ---------- */
/**
 * Lista de avisos vigentes a partir de la instantánea `db` y la fecha `hoy`.
 * Cada uno: {clave, estado, titulo, cuerpo, tag, url}. Estado: "warn" | "bad" (o "AAAA-MM" para el de km).
 */
export function calcularAvisos(db, hoy) {
  const out = [];
  const km = kmPendientes(db, hoy);
  if (km.length) {
    out.push({
      clave: "km-mes",
      estado: String(hoyISO(hoy)).slice(0, 7),
      titulo: "¿Cuántos km llevan?",
      cuerpo: `Apunta los kilómetros de ${km.map((v) => v.nombre).join(", ")} para afinar los avisos`,
      tag: "km-mes",
      url: "#/inicio",
    });
  }
  // Cita de la ITV: la víspera («warn») y el mismo día («bad», cuenta como cambio y vuelve a avisar)
  for (const v of db.vehicles) {
    const c = v.itvInfo?.cita;
    if (!c?.fecha) continue;
    const n = dias(c.fecha, hoy);
    if (n !== 0 && n !== 1) continue;
    const clave = `${v.id}|cita-itv|${c.fecha}`;
    out.push({
      clave,
      estado: n === 0 ? "bad" : "warn",
      titulo: `Cita de la ITV · ${v.nombre}`,
      cuerpo: `${n === 0 ? "Hoy" : "Mañana"}${c.hora ? " a las " + c.hora : ""}${c.estacion ? " en " + c.estacion : ""}`,
      tag: clave,
      url: `#/vehiculo/${v.id}`,
    });
  }
  for (const a of avisos(db, hoy)) {
    const clave = `${a.v.id}|${a.txt}`;
    out.push({
      clave,
      estado: a.s,
      titulo: `${a.txt} · ${a.v.nombre}`,
      cuerpo: `${a.s === "bad" ? "Vencido" : "Pronto"}: ${a.det}`,
      tag: clave,
      url: `#/vehiculo/${a.v.id}`,
    });
  }
  return out;
}

/** ¿Hay que avisar de este aviso dado lo que ya se avisó? */
export function debeAvisar(item, previo, ahoraMs) {
  if (!previo) return true;
  if (previo.estado !== item.estado) {
    if (item.clave === "km-mes") return true; // mes nuevo
    return (RANGO[item.estado] || 0) > (RANGO[previo.estado] || 0); // solo si empeora
  }
  return item.estado === "bad" && ahoraMs - (previo.cuando || 0) >= SEMANA; // recordatorio semanal
}

/* ---------- Estado y permisos ---------- */
const hayNotificaciones = () => typeof Notification !== "undefined";

async function registroSW(espera = 500) {
  if (typeof self !== "undefined" && self.registration && typeof self.registration.showNotification === "function") return self.registration;
  if (typeof navigator !== "undefined" && navigator.serviceWorker) {
    // `.ready` no se resuelve nunca si no hay service worker (http, escritorio): se limita la espera
    const reg = await navigator.serviceWorker.getRegistration().catch(() => null);
    if (!reg) return null;
    return Promise.race([navigator.serviceWorker.ready, new Promise((ok) => setTimeout(() => ok(reg.active || reg.waiting || reg.installing ? reg : null), espera))]);
  }
  return null;
}

/** @returns {{soportado:boolean, permiso:"default"|"granted"|"denied"|"no-soportado", periodicSync:boolean, periodicSyncSoportado:boolean, activas:boolean}} */
export async function estado() {
  const soportado = hayNotificaciones();
  let periodicSync = false, periodicSyncSoportado = false;
  try {
    const reg = await registroSW();
    if (reg && "periodicSync" in reg) {
      periodicSyncSoportado = true;
      periodicSync = (await reg.periodicSync.getTags()).includes(ETIQUETA_PERIODIC);
    }
  } catch (_) {
    /* sin service worker (p. ej. escritorio sin https) */
  }
  const cfg = (await ajustes.obtener("notificaciones", {})) || {};
  return { soportado, permiso: soportado ? Notification.permission : "no-soportado", periodicSync, periodicSyncSoportado, activas: cfg.activas === true };
}

async function registrarPeriodicSync() {
  try {
    const reg = await registroSW();
    if (!reg || !("periodicSync" in reg)) return false;
    try {
      const p = await navigator.permissions.query({ name: "periodic-background-sync" });
      if (p.state !== "granted") return false;
    } catch (_) {
      /* el navegador no deja consultar el permiso: se intenta igualmente */
    }
    await reg.periodicSync.register(ETIQUETA_PERIODIC, { minInterval: 12 * 3600 * 1000 });
    return true;
  } catch (_) {
    return false;
  }
}

/**
 * Pide el permiso y activa los avisos. LLAMAR SOLO TRAS UN GESTO del usuario (pulsar el interruptor).
 * @returns {{ok:boolean, motivo?:"no-soportado"|"denegado", ...estado}}
 */
export async function activar() {
  if (!hayNotificaciones()) return { ok: false, motivo: "no-soportado", ...(await estado()) };
  let permiso = Notification.permission;
  if (permiso === "default") permiso = await Notification.requestPermission();
  if (permiso !== "granted") {
    await ajustes.guardar("notificaciones", { activas: false });
    return { ok: false, motivo: "denegado", ...(await estado()) };
  }
  await ajustes.guardar("notificaciones", { activas: true });
  await registrarPeriodicSync();
  comprobarYNotificar("apertura").catch(() => {});
  return { ok: true, ...(await estado()) };
}

export async function desactivar() {
  await ajustes.guardar("notificaciones", { activas: false });
  try {
    const reg = await registroSW();
    if (reg && "periodicSync" in reg) await reg.periodicSync.unregister(ETIQUETA_PERIODIC);
  } catch (_) {
    /* nada que quitar */
  }
  return { ok: true, ...(await estado()) };
}

/* ---------- Mostrar ---------- */
/**
 * Muestra una notificación. `aviso` = {titulo, cuerpo?, tag?, url?} (url = hash de la app: "#/vehiculo/veh-…" o "#/avisos").
 * También la usará el manejador `push` del service worker cuando exista Web Push.
 */
export async function mostrarAviso(aviso) {
  const reg = await registroSW(3000);
  if (!reg) return false;
  await reg.showNotification(aviso.titulo, {
    body: aviso.cuerpo || "",
    tag: aviso.tag || undefined,
    icon: "./img/icono-192.png",
    badge: "./img/icono-192.png",
    lang: "es",
    data: { url: aviso.url || "#/avisos" },
  });
  return true;
}

/**
 * Revisa los avisos y muestra los que toquen. Seguro de llamar siempre (al abrir la app, desde periodicsync, desde push):
 * si los avisos están desactivados, no hay permiso o el navegador no soporta la API, no hace nada.
 * @param {"apertura"|"periodicsync"|"push"} origen
 * @returns {{enviados:number, vigentes:number, motivo?:string}}
 */
let enMarcha = null; // evita avisos duplicados si se llama dos veces a la vez (apertura + activar)
export function comprobarYNotificar(origen = "apertura") {
  if (!enMarcha) enMarcha = comprobar(origen).finally(() => (enMarcha = null));
  return enMarcha;
}

async function comprobar(origen) {
  const e = await estado();
  if (!e.soportado) return { enviados: 0, vigentes: 0, motivo: "no-soportado" };
  if (!e.activas) return { enviados: 0, vigentes: 0, motivo: "desactivadas" };
  if (e.permiso !== "granted") return { enviados: 0, vigentes: 0, motivo: "sin-permiso" };
  if (e.periodicSyncSoportado && !e.periodicSync) registrarPeriodicSync().catch(() => {}); // se perdió el registro: se repone

  const db = await cargarTodo();
  const items = calcularAvisos(db, new Date());
  const previo = (await ajustes.obtener("avisosEnviados", {})) || {};
  const ahora = Date.now();
  const nuevo = {};
  const aMostrar = [];
  for (const it of items) {
    const p = previo[it.clave];
    if (debeAvisar(it, p, ahora)) {
      aMostrar.push(it);
      nuevo[it.clave] = { estado: it.estado, cuando: ahora };
    } else nuevo[it.clave] = { estado: it.estado, cuando: p?.cuando || ahora };
  }
  // Lo que ya no está vigente se olvida (si vuelve a vencer, se avisará de nuevo)

  let enviados = 0;
  if (aMostrar.length > 3) {
    const ok = await mostrarAviso({
      titulo: `Tienes ${aMostrar.length} avisos del garaje`,
      cuerpo: aMostrar.slice(0, 3).map((a) => a.titulo).join(" · ") + "…",
      tag: "resumen",
      url: "#/avisos",
    });
    enviados = ok ? aMostrar.length : 0;
  } else {
    for (const it of aMostrar) if (await mostrarAviso(it)) enviados++;
  }
  // Solo se recuerda lo que realmente se mostró (si falló, se reintentará la próxima vez)
  if (enviados !== aMostrar.length) for (const it of aMostrar) if (previo[it.clave]) nuevo[it.clave] = previo[it.clave]; else delete nuevo[it.clave];
  await ajustes.guardar("avisosEnviados", nuevo);
  return { enviados, vigentes: items.length, origen };
}

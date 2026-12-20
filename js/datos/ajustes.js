// Ajustes clave/valor SOLO de este móvil (no se sincronizan): ultimaCopia, tema, notificaciones:{activas},
// instalada, dispositivo, sync:{url, token, usuario, desfase, cursores:{col:updated}, ultima}, persistencia,
// avisosEnviados (registro de notificaciones ya mostradas).
// También genera el «sello» de sincronización (actualizado_en + dispositivo) de cada escritura.
import { leer, escribir } from "./db.js";

export async function obtener(clave, porDefecto = null) {
  const f = await leer("ajustes", clave);
  return f ? f.valor : porDefecto;
}

export async function guardar(clave, valor) {
  await escribir("ajustes", { clave, valor });
  if (clave === "sync") desfase = Number(valor?.desfase) || 0;
  if (clave === "dispositivo") dispositivoId = valor;
}

/* ---------- Sello de sincronización ---------- */
let dispositivoId = null;
let desfase = 0; // ms que hay que sumar al reloj de este móvil para igualar el del servidor
let cargado = null;

function asegurar() {
  cargado ||= (async () => {
    dispositivoId = await obtener("dispositivo");
    if (!dispositivoId) {
      dispositivoId = "movil-" + Math.random().toString(36).slice(2, 8);
      await guardar("dispositivo", dispositivoId);
    }
    desfase = Number((await obtener("sync"))?.desfase) || 0;
  })().catch((e) => {
    cargado = null;
    throw e;
  });
  return cargado;
}

/** Identificador estable de este móvil (p. ej. "movil-k3j9x2") */
export async function dispositivo() {
  await asegurar();
  return dispositivoId;
}

/** Hora actual (ISO UTC) corregida con el desfase respecto al servidor */
export async function ahora() {
  await asegurar();
  return new Date(Date.now() + desfase).toISOString();
}

/** {actualizado_en, dispositivo} para estampar una escritura. Pídelo ANTES de abrir la transacción. */
export async function sello() {
  await asegurar();
  return { actualizado_en: new Date(Date.now() + desfase).toISOString(), dispositivo: dispositivoId };
}

/**
 * Marca una fila como pendiente de enviar. `previo` = fila anterior (o undefined si es nueva).
 * _nuevo = true mientras el servidor no la conozca (primer envío: POST en vez de PATCH).
 */
export function sellar(fila, s, previo) {
  fila.actualizado_en = s.actualizado_en;
  fila.dispositivo = s.dispositivo;
  fila.borrado = !!fila.borrado;
  fila._sync = "pendiente";
  fila._nuevo = previo ? !!previo._nuevo : true;
  delete fila._error;
  return fila;
}

/** Guarda el desfase de reloj calculado por la sincronización */
export async function fijarDesfase(ms) {
  const cfg = (await obtener("sync", {})) || {};
  await guardar("sync", { ...cfg, desfase: ms });
}

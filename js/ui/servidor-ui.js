/* «Servidor de casa»: traduce sync.estado() a los textos y etiquetas de la dirección creativa §8.
   Estar fuera de casa NO es un error: es «Pendiente» en naranja. */
import { ctx } from "./estado.js";

/** «hace unos segundos», «hace 5 min», «hace 3 h», «hace 2 días» */
export function hace(cuando) {
  if (!cuando) return "";
  const t = new Date(cuando).getTime();
  if (!t) return "";
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 45) return "hace unos segundos";
  if (s < 3600) return `hace ${Math.max(1, Math.round(s / 60))} min`;
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
  const dd = Math.round(s / 86400);
  return `hace ${dd} ${dd === 1 ? "día" : "días"}`;
}

/** «Hoy, 18:42» / «Ayer, 18:42» / fecha corta */
export function cuandoTxt(cuando) {
  if (!cuando) return "Nunca";
  const x = new Date(cuando);
  if (isNaN(x)) return "Nunca";
  const hh = x.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
  const h0 = new Date(ctx.hoy); h0.setHours(0, 0, 0, 0);
  const x0 = new Date(x); x0.setHours(0, 0, 0, 0);
  const dif = Math.round((h0 - x0) / 864e5);
  if (dif === 0) return `Hoy, ${hh}`;
  if (dif === 1) return `Ayer, ${hh}`;
  return x.toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });
}

/** sync.estado() con tope de espera (null si no hay módulo o tarda) */
export async function estadoServidor(tope = 300) {
  try {
    const { modSync } = await import("./opcionales.js");
    const p = (async () => { const m = await modSync(); return m ? await (m.estado ?? m.default?.estado)?.() : null; })();
    return await Promise.race([p, new Promise(r => setTimeout(() => r(null), tope))]);
  } catch (_) { return null; }
}

const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;

/** «Sincronizando…» solo se enseña si la persona lo ha pedido (y con las esperas anti-parpadeo de hoja-servidor.js) */
export const uiSync = { mostrando: false };

/** Describe el estado para la fila y la hoja. s = sync.estado() (o null si el módulo no responde) */
export function describir(s) {
  const d = describirBase(s);
  return uiSync.mostrando ? { ...d, clase: "t-info", etiqueta: "Sincronizando…" } : d;
}

function describirBase(s) {
  if (!s || !s.configurado) return { clase: "t-none", etiqueta: "Sin configurar", sub: "Solo en este móvil", fase: "sin_configurar", error: "" };
  if (!s.sesion) return { clase: "t-warn", etiqueta: "Sin sesión", sub: "Entra para sincronizar este móvil", fase: s.fase, error: "" };
  const pend = s.pendientes || 0, errs = s.errores || 0;
  const ult = s.ultima ? hace(s.ultima) : "";
  const pendTxt = `${plural(pend, "cambio pendiente", "cambios pendientes")}${ult ? ` · último ${ult}` : ""}`;
  switch (s.fase) {
    case "sincronizando": // la UI decide si lo enseña (solo si lo pidió la persona)
    case "ok":
    case "inactivo":
    default:
      if (pend > 0) return { clase: "t-warn", etiqueta: "Pendiente", sub: pendTxt, fase: s.fase, error: "" };
      return { clase: "t-ok", etiqueta: "Al día", sub: s.ultima ? `Sincronizado ${ult}` : "Aún sin sincronizar", fase: s.fase, error: "" };
    case "fuera":
      if (pend > 0) return { clase: "t-warn", etiqueta: "Pendiente", sub: pendTxt, fase: s.fase, error: "" };
      return { clase: "t-ok", etiqueta: "Al día", sub: `Fuera de casa${ult ? ` · último ${ult}` : ""}`, fase: s.fase, error: "" };
    case "sin_servidor":
      /* QA C3: no encontrar el servidor (p. ej. fuera de casa) no es un error (dirección creativa §8): naranja, no rojo */
      return { clase: "t-warn", etiqueta: pend > 0 ? "Pendiente" : "Sin conexión", sub: `No encuentro el servidor de casa${pend > 0 ? ` · ${plural(pend, "cambio pendiente", "cambios pendientes")}` : ""}`, fase: s.fase, error: "" };
    case "error":
      return { clase: "t-bad", etiqueta: "Error", sub: `${plural(errs || 1, "cambio no se pudo enviar", "cambios no se pudieron enviar")}`, fase: s.fase, error: s.mensaje || "Algunos cambios no se han podido enviar." };
    case "sesion_caducada":
      return { clase: "t-bad", etiqueta: "Error", sub: "Hay que volver a entrar", fase: s.fase, error: s.mensaje || "La sesión ha caducado. Vuelve a entrar." };
    case "actualizar_app":
      return { clase: "t-bad", etiqueta: "Error", sub: "Hay que actualizar la app", fase: s.fase, error: s.mensaje || "El servidor es más nuevo que esta app. Actualiza la app para seguir sincronizando." };
  }
}

export const etiquetaSync = d => `<span class="tag ${d.clase}">${d.etiqueta}</span>`;

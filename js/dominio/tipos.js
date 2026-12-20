// Tipos de trabajo y constantes del dominio. Portado tal cual del prototipo (taller-de-bolsillo.html).
// Sin dependencias de DOM: lo usa también el service worker.

/* km / m = intervalo recomendado (lo que llegue antes). gasto:false = no cuenta como gasto de mantenimiento */
export const TIPOS = {
  "Aceite y filtro": { km: 15000, m: 12, ic: "aceite" },
  "Filtro de aire": { km: 30000, m: 24, ic: "wind" },
  "Filtro de habitáculo": { km: 15000, m: 12, ic: "ventilador" },
  "Filtro de combustible": { km: 30000, m: 24, ic: "surtidor" },
  "Frenos": { km: 40000, m: 0, ic: "brake" },
  "Líquido de frenos": { km: 0, m: 24, ic: "drop" },
  "Neumáticos": { km: 45000, m: 60, ic: "tire" },
  "Equilibrado": { ic: "equilibrado" },
  "Correa de distribución": { km: 120000, m: 96, ic: "correa" },
  "Embrague": { ic: "embrague" },
  "Batería": { km: 0, m: 60, ic: "battery" },
  "Revisión oficial": { km: 30000, m: 24, ic: "revision" },
  "Reparación": { ic: "wrench" },
  "ITV": { ic: "check" },
  "Impuestos y trámites": { ic: "doc" },
  "Compra": { ic: "key", gasto: false },
  "Otro": { ic: "wrench" },
};

/** Tipos con intervalo configurable (los que tienen km o meses) */
export const INTERVALABLES = Object.keys(TIPOS).filter((t) => TIPOS[t].km || TIPOS[t].m);

/** Etiquetas de estado */
export const SL = { ok: "Al día", warn: "Pronto", bad: "Vencido", none: "Sin datos" };

/** Colores de la silueta */
export const COLORS = ["#e9ecef", "#c9ced6", "#7d848e", "#2b2f36", "#9b1c24", "#3a6b8f", "#2f6b4f", "#d9a441"];

/** Papeles del coche: [clave, etiqueta] */
export const DOCS = [
  ["permiso", "Permiso de circulación"],
  ["ficha", "Ficha técnica"],
  ["seguro", "Tarjeta del seguro"],
  ["otros", "Otros papeles"],
];

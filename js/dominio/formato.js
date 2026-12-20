// Formateadores y utilidades de fecha. Portados del prototipo sin cambiar la lógica.
// «hoy» es siempre un parámetro: un Date (se normaliza a las 12:00 locales, como TODAY del
// prototipo) o una cadena "AAAA-MM-DD". Sin DOM.

const pad = (n) => String(n).padStart(2, "0");

/** Fecha de calendario local "AAAA-MM-DD" de un Date */
export const isoDia = (x) => `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;

/** "AAAA-MM-DD" -> Date a las 12:00 locales */
export const d = (s) => new Date(s + "T12:00:00");

/** Normaliza «hoy»: Date o "AAAA-MM-DD" -> Date a las 12:00 (copia). Sin argumento, ahora. */
export function hoyMediodia(hoy) {
  if (typeof hoy === "string") return d(hoy.slice(0, 10));
  const x = hoy instanceof Date ? new Date(hoy) : new Date();
  x.setHours(12, 0, 0, 0);
  return x;
}

/** "AAAA-MM-DD" de hoy (Date o cadena) */
export const hoyISO = (hoy) => isoDia(hoyMediodia(hoy));

/** Días desde hoy hasta la fecha s (negativo = pasado) */
export const dias = (s, hoy) => Math.round((d(s) - hoyMediodia(hoy)) / 864e5);

/** Suma m meses a la fecha s ("AAAA-MM-DD") y devuelve un Date */
export const addM = (s, m) => {
  const x = d(s);
  x.setMonth(x.getMonth() + m);
  return x;
};

export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

/* Separador de miles SIEMPRE (también con 4 cifras: «9.577 km», «2.128 €»), para que
   «9577» no conviva con «24.577» en la misma pantalla. El es-ES por defecto no agrupa 4 cifras. */
const NUM = new Intl.NumberFormat("es-ES", { useGrouping: "always", maximumFractionDigits: 0 });
export const num = (n) => NUM.format(Math.round(n));

export const fmtKm = (n) => num(n) + " km";

export const eur = (n, dec) =>
  n.toLocaleString("es-ES", {
    useGrouping: "always",
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: dec ?? (n % 1 ? 2 : 0),
    minimumFractionDigits: 0,
  });

/** "AAAA-MM-DD" -> "2 dic 2026" */
export const fmtD = (s) => d(s).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });

/** Date -> "2 dic 2026" */
export const fmtDate = (x) => x.toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });

/** «1 trabajo», «3 trabajos». `varios` por defecto añade «s». */
export const plural = (n, uno, varios = uno + "s") => `${typeof n === "number" ? num(n) : n} ${n === 1 ? uno : varios}`;

export function tiempo(n) {
  n = Math.abs(n);
  const m = Math.round(n / 30.4);
  return n < 60 ? plural(n, "día") : n < 730 ? plural(m, "mes", "meses") : `${(n / 365).toFixed(1).replace(".", ",")} años`;
}

export function restoTxt(p) {
  /* Si algo ya ha vencido (por km o por tiempo) solo se dice eso, para no mezclar "quedan" con "venció" */
  const kmV = p.kmRest !== null && p.kmRest < 0;
  const tV = p.dRest !== null && p.dRest < 0;
  if (kmV || tV) return [kmV && `pasado ${fmtKm(-p.kmRest)}`, tV && `venció hace ${tiempo(p.dRest)}`].filter(Boolean).join(" · ");
  const a = [];
  if (p.kmRest !== null) a.push(`quedan ${fmtKm(p.kmRest)}`);
  if (p.dRest !== null) a.push(`toca en ${tiempo(p.dRest)}`);
  return a.join(" · ");
}

export const etaTxt = (n) => (n < 0 ? `vencido hace ${tiempo(n)}` : n === 0 ? "hoy" : `en ${tiempo(n)}`);

export const cadaTxt = (iv) =>
  [iv.km && fmtKm(iv.km), iv.m && `${iv.m} ${iv.m === 1 ? "mes" : "meses"}`].filter(Boolean).join(" o ") || "sin intervalo";

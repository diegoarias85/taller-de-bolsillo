// Cálculos del dominio. Portados del prototipo SIN cambiar la lógica; la única diferencia es que
// ya no leen variables globales: reciben `db` ({vehicles, records, talleres}, forma de
// datos/instantanea.js) y `hoy` (Date o "AAAA-MM-DD") como parámetros. Funciones puras, sin DOM.
import { TIPOS } from "./tipos.js";
import { d, dias, addM, clamp, hoyMediodia, fmtD, fmtKm, restoTxt, tiempo, isoDia } from "./formato.js";

/* ---------- Gasto ---------- */
export const cuenta = (r) => r.coste && r.tareas.some((t) => TIPOS[t]?.gasto !== false);
export const coste = (r) => (cuenta(r) ? r.coste : 0);

/* ---------- Kilómetros ---------- */
/** Fecha de la última lectura de km: la guardada, o la del registro que coincide con los km actuales */
export function kmFecha(db, v) {
  if (v.kmFecha) return v.kmFecha;
  const r = db.records.filter((r) => r.vid === v.id && r.km === v.km).sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
  return r?.fecha || null;
}

/** Lecturas de km conocidas: registros del taller + actualizaciones a mano + la lectura actual */
export function lecturas(db, v) {
  const xs = [...db.records.filter((r) => r.vid === v.id && r.km != null).map((r) => ({ fecha: r.fecha, km: r.km })), ...(v.kmLog || [])];
  const f = kmFecha(db, v);
  if (f) xs.push({ fecha: f, km: v.km });
  const porDia = {};
  xs.forEach((x) => {
    if (!porDia[x.fecha] || x.km > porDia[x.fecha].km) porDia[x.fecha] = x;
  });
  return Object.values(porDia).sort((a, b) => a.fecha.localeCompare(b.fecha));
}

/** Ritmo de uso: km al día calculados con las lecturas de los últimos 3 años */
export function ritmo(db, v, hoy) {
  const T = hoyMediodia(hoy);
  const xs = lecturas(db, v);
  const last = xs.at(-1);
  const desde = new Date(T);
  desde.setFullYear(desde.getFullYear() - 3);
  const first = last && xs.find((x) => d(x.fecha) >= desde && x.fecha < last.fecha);
  if (first && last) {
    const dd = (d(last.fecha) - d(first.fecha)) / 864e5;
    if (dd > 30 && last.km > first.km) return { kd: Math.max(1, (last.km - first.km) / dd), n: xs.filter((x) => d(x.fecha) >= desde).length, real: true };
  }
  return { kd: 30, n: 0, real: false };
}
export const kmDia = (db, v, hoy) => ritmo(db, v, hoy).kd;

/** Km estimados hoy: última lectura + ritmo × días desde entonces */
export function kmHoy(db, v, hoy) {
  /* Solo se proyecta con un ritmo sacado de lecturas reales recientes; con el ritmo por defecto se inventarían miles de km */
  const T = hoyMediodia(hoy);
  const f = kmFecha(db, v);
  const r = ritmo(db, v, T);
  if (!f || !r.real) return v.km;
  const dd = Math.max(0, (T - d(f)) / 864e5);
  return Math.round(v.km + r.kd * dd);
}
export const kmEstimado = (db, v, hoy) => kmHoy(db, v, hoy) - v.km >= 50;
export const kmTxt = (db, v, hoy) => (kmEstimado(db, v, hoy) ? "≈ " : "") + fmtKm(kmHoy(db, v, hoy));
export const kmMes = (db, v, hoy) => Math.round((kmDia(db, v, hoy) * 30.4) / 10) * 10;

/* ---------- Intervalos y planes ----------
   v.intervalos[tipo] = {km, m} | {off: true}            → cambia el intervalo general de un tipo de TIPOS
   v.intervalos[nombre] = {extra: true, km, m, ic, desde?: {fecha, km}}
                                                         → componente propio de ese vehículo (bujías, alternador…);
                                                           `desde` = último cambio conocido si aún no está en el libro */
/** Componentes propios de un vehículo: [[nombre, datos]] */
export const extrasDe = (v) => Object.entries(v.intervalos || {}).filter(([t, o]) => o?.extra && !TIPOS[t]);
/** Todos los tipos que cuentan para un vehículo: los generales y sus componentes propios */
export const tiposDe = (v) => [...Object.keys(TIPOS), ...extrasDe(v).map(([t]) => t)];
/** Icono de un tipo, también de los componentes propios */
export const icTipo = (v, t) => TIPOS[t]?.ic || (v?.intervalos?.[t]?.extra && v.intervalos[t].ic) || "wrench";

/** Intervalos: los generales de TIPOS, salvo los que se hayan cambiado para ese vehículo */
export function intervalo(v, tipo) {
  const ov = v.intervalos?.[tipo];
  const def = TIPOS[tipo] || (ov?.extra ? ov : null);
  if (!def) return null;
  if (ov?.off) return null;
  return { km: ov?.km ?? def.km ?? 0, m: ov?.m ?? def.m ?? 0, propio: !!ov, extra: !TIPOS[tipo] };
}

export function plan(db, v, tipo, hoy) {
  const T = hoyMediodia(hoy);
  const p = intervalo(v, tipo);
  if (!p || !(p.km || p.m)) return null;
  let last = db.records.filter((r) => r.vid === v.id && r.tareas.includes(tipo)).sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
  const desde = p.extra ? v.intervalos[tipo].desde : null;
  if (desde?.fecha && (!last || desde.fecha > last.fecha)) last = { fecha: desde.fecha, km: desde.km ?? null, desde: true };
  if (!last) return null;
  const kd = kmDia(db, v, T);
  const km = kmHoy(db, v, T);
  let fr = null, kmRest = null, dRest = null, eta = Infinity, kmNext = null, dNext = null;
  if (p.km && last.km != null) {
    kmNext = last.km + p.km;
    kmRest = kmNext - km;
    fr = Math.max(fr ?? 0, (km - last.km) / p.km);
    eta = Math.min(eta, kmRest / kd);
  }
  if (p.m) {
    dNext = addM(last.fecha, p.m);
    dRest = Math.round((dNext - T) / 864e5);
    fr = Math.max(fr ?? 0, 1 - dRest / (p.m * 30.4));
    eta = Math.min(eta, dRest);
  }
  if (fr === null) return null;
  return { tipo, ic: icTipo(v, tipo), extra: p.extra, last, kmRest, dRest, kmNext, dNext, fr: clamp(fr), eta: Math.round(eta), s: fr >= 1 ? "bad" : fr >= 0.8 ? "warn" : "ok" };
}
export const planes = (db, v, hoy) =>
  tiposDe(v).map((t) => plan(db, v, t, hoy)).filter(Boolean).sort((a, b) => b.fr - a.fr);

/* ---------- ITV ----------
   v.itv      = fecha límite de la próxima ITV ("AAAA-MM-DD").
   v.itvInfo  = { cita?: {fecha, hora, estacion}, pendiente?: {resultado, fecha, limite, defectos, rid} }
                pendiente = la última inspección fue desfavorable o negativa y hay que volver antes de `limite`.
   registro.itv = { resultado, defectos, proxima? } en los registros con la tarea «ITV». */
export const ITV_RESULTADOS = { favorable: "Favorable", desfavorable: "Desfavorable", negativa: "Negativa" };

/** Meses de validez de una ITV favorable según tipo y antigüedad (RD 920/2017, con el año del vehículo). null si falta el año. */
export function mesesItv(v, fecha) {
  const anio = parseInt(v.anio, 10);
  if (!anio) return null;
  const edad = d(fecha).getFullYear() - anio;
  if (v.tipo === "moto") return 24;
  if (v.tipo === "furgoneta") return edad < 6 ? 24 : edad < 10 ? 12 : 6;
  return edad < 10 ? 24 : 12;      // turismo y SUV
}

/** Suma meses sin desbordar el día: 31 dic + 2 meses = 28 feb (no 3 mar) */
function masMeses(s, m) {
  const x = d(s), dia = x.getDate();
  x.setDate(1);
  x.setMonth(x.getMonth() + m);
  x.setDate(Math.min(dia, new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate()));
  return isoDia(x);
}

/** Próxima ITV propuesta tras pasarla el día `fecha`. Pasada en los 30 días antes del vencimiento, cuenta desde el vencimiento. */
export function proximaItv(v, fecha) {
  const m = mesesItv(v, fecha) ?? 12;
  const base = v.itv && fecha <= v.itv && dias(v.itv, fecha) <= 30 ? v.itv : fecha;
  return masMeses(base, m);
}

/** Plazo para volver tras una desfavorable o negativa: 2 meses */
export const plazoSegundaItv = (fecha) => masMeses(fecha, 2);

/** Cita de ITV que aún no ha pasado (o null) */
export function citaItv(v, hoy) {
  const c = v.itvInfo?.cita;
  return c?.fecha && dias(c.fecha, hoy) >= 0 ? c : null;
}

/** ITV y seguro: avisos por fecha */
export function legales(v, hoy) {
  const pend = v.itvInfo?.pendiente;
  return [
    pend?.limite ? { tipo: `ITV ${String(pend.resultado || "desfavorable")}`, fecha: pend.limite, itv: true, pend } : { tipo: "ITV", fecha: v.itv, itv: true },
    { tipo: "Seguro" + (v.seguro?.cia ? " · " + v.seguro.cia : ""), fecha: v.seguro?.vence },
  ]
    .filter((x) => x.fecha)
    .map((x) => {
      const dr = dias(x.fecha, hoy);
      let s = dr < 0 ? "bad" : dr < 30 ? "warn" : "ok";
      if (x.pend) s = dr < 0 || x.pend.resultado === "negativa" ? "bad" : "warn";   // con la ITV sin pasar, nunca «Al día»
      return { ...x, cita: x.itv ? citaItv(v, hoy) : null, dRest: dr, fr: x.pend ? (s === "bad" ? 1 : 0.9) : clamp(1 - dr / 365), s };
    });
}

/** Texto de detalle de un aviso legal (ITV o seguro) */
export function legalTxt(l) {
  let t = l.pend
    ? l.dRest < 0 ? `Se pasó el plazo para volver hace ${-l.dRest} días` : `Volver antes del ${fmtD(l.fecha)}`
    : l.dRest < 0 ? `Venció hace ${-l.dRest} días` : `Vence en ${l.dRest} días · ${fmtD(l.fecha)}`;
  if (l.cita) t += ` · Cita el ${fmtD(l.cita.fecha)}${l.cita.hora ? " a las " + l.cita.hora : ""}`;
  return t;
}

export function salud(db, v, hoy) {
  const xs = [...planes(db, v, hoy), ...legales(v, hoy)];
  return xs.length ? Math.round(100 * (1 - xs.reduce((a, x) => a + x.fr, 0) / xs.length)) : 100;
}
export function estado(db, v, hoy) {
  const xs = [...planes(db, v, hoy), ...legales(v, hoy)];
  if (!xs.length) return "none"; /* sin trabajos ni fechas: «Sin datos», no «Al día» (QA C17) */
  return xs.some((x) => x.s === "bad") ? "bad" : xs.some((x) => x.s === "warn") ? "warn" : "ok";
}

/** Avisos de todo el garaje (pronto / vencido), los vencidos primero */
export function avisos(db, hoy) {
  const out = [];
  db.vehicles.forEach((v) => {
    planes(db, v, hoy).filter((p) => p.s !== "ok").forEach((p) => out.push({ v, txt: p.tipo, s: p.s, det: restoTxt(p), ic: p.ic }));
    legales(v, hoy)
      .filter((l) => l.s !== "ok")
      .forEach((l) =>
        out.push({ v, txt: l.tipo, s: l.s, ic: "doc", det: legalTxt(l) }),
      );
  });
  return out.sort((a, b) => (a.s === "bad" ? 0 : 1) - (b.s === "bad" ? 0 : 1));
}

/** «Lo próximo» de todos los coches, de más urgente a menos (la portada enseña los 5 primeros) */
export function proximo(db, hoy) {
  const xs = [];
  db.vehicles.forEach((v) => {
    planes(db, v, hoy).forEach((p) => xs.push({ v, txt: p.tipo, s: p.s, eta: p.eta, ic: p.ic }));
    legales(v, hoy).forEach((l) => xs.push({ v, txt: l.tipo, s: l.s, eta: l.dRest, ic: "doc" }));
  });
  return xs.sort((a, b) => a.eta - b.eta);
}

/** Último trabajo (sin contar la compra) o null */
export function ultimoTrabajo(db) {
  return [...db.records].filter((r) => !r.tareas.includes("Compra")).sort((a, b) => b.fecha.localeCompare(a.fecha))[0] || null;
}

/** Vehículos a los que toca preguntarles los km: última lectura de hace 30 días o más, salvo si se ha pospuesto */
export function kmPendientes(db, hoy) {
  const T = hoyMediodia(hoy);
  const hoyS = `${T.getFullYear()}-${String(T.getMonth() + 1).padStart(2, "0")}-${String(T.getDate()).padStart(2, "0")}`;
  return db.vehicles.filter((v) => {
    const f = kmFecha(db, v);
    return (!f || -dias(f, T) >= 30) && !(v.kmPospuesto && v.kmPospuesto > hoyS);
  });
}

/** Comprueba que unos km encajan con las lecturas de antes y de después de esa fecha. Devuelve el aviso o null */
export function chequeoKm(db, v, fecha, km, sinRec) {
  const ps = [
    ...db.records.filter((r) => r.vid === v.id && r.km != null && r !== sinRec && (!sinRec || r.id !== sinRec.id)).map((r) => ({ fecha: r.fecha, km: r.km, q: "el trabajo" })),
    ...(v.kmLog || []).map((x) => ({ ...x, q: "la lectura" })),
  ];
  const f = kmFecha(db, v);
  const suya = sinRec && sinRec.fecha === f && sinRec.km === v.km;      // los km actuales salen del registro que se está corrigiendo
  if (f && !suya && !ps.some((p) => p.fecha === f && p.km === v.km)) ps.push({ fecha: f, km: v.km, q: "la lectura" });
  const antes = ps.filter((p) => p.fecha < fecha).sort((a, b) => b.km - a.km)[0];
  const despues = ps.filter((p) => p.fecha > fecha).sort((a, b) => a.km - b.km)[0];
  if (antes && km < antes.km) return `Tiene menos km que ${antes.q} del ${fmtD(antes.fecha)} (${fmtKm(antes.km)}).`;
  if (despues && km > despues.km) return `Tiene más km que ${despues.q} del ${fmtD(despues.fecha)} (${fmtKm(despues.km)}).`;
  /* Salto poco creíble (un cero o una cifra de más): más de 10.000 km y de 200 km al día desde la lectura anterior */
  const ult = ps.filter((p) => p.fecha <= fecha && p.km > 0).sort((a, b) => b.fecha.localeCompare(a.fecha) || b.km - a.km)[0];
  if (ult && km - ult.km > 10000 + 200 * dias(fecha, ult.fecha)) return `Son ${fmtKm(km - ult.km)} más que ${ult.q} del ${fmtD(ult.fecha)} (${fmtKm(ult.km)}).`;
  return null;
}

/* ---------- Gastos ---------- */
/** Los últimos n meses (Date del día 1 de cada mes), el más antiguo primero */
export function meses(n, hoy) {
  const T = hoyMediodia(hoy);
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const x = new Date(T);
    x.setDate(1);
    x.setMonth(x.getMonth() - i);
    out.push(x);
  }
  return out;
}
export const gastoMes = (m, recs) =>
  recs
    .filter((r) => {
      const x = d(r.fecha);
      return x.getMonth() === m.getMonth() && x.getFullYear() === m.getFullYear();
    })
    .reduce((a, r) => a + coste(r), 0);
export const gastoAnio = (y, recs) => recs.filter((r) => r.fecha.startsWith(String(y))).reduce((a, r) => a + coste(r), 0);

/** Reparto por tipo: [[tipo, euros], ...] de mayor a menor (tipo principal = el primero que no sea Equilibrado) */
export function gastoPorTipo(recs) {
  const porTipo = {};
  recs.filter(cuenta).forEach((r) => {
    const t = r.tareas.find((x) => x !== "Equilibrado") || r.tareas[0];
    porTipo[t] = (porTipo[t] || 0) + r.coste;
  });
  return Object.entries(porTipo).sort((a, b) => b[1] - a[1]);
}

/** Gasto histórico y nº de trabajos con coste de cada vehículo: [{v, total, conCoste}] */
export function gastoPorVehiculo(db) {
  return db.vehicles.map((v) => {
    const rs = db.records.filter((r) => r.vid === v.id);
    return { v, total: rs.reduce((a, r) => a + coste(r), 0), conCoste: rs.filter(cuenta).length };
  });
}

/* ---------- Talleres ---------- */
export const mismo = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();

/** Talleres guardados + nombres sueltos del historial, con sus trabajos y gasto (como `talleres()` del prototipo) */
export function talleresAgregado(db) {
  const gs = db.talleres || [];
  const nombres = [...new Set(db.records.map((r) => r.taller?.trim()).filter(Boolean))].filter((n) => !mismo(n, "En casa") && !gs.some((t) => mismo(t.nombre, n)));
  return [...gs, ...nombres.map((n) => ({ id: null, nombre: n }))]
    .map((t) => {
      const rs = db.records.filter((r) => mismo(r.taller, t.nombre)).sort((a, b) => b.fecha.localeCompare(a.fecha));
      return { ...t, rs, gasto: rs.reduce((a, r) => a + coste(r), 0) };
    })
    .sort((a, b) => !!b.id - !!a.id || (b.rs[0]?.fecha || "").localeCompare(a.rs[0]?.fecha || ""));
}

/** Icono de un registro (el del primer trabajo que no sea Equilibrado); con `v`, también el de sus componentes propios */
export const icR = (r, v) => icTipo(v, r.tareas.find((t) => t !== "Equilibrado") || r.tareas[0]);

export { tiempo };

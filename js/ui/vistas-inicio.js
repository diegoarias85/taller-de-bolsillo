/* Vistas: Inicio (portada del garaje), Vehículos y Avisos. Mismo marcado, clases y textos que el prototipo. */
import { ctx } from "./estado.js";
import { esc } from "./util.js";
import { ic } from "./iconos.js";
import { tag, foto, thumb, mini, vacio } from "./componentes.js";
import { num,
  SL, TIPOS, fmtKm, eur, fmtD, tiempo, gastoMes, gastoAnio, estado, salud, plan, avisos, proximo, ultimoTrabajo,
  kmTxt, kmEstimado, kmHoy, kmFecha, kmPendientes, days, V
} from "./puente.js";

export function vInicio() {
  const db = ctx.db, vs = db.vehicles, n = avisos();
  const y = ctx.hoy.getFullYear();
  const mesesAnio = Array.from({ length: 12 }, (_, i) => gastoMes(new Date(y, i, 1), db.records));
  const f0 = ctx.hoy.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });
  const fecha = f0.charAt(0).toUpperCase() + f0.slice(1); /* «Jueves, 3 de diciembre», no «3 De Diciembre» */
  return `<header class="head"><div><p class="muted small">${fecha}</p><h1>Mi garaje</h1></div>
   <div class="row" style="gap:8px"><button class="round" data-go="avisos" aria-label="Ver avisos">${ic("bell")}${n.length ? '<span class="ping"></span>' : ""}</button></div></header>
  ${!vs.length ? sinVehiculos() : `
  ${resumen(n)}
  ${kmMesCard()}
  <section><div class="row between sec-h"><h2>Tus vehículos</h2><button class="chip" data-go="vehiculos">Ver todos</button></div>
   <div class="garage" role="group" aria-label="Tus vehículos">${vs.map(gcard).join("")}
    <button class="gcard gadd" data-act="nuevo"><span class="ico">${ic("plus")}</span><span>Añadir vehículo</span></button></div>
  </section>
  ${proximoCard()}
  <div class="grid2">
   <div class="tile"><div class="k">Gasto en ${y}</div><div class="v num">${eur(gastoAnio(y, db.records), 0)}</div>${mini(mesesAnio, ctx.hoy.getMonth(), "on-g")}</div>
   ${ultimoCard()}
  </div>`}`;
}

/* Portada: estado general del garaje */
function resumen(n) {
  const nb = n.filter(a => a.s === "bad"), nw = n.filter(a => a.s === "warn");
  const vb = [...new Set(nb.map(a => a.v.nombre))], vw = [...new Set(nw.map(a => a.v.nombre))];
  const ok = ctx.db.vehicles.filter(v => estado(v) === "ok").length;
  const sin = ctx.db.vehicles.filter(v => estado(v) === "none").map(v => v.nombre), nada = sin.length === ctx.db.vehicles.length;   // sin datos no es «al día»
  const lista = xs => xs.length <= 1 ? xs.join("") : xs.slice(0, -1).join(", ") + " y " + xs.at(-1);
  const s = nb.length ? "bad" : nw.length ? "warn" : nada ? "none" : "ok";
  const titulo = nb.length ? `${nb.length} ${nb.length === 1 ? "mantenimiento vencido" : "mantenimientos vencidos"}` : nw.length ? `${nw.length} ${nw.length === 1 ? "cosa por hacer" : "cosas por hacer"} pronto` : nada ? "Sin datos todavía" : "Todo al día";
  const sub = nb.length ? `En ${lista(vb)}` : nw.length ? `En ${lista(vw)}` : nada ? "Apunta un mantenimiento o las fechas de la ITV y el seguro"
    : sin.length ? `Faltan datos de ${lista(sin)}` : "No hay mantenimientos ni documentos pendientes";
  return `<button class="card carousel resumen r-${s}" data-go="avisos">
   <div class="row" style="gap:14px;align-items:center"><span class="ico big-ico">${ic(s === "ok" ? "check" : "bell")}</span>
    <div style="min-width:0;flex:1"><h2>${titulo}</h2><p class="sub">${esc(sub)}</p></div><span class="muted" aria-hidden="true">›</span></div>
   <div class="stats">
    <div><b class="num" style="color:var(--red-ink)">${nb.length}</b><span>Vencidos</span></div>
    <div><b class="num" style="color:var(--orange-ink)">${nw.length}</b><span>Pronto</span></div>
    <div><b class="num" style="color:var(--green-ink)">${ok}/${ctx.db.vehicles.length}</b><span>Vehículos al día</span></div>
   </div></button>`;
}

/* Portada: tarjeta compacta de cada vehículo en la fila deslizable */
function gcard(v) {
  const p = plan(v, "Aceite y filtro");
  const prox = p ? (p.eta < 0 ? `vencida hace ${tiempo(p.eta)}` : `en ${tiempo(p.eta)}`) : "sin datos";
  const col = p ? (p.s === "bad" ? "bad" : p.s === "warn" ? "warn" : "ok") : "none";
  return `<button class="gcard" data-car="${esc(v.id)}" aria-label="Abrir ficha de ${esc(v.nombre)}">
   <div class="row between" style="gap:8px"><b class="gname">${esc(v.nombre)}</b>${tag(estado(v))}</div>
   <div class="photo gphoto"><div class="photo-wrap">${foto(v)}</div></div>
   <div class="row between small"><span class="plate">${esc(v.matricula)}</span><span class="muted num">${kmTxt(v)}</span></div>
   <div class="gnext"><div class="row between small"><span class="muted">Aceite y filtros</span><span class="num t-txt-${col}">${prox}</span></div>
    <div class="thin"><i class="g-${col === "none" ? "ok" : col}" style="width:${p ? Math.max(4, Math.round(p.fr * 100)) : 0}%"></i></div></div>
  </button>`;
}

/* Portada: lo próximo en todos los vehículos, de más urgente a menos */
function proximoCard() {
  const xs = proximo();
  if (!xs.length) return "";
  return `<section class="card"><div class="row between" style="margin-bottom:4px"><h2>Lo próximo</h2><button class="chip" data-go="avisos">Ver todo</button></div>
   <div class="list">${xs.slice(0, 5).map(a => `<button class="li li-btn" data-car="${esc(a.v.id)}">${thumb(a.v)}<div style="min-width:0"><b class="b5">${esc(a.txt)}</b><div class="muted small">${esc(a.v.nombre)}</div></div><span class="due num t-txt-${a.s}" title="${SL[a.s]}">${a.eta < 0 ? "hace " + tiempo(a.eta) : a.eta === 0 ? "hoy" : "en " + tiempo(a.eta)}</span></button>`).join("")}</div></section>`;
}

function ultimoCard() {
  const r = ultimoTrabajo();
  if (!r) return `<div class="tile"><div class="k">Último trabajo</div><p class="muted small" style="margin-top:8px">Aún no hay trabajos</p></div>`;
  const v = V(r.vid);
  return `<button class="tile carousel" data-car="${esc(r.vid)}"><div class="k">Último trabajo</div><div class="v v-ult num">${fmtD(r.fecha)}</div>
   <p class="small clamp2" style="margin-top:6px">${esc(r.desc)}</p><p class="muted small" style="margin-top:2px">${esc(v?.nombre)}${r.coste != null ? " · " + eur(r.coste) : ""}</p></button>`;
}

/* Pregunta mensual de km */
function kmMesCard() {
  const vs = kmPendientes();
  if (!vs.length) return "";
  return `<section class="card kmmes"><div class="row" style="gap:14px;align-items:center"><span class="ico big-ico">${ic("car")}</span>
    <div style="min-width:0;flex:1"><h2>¿Cuántos km llevan?</h2><p class="sub">Apuntarlos una vez al mes afina los avisos</p></div></div>
   <div class="kmrows">${vs.map(v => {
     const f = kmFecha(v);
     return `<form class="kmrow" data-kmv="${esc(v.id)}">
    <div class="kmrow-h">${thumb(v)}<div class="kmrow-t"><b>${esc(v.nombre)}</b><span class="sub num">${f ? `Última: ${fmtKm(v.km)}, hace ${tiempo(-days(f))}` : "Sin lecturas"}</span></div></div>
    <input inputmode="numeric" autocomplete="off" required placeholder="${kmEstimado(v) ? "≈ " : ""}${num(kmHoy(v))}" aria-label="Kilómetros actuales de ${esc(v.nombre)}">
    <button class="btn green" type="submit">Guardar</button></form>`;
   }).join("")}</div>
   <button class="chip" data-act="km-posponer" style="justify-self:start">Recordármelo dentro de una semana</button></section>`;
}

export function vVehiculos() {
  const vs = ctx.db.vehicles;
  return `<header class="head"><div><h1>Vehículos</h1><p class="sub">${vs.length ? `${vs.length} en tu garaje` : "Tu garaje está vacío"}</p></div><button class="round" data-act="nuevo" aria-label="Añadir vehículo">${ic("plus")}</button></header>
  ${!vs.length ? sinVehiculos() : ""}${vs.map(v => `<button class="card carousel" data-car="${esc(v.id)}">
    <div class="row between"><h2 class="h2-caps">${esc(v.nombre)}</h2>${tag(estado(v))}</div>
    <div class="photo" style="margin-top:12px;background:none;aspect-ratio:16/8"><div class="photo-wrap">${foto(v)}</div></div>
    <div class="row between" style="margin-top:6px"><span class="plate">${esc(v.matricula)}</span><span class="muted small num">${kmTxt(v)}</span></div>
    <div class="row" style="margin-top:12px;gap:14px"><span class="small nw">Salud general</span>${estado(v) === "none" ? `<span class="muted small">Sin datos</span>` : `<div class="hbar" style="flex:1"><i class="g-${estado(v)}" style="width:${salud(v)}%">${salud(v)}%</i></div>`}</div>
   </button>`).join("")}
  ${vs.length ? `<button class="btn soft" data-act="nuevo">Añadir vehículo</button>` : ""}`;
}

const sinVehiculos = () => vacio("Aún no hay vehículos", "Añade tu primer vehículo con una foto para empezar.", ["Añadir vehículo", "nuevo"]);

export function vAvisos() {
  const n = avisos();
  return `<header class="head"><div><h1>Avisos</h1><p class="sub">Por kilómetros o por tiempo, lo que llegue antes</p></div></header>
  ${n.length ? n.map(a => `<button class="card carousel aviso" data-car="${esc(a.v.id)}">
    ${thumb(a.v)}<div style="min-width:0"><p class="sub m0">${esc(a.v.nombre)}</p><b class="b5">${esc(a.txt)}</b><div class="sub num">${esc(a.det)}</div></div>${tag(a.s)}</button>`).join("")
    : !ctx.db.vehicles.length ? sinVehiculos()
    : ctx.db.vehicles.every(v => estado(v) === "none") ? vacio("Sin datos todavía", "Apunta un mantenimiento o las fechas de la ITV y el seguro y aquí saldrá lo que toque.")
    : vacio("Todo al día", "No hay mantenimientos ni documentos pendientes.")}`;
}

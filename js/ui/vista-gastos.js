/* Vista: Gastos (#/gastos). Por año / por mes, filtro por vehículo, reparto por tipo. */
import { ctx, st } from "./estado.js";
import { esc } from "./util.js";
import { ic } from "./iconos.js";
import { thumb, vacio } from "./componentes.js";
import { num, plural, eur, V, meses, gastoMes, gastoAnio, gastoPorTipo, gastoPorVehiculo } from "./puente.js";

export function vGastos() {
  const db = ctx.db;
  /* El filtro guarda el id del vehículo (QA C21: dos vehículos con el mismo nombre no se mezclan) */
  if (st.filtro !== "Todos" && !V(st.filtro)) st.filtro = "Todos";
  const opts = [["Todos", "Todos"], ...db.vehicles.map(v => [v.id, v.nombre])];
  const recs = db.records.filter(r => st.filtro === "Todos" || r.vid === st.filtro);
  let labels, vals, cap, tit;
  if (st.modo === "anio") {
    const y0 = ctx.hoy.getFullYear(), ys = Array.from({ length: 8 }, (_, i) => y0 - 7 + i);
    labels = ys.map(y => "’" + String(y).slice(2)); vals = ys.map(y => gastoAnio(y, recs)); cap = ys.map(String); tit = "Últimos 8 años";
  } else {
    const ms = meses(12);
    labels = ms.map(m => m.toLocaleDateString("es-ES", { month: "narrow" }).toUpperCase()); vals = ms.map(m => gastoMes(m, recs));
    cap = ms.map(m => m.toLocaleDateString("es-ES", { month: "long", year: "numeric" })); tit = "Últimos 12 meses";
  }
  const k = vals.length, top = Math.max(100, Math.ceil(Math.max(...vals) / 100) * 100);
  const W = 340, H = 170, pl = 40, pb = 20, bw = (W - pl) / k, yy = v => H - pb - (v / top) * (H - pb - 10);
  const hi = vals.indexOf(Math.max(...vals));
  /* rx="5" de las barras = --r-bar-chart (5px): el atributo SVG no admite var(), por eso queda literal */
  const svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Gasto de mantenimiento, ${tit.toLowerCase()}">
   <defs><linearGradient id="gg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--green-2)"/><stop offset="1" stop-color="var(--green)"/></linearGradient></defs>
   ${[0, top / 2, top].map(t => `<line x1="${pl}" x2="${W}" y1="${yy(t)}" y2="${yy(t)}" stroke="var(--line)" stroke-dasharray="3 4"/><text x="${pl - 6}" y="${yy(t) + 3}" text-anchor="end">${num(t)} €</text>`).join("")}
   ${vals.map((v, i) => `<rect class="bar" x="${pl + i * bw + bw * .18}" y="${yy(Math.max(v, top * .025))}" width="${bw * .64}" height="${H - pb - yy(Math.max(v, top * .025))}" rx="5" fill="${i === hi && v ? "url(#gg)" : "var(--track)"}" style="animation-delay:${(.15 + i * .04).toFixed(2)}s"><title>${cap[i]}: ${eur(v)}</title></rect>
   <text x="${pl + i * bw + bw / 2}" y="${H - 5}" text-anchor="middle">${labels[i]}</text>`).join("")}</svg>`;
  const ent = gastoPorTipo(recs);
  const tot = ent.reduce((a, [, v]) => a + v, 0) || 1;
  const pal = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)", "var(--chart-6)", "var(--chart-7)", "var(--chart-8)"];
  let acc = 0; const C = 2 * Math.PI * 48;
  const donut = `<svg viewBox="0 0 140 140" width="150" role="img" aria-label="Reparto del gasto por tipo">${ent.map(([t, v], i) => { const len = v / tot * C; const s = `<circle cx="70" cy="70" r="48" fill="none" stroke="${pal[i % pal.length]}" stroke-width="20" stroke-dasharray="${Math.max(0, len - 2)} ${C}" stroke-dashoffset="${-acc}" transform="rotate(-90 70 70)"/>`; acc += len; return s; }).join("")}
   <text x="70" y="68" text-anchor="middle" font-size="17" style="fill:var(--fg);font-family:var(--f-ui)">${eur(tot, 0)}</text><text x="70" y="86" text-anchor="middle" style="fill:var(--muted);font-family:var(--f-ui);font-size:var(--fs-chart)">histórico</text></svg>`;
  return `<header class="head"><button class="round" data-go="mas" aria-label="Volver a Ajustes">${ic("back", 1.9)}</button><div style="flex:1;min-width:0"><h1>Gastos</h1><p class="sub">Mantenimiento, reparaciones y trámites. Sin contar la compra.</p></div></header>
  <div class="chips" role="group" aria-label="Filtrar por vehículo">${opts.map(([id, nom]) => `<button class="chip" data-filtro="${esc(id)}" aria-pressed="${id === st.filtro}">${esc(nom)}</button>`).join("")}</div>
  <section class="card"><div class="row between" style="align-items:flex-start;flex-wrap:wrap"><div><p class="sub" style="margin:0">${tit}</p><div class="big num" style="margin:4px 0 12px">${eur(vals.reduce((a, b) => a + b, 0), 0)}</div></div>
   <div class="seg" role="group" aria-label="Periodo"><button data-modo="anio" aria-pressed="${st.modo === "anio"}">Por año</button><button data-modo="mes" aria-pressed="${st.modo === "mes"}">Por mes</button></div></div>${svg}</section>
  ${st.filtro === "Todos" ? `<section class="card"><h2>Por vehículo</h2><p class="sub" style="margin-bottom:6px">Desde el primer registro</p><div class="list">${gastoPorVehiculo().map(({ v, total, conCoste }) => `<div class="li">${thumb(v)}<div><b class="b5">${esc(v.nombre)}</b><div class="sub">${plural(conCoste, "trabajo")} con coste</div></div><b class="num b5">${eur(total, 0)}</b></div>`).join("")}</div></section>` : ""}
  <section class="card"><h2 style="margin-bottom:10px">Reparto por tipo</h2>
   ${ent.length ? `<div class="row" style="gap:16px;align-items:center;flex-wrap:wrap;justify-content:center">${donut}<div class="stack g8 leyenda">${ent.map(([t, v], i) => `<div class="row between small"><span class="row" style="gap:8px"><span class="leyenda-c" style="background:${pal[i % pal.length]}"></span>${esc(t)}</span><span class="num">${Math.round(v / tot * 100)}%</span></div>`).join("")}</div></div>` : vacio("Aún no hay gastos", "Este vehículo aún no tiene trabajos con coste.", null, true)}
  </section>`;
}

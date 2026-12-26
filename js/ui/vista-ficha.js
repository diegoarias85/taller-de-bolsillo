/* Vista: ficha del vehículo (#/vehiculo/{id}), con medidor, estado por componente, documentación,
   papeles del coche, historial para vender y libro de mantenimiento. */
import { ctx, st } from "./estado.js";
import { esc } from "./util.js";
import { ic } from "./iconos.js";
import { tag, foto, vacio } from "./componentes.js";
import { U } from "./fotos-ui.js";
import { ITV_RESULTADOS, citaItv } from "../dominio/calculos.js";
import { extra } from "./vista-mas.js";
import { num, plural,
  TIPOS, DOCS, fmtKm, eur, fmtD, fmtDate, tiempo, restoTxt, cadaTxt, d, V, days, coste, icR,
  planes, plan, legales, salud, estado, kmEstimado, kmHoy, ritmo, kmMes, intervalo, extrasDe, partesVehiculo
} from "./puente.js";

export function vVehiculo() {
  const v = V(st.vid);
  const ps = planes(v).filter(p => p.tipo !== "Aceite y filtro"), ls = legales(v);
  const sinDatos = extrasDe(v).filter(([t]) => !ps.some(p => p.tipo === t));   // componentes propios aún sin último cambio
  const recs = ctx.db.records.filter(r => r.vid === v.id).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const total = recs.reduce((a, r) => a + coste(r), 0);
  const pv = partesVehiculo(v);
  const faltan = [!v.bastidor && "nº de bastidor", !pv.modelo && "modelo", !pv.version && "versión", !v.anio && "año", !v.combustible && "combustible", !v.itv && "ITV", !v.seguro?.vence && "seguro", !v.seguro?.poliza && "nº de póliza"].filter(Boolean);
  let yPrev = null;
  return `<header class="head"><button class="round" data-go="vehiculos" aria-label="Volver a vehículos">${ic("back", 1.9)}</button>
   <div style="flex:1;min-width:0"><h1 class="h1-ficha">${esc(v.nombre)}</h1><p class="sub">${[pv.version, v.anio, v.combustible].filter(Boolean).map(esc).join(" · ") || "Faltan datos del vehículo"}</p></div>
   <button class="round" data-act="editar" aria-label="Editar vehículo">${ic("dots")}</button></header>
  <section class="card" style="padding:10px">
   <div class="photo" style="aspect-ratio:4/3">${foto(v)}<div class="over">${tag(estado(v))}</div>
    <button class="edit" data-act="foto">${v.fotoId ? "Cambiar foto" : "Añadir foto"}</button></div>
   <div class="row between" style="padding:12px 8px 4px"><span class="plate">${esc(v.matricula)}</span><button class="chip" data-act="km">Actualizar km</button></div>
  </section>
  ${faltan.length ? `<button class="card carousel fila-nav" data-act="editar"><span class="ico t-warn">${ic("doc")}</span><span class="fila-txt"><b>Completa la ficha</b><span class="sub">Falta: ${faltan.join(", ")}</span></span><span class="muted">›</span></button>` : ""}
  <div class="grid3">
   <div class="tile"><div class="k">Salud</div><div class="v num" style="color:var(--${({ ok: "green-ink", warn: "orange-ink", bad: "red-ink" })[estado(v)] || "muted"})">${estado(v) === "none" ? "—" : salud(v) + "%"}</div>${estado(v) !== "none" && (!v.itv || !v.seguro?.vence) ? `<div class="sub mini">Sin ${[!v.itv && "ITV", !v.seguro?.vence && "seguro"].filter(Boolean).join(" ni ")}</div>` : ""}</div>
   <button class="tile carousel" data-act="km" aria-label="Actualizar kilómetros"><div class="k">Kilómetros</div><div class="v v-sm num">${kmEstimado(v) ? "≈&#8239;" : ""}${num(kmHoy(v))}</div><div class="sub mini num">${ritmo(v).real ? `${num(kmMes(v))} km/mes` : "Ritmo sin calcular"}</div></button>
   <div class="tile"><div class="k">Gasto total</div><div class="v v-sm num">${eur(total, 0)}</div></div>
  </div>
  ${medidor(v)}
  <section class="card"><div class="row between" style="gap:10px"><h2>Estado por componente</h2><button class="chip" data-act="intervalos">Componentes</button></div><p class="sub" style="margin-bottom:12px">Vida restante hasta el próximo cambio${resumenComp(v)}</p>
   ${ps.length ? `<div class="stack g14">${ps.map(p => `<div><div class="row between small" style="margin-bottom:6px;gap:12px"><span class="row" style="gap:8px"><span class="ico-s muted">${ic(p.ic)}</span>${esc(p.tipo)}</span><span class="muted num" style="text-align:right">${restoTxt(p)}</span></div>
    <div class="hbar"><i class="g-${p.s === "ok" ? (p.fr < .5 ? "ok" : "info") : p.s}" style="width:${Math.max(12, Math.round((1 - p.fr) * 100))}%">${Math.round((1 - p.fr) * 100)}%</i></div></div>`).join("")}</div>` : (sinDatos.length ? "" : `<p class="muted">Registra más trabajos para calcular la vida de cada componente.</p>`)}
   ${sinDatos.length ? `<div class="stack g8"${ps.length ? ' style="margin-top:14px"' : ""}>${sinDatos.map(([t, o]) => `<button class="comp-sin" data-act="intervalos"><span class="ico-s muted">${ic(o.ic || "wrench")}</span><span class="fila-txt"><b class="b5">${esc(t)}</b><span class="sub">Sin último cambio: apúntalo para calcular cuándo toca</span></span>${tag("none")}</button>`).join("")}</div>` : ""}
  </section>
  <section class="card"><h2 style="margin-bottom:6px">Documentación</h2><div class="list">
   <div class="li"><span class="ico">${ic("key")}</span><div style="min-width:0"><b class="b5">Nº de bastidor</b><div class="sub${v.bastidor ? " vin" : ""}">${esc(v.bastidor || "Sin datos")}</div></div>${v.bastidor ? `<button class="chip" data-act="copiar-vin">Copiar</button>` : tag("none")}</div>
   ${itvFila(v, ls.find(l => l.itv))}
   <div class="li"><span class="ico">${ic("doc")}</span><div style="min-width:0"><b class="b5">Seguro${v.seguro?.cia ? " · " + esc(v.seguro.cia) : ""}</b><div class="sub num">${v.seguro?.vence ? `${days(v.seguro.vence) < 0 ? "Venció" : "Vence"} el ${fmtD(v.seguro.vence)}` : "Sin fecha"}</div>
    <div class="sub row" style="gap:8px;margin-top:4px">Póliza ${v.seguro?.poliza ? `<span class="vin" style="color:var(--fg)">${esc(v.seguro.poliza)}</span>` : "sin datos"}${v.seguro?.poliza ? `<button class="chip sm" data-act="copiar-poliza">Copiar</button>` : ""}</div></div>${v.seguro?.vence ? tag(ls.find(l => l.tipo.startsWith("Seguro")).s) : tag("none")}</div>
   <div class="li"><span class="ico">${ic("tire")}</span><div><b class="b5">Neumáticos</b><div class="sub num">${esc(v.neumatico || "Sin medida")}</div></div><span></span></div>
  </div></section>
  ${docsCard(v)}
  <button class="card carousel fila-nav" data-act="historial"><span class="ico t-ok">${ic("file")}</span><span class="fila-txt"><b>Historial para vender</b><span class="sub">Un PDF con todos los trabajos para enseñar al comprador</span></span><span class="muted">›</span></button>
  <button class="card carousel fila-nav" data-act="recambios"><span class="ico t-ok">${ic("store")}</span><span class="fila-txt"><b>Buscar recambios</b><span class="sub">Copia la matrícula y abre Autodoc para ver las piezas de este vehículo</span></span><span class="muted">›</span></button>
  <section><div class="row between" style="padding:4px 4px 6px"><h2>Libro de mantenimiento</h2><span class="tag t-info">${plural(recs.length, "registro")}</span></div>
   <div class="agenda">${recs.map(r => {
     const x = d(r.fecha), yy = x.getFullYear();
     const head = yy !== yPrev ? `<div class="yr">${yy}</div>` : "";
     yPrev = yy;
     return `${head}<div class="it"><div class="when"><b class="num">${String(x.getDate()).padStart(2, "0")}</b>${x.toLocaleDateString("es-ES", { month: "short" })}</div>
    <button class="box" data-rec="${esc(r.id)}" aria-label="Editar registro"><span class="ico">${ic(icR(r, v))}</span><div style="min-width:0"><b class="b5">${esc(r.desc)}</b>
    <div class="meta num"><span>${r.km != null ? fmtKm(r.km) : "Sin km"}</span>${r.taller ? `<span>${esc(r.taller)}</span>` : ""}${r.fotos?.length ? `<span class="clip">${ic("clip", 1.9)}${r.fotos.length}</span>` : ""}${envio(r)}</div>
    ${r.notas ? `<div class="small" style="margin-top:3px;color:var(--muted)">${esc(r.notas)}</div>` : ""}
    <div class="tasks">${r.tareas.map(t => `<span>${esc(t)}${t === "ITV" && r.itv?.resultado ? " · " + esc(ITV_RESULTADOS[r.itv.resultado] || "") : ""}</span>`).join("")}</div></div><b class="num b5 nw">${r.coste != null ? eur(r.coste) : "—"}</b></button></div>`;
   }).join("") || vacio("Aún no hay registros", "Apunta el primer trabajo de este vehículo con el botón +.")}</div>
  </section>`;
}

/* Entrada del libro que aún no ha llegado al servidor de casa. Solo con servidor configurado
   (sin él, todo queda «pendiente» para siempre y el aviso no diría nada útil). */
function envio(r) {
  if (!extra.sync?.configurado) return "";
  if (r._sync === "error") return `<span class="envio t-txt-bad">${ic("x", 1.9)}No se pudo enviar al servidor</span>`;
  if (r._sync === "pendiente") return `<span class="envio t-txt-warn">${ic("upload", 1.9)}Pendiente de enviar</span>`;
  return "";
}

/* « · 2 componentes propios · 1 intervalo cambiado» */
function resumenComp(v) {
  const xs = Object.values(v.intervalos || {}), e = xs.filter(o => o?.extra).length, c = xs.length - e;
  return (e ? ` · ${plural(e, "componente propio", "componentes propios")}` : "") + (c ? ` · ${plural(c, "intervalo cambiado", "intervalos cambiados")}` : "");
}

/* Fila de la ITV en Documentación: abre la hoja de la ITV (cita, resultado e historial) */
function itvFila(v, l) {
  const pend = v.itvInfo?.pendiente, cita = citaItv(v, ctx.hoy);
  const linea = pend
    ? `${pend.resultado === "negativa" ? "Negativa" : "Desfavorable"}: volver antes del ${fmtD(pend.limite)}`
    : v.itv ? `${days(v.itv) < 0 ? "Venció" : "Vence"} el ${fmtD(v.itv)}` : "Sin fecha";
  return `<button class="li li-btn" data-act="itv" aria-label="ITV: ${esc(linea)}. Abrir la ITV"><span class="ico">${ic("check")}</span><div style="min-width:0"><b class="b5">ITV</b><div class="sub num">${esc(linea)}</div>
    ${cita ? `<div class="sub num t-txt-ok">Cita el ${fmtD(cita.fecha)}${cita.hora ? " a las " + esc(cita.hora) : ""}</div>` : ""}</div>
    <span class="row" style="gap:6px">${l ? tag(l.s) : tag("none")}<span class="muted" aria-hidden="true">›</span></span></button>`;
}

/* Medidor: próxima revisión de aceite y filtros */
function medidor(v) {
  const p = plan(v, "Aceite y filtro");
  if (v.intervalos?.["Aceite y filtro"]?.off) return "";
  if (!p) return `<section class="card"><h2>Revisión de aceite y filtros</h2><p class="muted small" style="margin-top:6px">Registra el último cambio de aceite de este vehículo para calcular la próxima revisión.</p></section>`;
  const cx = 150, cy = 150, r = 118, a0 = Math.PI * 1.15, a1 = -Math.PI * .15;           /* arco de 234° */
  const pt = a => [cx + r * Math.cos(a), cy - r * Math.sin(a)];
  const [x0, y0] = pt(a0), [x1, y1] = pt(a1);
  const path = `M${x0.toFixed(1)} ${y0.toFixed(1)} A${r} ${r} 0 1 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  const pc = Math.max(.5, p.fr * 100);
  const [kx, ky] = pt(a0 + (a1 - a0) * p.fr);
  const col = p.s === "bad" ? "var(--red)" : p.s === "warn" ? "var(--orange)" : "var(--green)";
  const ticks = [.25, .5, .75].map(t => { const a = a0 + (a1 - a0) * t; const [ix, iy] = [cx + (r - 24) * Math.cos(a), cy - (r - 24) * Math.sin(a)]; const [ox, oy] = [cx + (r - 18) * Math.cos(a), cy - (r - 18) * Math.sin(a)]; return `<line x1="${ix}" y1="${iy}" x2="${ox}" y2="${oy}" stroke="var(--faint)" stroke-width="1.5" stroke-linecap="round"/>`; }).join("");
  const venc = p.eta < 0;
  const quedaDias = p.dRest, quedaKm = p.kmRest;
  const centro = venc
    ? `<p class="muted small">Revisión vencida</p><div class="big num" style="color:var(--red-ink)">${tiempo(p.eta)}</div><p class="muted small">de retraso</p>`
    : `<p class="muted small">Faltan</p><div class="big num">${quedaDias != null ? tiempo(quedaDias) : fmtKm(quedaKm)}</div>${quedaDias != null && quedaKm != null ? `<p class="muted small num">o ${fmtKm(Math.max(0, quedaKm))}, lo que llegue antes</p>` : ""}`;
  return `<section class="card">
   <div class="row between"><div><h2>Revisión de aceite y filtros</h2><p class="sub">${esc(v.nombre)} · cada ${cadaTxt(intervalo(v, "Aceite y filtro"))}</p></div>${tag(p.s)}</div>
   <svg class="arc" viewBox="0 0 300 228" role="img" aria-label="Recorrido hasta la próxima revisión: ${Math.round(p.fr * 100)}%">
    <defs><linearGradient id="arcg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="var(--green-2)"/><stop offset=".55" stop-color="var(--green)"/><stop offset=".8" stop-color="var(--orange)"/><stop offset="1" stop-color="var(--red)"/></linearGradient></defs>
    <path d="${path}" fill="none" stroke="var(--track)" stroke-width="16" stroke-linecap="round"/>
    ${ticks}
    <path class="prog" d="${path}" pathLength="100" fill="none" stroke="url(#arcg)" stroke-width="16" stroke-linecap="round" stroke-dasharray="${pc} 200" style="--p:${pc}"/>
    <circle class="knob" cx="${kx}" cy="${ky}" r="11" fill="var(--knob)" stroke="${col}" stroke-width="5"/>
   </svg>
   <div class="arc-center">${centro}</div>
   <div class="arc-ends small">
    <div><span class="muted">Último cambio</span><b class="num">${fmtD(p.last.fecha)}</b><span class="muted num">${p.last.km != null ? fmtKm(p.last.km) : "Sin km"}</span></div>
    <div><span class="muted">Próximo</span><b class="num">${p.dNext ? fmtDate(p.dNext) : "—"}</b><span class="muted num">${p.kmNext != null ? fmtKm(p.kmNext) : "—"}</span></div>
   </div></section>`;
}

/* Papeles del coche */
function docsCard(v) {
  const dc = v.docs || {}, n = DOCS.reduce((a, [k]) => a + (dc[k]?.length || 0), 0);
  return `<section class="card"><div class="row between"><h2>Papeles del coche</h2><button class="chip" data-act="docs">${n ? "Editar" : "Añadir"}</button></div>
   <p class="sub" style="margin-bottom:12px">A mano si te paran o tienes que dar un parte</p>
   <div class="docs">${DOCS.map(([k, l]) => {
     const xs = dc[k] || [], u = U(xs[0]);
     return `<button class="doc${xs.length ? "" : " vacio"}" data-doc="${k}" aria-label="${xs.length ? "Ver" : "Añadir"} ${l}">
    <span class="doc-img">${xs.length && u ? `<img src="${u}" alt="">${xs.length > 1 ? `<span class="doc-n num">+${xs.length - 1}</span>` : ""}` : xs.length ? `<span class="doc-n num">${xs.length}</span>` : `<span class="ico-s w22">${ic("cam")}</span>`}</span><span class="doc-l">${l}</span></button>`;
   }).join("")}</div></section>`;
}

/** ids de fotos que la ficha necesita ver ya resueltas (primer papel de cada tipo) */
export function fotosDeFicha(v) {
  const dc = v.docs || {};
  return DOCS.map(([k]) => dc[k]?.[0]).filter(Boolean);
}

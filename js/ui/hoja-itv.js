/* Hojas de la ITV de un vehículo: estado y cita (formItv) y resultado de una inspección (formItvResultado).
   Cada inspección se guarda como un registro del libro con la tarea «ITV» y `itv: {resultado, defectos, proxima}`;
   el vehículo guarda la próxima fecha (v.itv) y, en v.itvInfo, la cita y la ITV pendiente de volver a pasar. */
import * as vehiculos from "../datos/vehiculos.js";
import * as registros from "../datos/registros.js";
import * as fotosApi from "../datos/fotos.js";
import { ITV_RESULTADOS, proximaItv, plazoSegundaItv, mesesItv, citaItv } from "../dominio/calculos.js";
import { st, ctx, ahora } from "./estado.js";
import { $, $$, esc, leerNumero } from "./util.js";
import { ic } from "./iconos.js";
import { num, fmtD, fmtKm, eur, V, days, hoyISO, kmEstimado, kmHoy, chequeoKm, talleres, legales } from "./puente.js";
import { sheet, sheetHead, closeSheet, confirmar, toast, unaVez, marcarCambios } from "./capas.js";
import { guardando } from "./errores.js";
import { adjuntos } from "./adjuntos.js";
import { fotosListas } from "./elegir-foto.js";
import { pedirRender } from "./render.js";

const TAG_RES = { favorable: "t-ok", desfavorable: "t-warn", negativa: "t-bad" };
const tagRes = r => `<span class="tag ${TAG_RES[r] || "t-info"}">${esc(ITV_RESULTADOS[r] || "Sin resultado")}</span>`;
const citaTxt = c => `${fmtD(c.fecha)}${c.hora ? " a las " + esc(c.hora) : ""}${c.estacion ? " · " + esc(c.estacion) : ""}`;
const listaEstaciones = () => `<datalist id="dl-itv">${[...new Set([
  ...ctx.db.records.filter(r => r.tareas.includes("ITV") && r.taller).map(r => r.taller.trim()),
  ...ctx.db.vehicles.map(v => v.itvInfo?.cita?.estacion?.trim()).filter(Boolean),
  ...talleres().map(t => t.nombre)
])].map(n => `<option value="${esc(n)}">`).join("")}</datalist>`;

/** Próxima ITV si se pasa el día `fecha`. null si esa ITV no cambia la próxima: hay otra posterior o la apuntada es más tarde. */
export function proximaItvPropuesta(v, fecha) {
  if (!v || ctx.db.records.some(r => r.vid === v.id && r.tareas.includes("ITV") && r.fecha > fecha)) return null;
  const p = proximaItv(v, fecha);
  return v.itv && p <= v.itv ? null : p;
}
/** ITV favorable apuntada desde «Nuevo mantenimiento»: deja en el vehículo la próxima fecha y quita la cita ya usada y lo pendiente */
export async function anotarItvFavorable(vid, prox) {
  const f = await vehiculos.obtener(vid), info = { ...(f.itvInfo || {}) };
  delete info.pendiente;
  if (info.cita && info.cita.fecha <= hoyISO()) delete info.cita;
  return vehiculos.guardar({ ...f, itv: prox, itvInfo: info });
}

/** Hoja principal: cómo está la ITV, la cita y el historial de inspecciones */
export function formItv() {
  ctx.hoy = ahora();
  const v = V(st.vid);
  if (!v) return;
  const l = legales(v).find(x => x.itv), pend = v.itvInfo?.pendiente, cita = v.itvInfo?.cita;
  const citaPasada = cita?.fecha && !citaItv(v, ctx.hoy);
  const hist = ctx.db.records.filter(r => r.vid === v.id && r.tareas.includes("ITV")).sort((a, b) => b.fecha.localeCompare(a.fecha) || (a.id < b.id ? 1 : -1));

  const estadoHtml = pend
    ? `<div class="itv-estado s-${l?.s || "warn"}"><span class="ico">${ic("check")}</span><div style="min-width:0"><b>ITV ${esc(pend.resultado)} el ${fmtD(pend.fecha)}</b>
        <div class="sub">${l && l.dRest < 0 ? `Se pasó el plazo para volver hace ${-l.dRest} días` : `Tienes hasta el ${fmtD(pend.limite)} para repararlo y volver`}</div>
        ${pend.resultado === "negativa" ? `<div class="sub">Con resultado negativo no puede circular salvo para ir al taller o a la ITV.</div>` : ""}
        ${pend.defectos ? `<div class="small itv-def">${esc(pend.defectos)}</div>` : ""}</div></div>`
    : `<div class="itv-estado s-${v.itv ? l.s : "none"}"><span class="ico">${ic("check")}</span><div><b>${v.itv ? `${days(v.itv) < 0 ? "Venció" : "Vence"} el ${fmtD(v.itv)}` : "Sin fecha de la próxima ITV"}</b>
        <div class="sub">${v.itv ? (days(v.itv) < 0 ? `Hace ${-days(v.itv)} días` : `Quedan ${days(v.itv)} días`) : "Apunta la fecha en «Editar vehículo» o al pasar la próxima"}</div></div></div>`;

  sheet(`${sheetHead("ITV de " + esc(v.nombre))}<div class="stack g14">
   ${estadoHtml}
   <form id="f-cita" class="card itv-card"><div class="row between"><h3>Cita</h3>${cita?.fecha && !citaPasada ? `<span class="tag t-info">Pedida</span>` : ""}</div>
    ${citaPasada ? `<p class="small muted">La cita del ${citaTxt(cita)} ya ha pasado. Apunta el resultado o pide otra.</p>` : `<p class="small muted">${cita?.fecha ? `Te aviso la víspera y el mismo día si tienes las notificaciones activadas.` : `Cuando pidas cita, apúntala aquí y te la recuerdo.`}</p>`}
    <div class="grid2"><label>Día<input id="c-f" type="date" value="${esc(cita?.fecha || "")}" required></label><label>Hora<input id="c-h" type="time" value="${esc(cita?.hora || "")}"></label></div>
    <label>Estación<input id="c-e" list="dl-itv" maxlength="120" autocomplete="off" value="${esc(cita?.estacion || "")}" placeholder="Ej. ITV Alcobendas">${listaEstaciones()}</label>
    <button class="btn soft" type="submit">${cita?.fecha ? "Guardar cambios de la cita" : "Guardar cita"}</button>
    ${cita?.fecha ? `<button class="btn soft" type="button" id="c-quitar">Quitar la cita</button>` : ""}
   </form>
   <button class="btn green con-ico" type="button" id="itv-res"><span class="ico-s">${ic("check")}</span>Apuntar el resultado de la ITV</button>
   <section><h3 style="margin:4px 4px 8px">Inspecciones anteriores</h3>
    ${hist.length ? `<div class="list">${hist.map(r => `<button class="li li-btn" data-itv-rec="${esc(r.id)}"><span class="ico">${ic("check")}</span><div style="min-width:0"><b class="b5 num">${fmtD(r.fecha)}</b>
      <div class="sub">${[r.taller && esc(r.taller), r.km != null && fmtKm(r.km), r.coste != null && eur(r.coste)].filter(Boolean).join(" · ") || "Sin más datos"}</div>
      ${r.itv?.defectos ? `<div class="small muted clamp2">${esc(r.itv.defectos)}</div>` : ""}</div>${r.itv ? tagRes(r.itv.resultado) : `<span class="tag t-info">ITV</span>`}</button>`).join("")}</div>`
      : `<p class="muted small" style="margin:0 4px">Aún no hay ninguna apuntada. Las que apuntes quedan en el libro de mantenimiento y en el historial para vender.</p>`}
   </section></div>`);

  $("#f-cita").onsubmit = unaVez(async () => {
    const nueva = { fecha: $("#c-f").value, hora: $("#c-h").value, estacion: $("#c-e").value.trim().slice(0, 120) };
    if (!nueva.fecha) { toast("Pon el día de la cita"); return; }
    const r = await guardando(async () => { const f = await vehiculos.obtener(v.id); return vehiculos.guardar({ ...f, itvInfo: { ...(f.itvInfo || {}), cita: nueva } }); });
    if (!r.ok) return;
    await pedirRender("silencioso"); toast(`Cita guardada: ${fmtD(nueva.fecha)}${nueva.hora ? " a las " + nueva.hora : ""}`); formItv();
  });
  const q = $("#c-quitar");
  if (q) confirmar(q, "Pulsa otra vez para quitar la cita", async () => {
    const r = await guardando(async () => { const f = await vehiculos.obtener(v.id); const { cita: _, ...resto } = f.itvInfo || {}; return vehiculos.guardar({ ...f, itvInfo: resto }); });
    if (!r.ok) return;
    await pedirRender("silencioso"); toast("Cita quitada"); formItv();
  });
  $("#itv-res").onclick = () => formItvResultado();
  $$("[data-itv-rec]").forEach(b => b.onclick = () => formItvResultado(ctx.db.records.find(r => r.id === b.dataset.itvRec)));
}

/** Hoja del resultado de una inspección (nueva, o editar una ya apuntada). `ya`: lo escrito antes en «Nuevo mantenimiento» */
export function formItvResultado(rec, vid, ya) {
  ctx.hoy = ahora();
  const v = V(rec?.vid || vid || st.vid);
  if (!v) return;
  const n = !rec, cita = v.itvInfo?.cita;
  const hoy = hoyISO();
  const fecha0 = rec?.fecha || (cita?.fecha && cita.fecha <= hoy ? cita.fecha : hoy);
  const res0 = rec?.itv?.resultado || "favorable";
  const segunda = n && !!v.itvInfo?.pendiente;
  sheet(`${sheetHead(n ? (segunda ? "Resultado de la segunda inspección" : "Resultado de la ITV") : "Editar ITV")}<form id="f-itv">
   <div><p class="small muted field-h">Resultado</p><div class="picks">${Object.entries(ITV_RESULTADOS).map(([k, t]) => `<input type="radio" name="itv-r" id="ir-${k}" value="${k}" ${k === res0 ? "checked" : ""}><label for="ir-${k}">${t}</label>`).join("")}</div></div>
   <div class="grid2"><label>Fecha<input id="i-f" type="date" value="${esc(fecha0)}" max="${esc(hoy)}" required></label>
    <label>Kilómetros<input id="i-k" inputmode="numeric" autocomplete="off" value="${rec?.km ?? ""}" placeholder="${n && kmEstimado(v) ? "≈ " + num(kmHoy(v)) : "Los del informe"}"></label></div>
   <div class="grid2"><label>Coste (€)<input id="i-c" inputmode="decimal" autocomplete="off" value="${rec?.coste != null ? String(rec.coste).replace(".", ",") : ""}" placeholder="0,00"></label>
    <label>Estación<input id="i-e" list="dl-itv" maxlength="120" autocomplete="off" value="${esc(rec?.taller ?? cita?.estacion ?? "")}" placeholder="Ej. ITV Alcobendas">${listaEstaciones()}</label></div>
   <label id="i-def-l">Defectos<textarea id="i-def" rows="3" maxlength="1500" placeholder="Copia los defectos del informe, p. ej. «Luz de matrícula fundida»">${esc(rec?.itv?.defectos || "")}</textarea></label>
   <div id="i-prox-box"><label>Próxima ITV<input id="i-prox" type="date" value="${esc(rec?.itv?.proxima || "")}"></label><p class="small muted" id="i-prox-h" style="margin-top:6px"></p></div>
   <p class="small muted" id="i-plazo"></p>
   <div><p class="small muted field-h">Informe o pegatina</p><div class="adj" id="i-adj"></div><input id="i-foto" type="file" accept="image/*" multiple class="so"></div>
   <label>Notas<textarea id="i-n" rows="2" maxlength="2000" placeholder="Lo que quieras recordar">${esc(rec?.notas || "")}</textarea></label>
   <button class="btn green" type="submit">${n ? "Guardar resultado" : "Guardar cambios"}</button>
   ${n ? "" : `<button class="btn danger" type="button" id="i-del">Eliminar esta ITV</button>`}</form>`);

  const res = () => $('input[name="itv-r"]:checked').value;
  let proxTocada = !n && !!rec?.itv?.proxima;
  const pinta = () => {
    const r = res(), f = $("#i-f").value || hoy, fav = r === "favorable";
    $("#i-def-l").hidden = fav && !$("#i-def").value;      // en una favorable se pueden apuntar defectos leves
    $("#i-prox-box").hidden = !fav;
    if (fav && !proxTocada) $("#i-prox").value = proximaItv(v, f);
    const m = mesesItv(v, f);
    $("#i-prox-h").textContent = m
      ? `Calculada para ${({ moto: "una moto", furgoneta: "una furgoneta" })[v.tipo] || "un turismo"} del ${v.anio}: cada ${m === 24 ? "2 años" : m === 12 ? "año" : "6 meses"}. Compárala con la del informe o la pegatina.`
      : "Sin el año del vehículo la calculo a un año. Compárala con la del informe o la pegatina.";
    $("#i-plazo").textContent = fav ? "" : `Tienes hasta el ${fmtD(plazoSegundaItv(f))} para repararlo y volver a pasarla.${r === "negativa" ? " Hasta entonces no puede circular salvo para ir al taller o a la ITV." : ""}`;
    $("#i-plazo").hidden = fav;
  };
  $$('input[name="itv-r"]').forEach(x => x.onchange = pinta);
  $("#i-f").addEventListener("change", pinta);
  $("#i-prox").addEventListener("input", () => { proxTocada = true; });
  ["#i-k", "#i-f"].forEach(s => $(s).addEventListener("input", () => delete $("#i-k").dataset.ok));
  if (ya) {
    if (ya.fecha && ya.fecha <= hoy) $("#i-f").value = ya.fecha;
    $("#i-k").value = ya.km; $("#i-c").value = ya.coste; $("#i-n").value = ya.notas;
    if (ya.taller) $("#i-e").value = ya.taller;
    marcarCambios();
  }
  pinta();

  const fotos = [...(rec?.fotos || ya?.fotos || [])], originales = new Set(rec?.fotos || []);
  adjuntos($("#i-adj"), $("#i-foto"), fotos, ({ quitada } = {}) => {
    if (quitada && !originales.has(quitada)) fotosApi.eliminar(quitada).catch(() => {});
    return true;
  });

  const del = $("#i-del");
  if (del) confirmar(del, "Pulsa otra vez para eliminar esta ITV", async () => {
    const x = await guardando(() => registros.eliminar(rec.id));
    if (!x.ok) return;
    await pedirRender("silencioso"); toast("ITV eliminada"); formItv();
  });

  $("#f-itv").onsubmit = unaVez(async e => {
    const r = res(), f = $("#i-f").value, fav = r === "favorable";
    if (!f) { toast("Pon la fecha de la inspección"); return; }
    if (f > hoy) { toast("La fecha no puede ser futura: para eso está la cita"); return; }
    const km = leerNumero($("#i-k").value), c = leerNumero($("#i-c").value, { decimal: true });
    if (Number.isNaN(km)) { toast("Escribe los kilómetros solo con números, por ejemplo 120.500"); $("#i-k").focus(); return; }
    if (Number.isNaN(c)) { toast("Escribe el coste como 45,50"); $("#i-c").focus(); return; }
    const defectos = $("#i-def").value.trim().slice(0, 1500), prox = fav ? $("#i-prox").value : "";
    if (fav && !prox) { toast("Pon la fecha de la próxima ITV"); $("#i-prox").focus(); return; }
    if (km != null) {
      const aviso = chequeoKm(v, f, km, rec);
      if (aviso && !$("#i-k").dataset.ok) { $("#i-k").dataset.ok = 1; toast(aviso + " Pulsa Guardar otra vez si es correcto."); $("#i-k").focus(); return; }
    }
    if (!await fotosListas($("#i-foto"), e.target.querySelector("[type=submit]"))) return;
    const desc = `ITV ${ITV_RESULTADOS[r].toLowerCase()}${segunda || rec?.desc?.includes("segunda") ? " (segunda inspección)" : ""}${defectos && !fav ? ": " + defectos : ""}`.slice(0, 1000);
    const data = {
      vid: v.id, fecha: f, km, coste: c, taller: $("#i-e").value.trim(), notas: $("#i-n").value.trim(), fotos: [...fotos],
      tareas: rec?.tareas?.includes("ITV") ? rec.tareas : ["ITV"], desc,
      itv: { resultado: r, defectos, ...(fav ? { proxima: prox } : {}) },
    };
    const x = await guardando(async () => {
      const g = await registros.guardar(n ? data : { ...rec, ...data });
      /* El vehículo solo cambia si esta es la inspección más reciente apuntada */
      const masNueva = !ctx.db.records.some(o => o.vid === v.id && o.id !== g.id && o.tareas.includes("ITV") && o.fecha > f);
      if (masNueva) {
        const fr = await vehiculos.obtener(v.id), info = { ...(fr.itvInfo || {}) };
        if (info.cita && (n || info.cita.fecha <= hoy)) delete info.cita;         // al apuntar un resultado, la cita ya se ha usado
        if (fav) delete info.pendiente;
        else info.pendiente = { resultado: r, fecha: f, limite: plazoSegundaItv(f), defectos, rid: g.id };
        await vehiculos.guardar({ ...fr, itv: fav ? prox : fr.itv, itvInfo: info });
      }
      return g;
    });
    if (!x.ok) return;
    await pedirRender("silencioso");
    toast(fav ? `ITV favorable. Próxima: ${fmtD(prox)}` : `Apuntada. Tienes hasta el ${fmtD(plazoSegundaItv(f))} para volver`);
    st.vid === v.id ? formItv() : closeSheet();
  });
}

/* Hoja: Nuevo mantenimiento / Editar registro (formMant). */
import * as registros from "../datos/registros.js";
import * as fotosApi from "../datos/fotos.js";
import { st, ctx, ahora } from "./estado.js";
import { $, $$, esc, leerNumero } from "./util.js";
import { ic } from "./iconos.js";
import { num, TIPOS, V, tiposDe, icTipo,kmEstimado, kmHoy, chequeoKm, hoyISO, talleres, fmtD, fmtKm } from "./puente.js";
import { sheet, sheetHead, closeSheet, confirmar, toast, unaVez } from "./capas.js";
import { guardando } from "./errores.js";
import { adjuntos } from "./adjuntos.js";
import { fotosListas } from "./elegir-foto.js";
import { proximaItvPropuesta, anotarItvFavorable, formItvResultado } from "./hoja-itv.js";
import { formVehiculo } from "./hoja-vehiculo.js";
import { go } from "./ruta.js";
import { pedirRender } from "./render.js";

/* Trabajos que se pueden marcar: los generales, los componentes propios del vehículo y,
   al editar, cualquier tarea antigua que ya no esté en la lista (para no perderla al guardar) */
function picks(vid, tareas) {
  const v = V(vid), ts = v ? tiposDe(v) : Object.keys(TIPOS);
  const todas = [...ts, ...tareas.filter(t => !ts.includes(t))];
  return todas.map((t, i) => `<input type="checkbox" id="tk${i}" value="${esc(t)}" ${tareas.includes(t) ? "checked" : ""}><label for="tk${i}"${TIPOS[t] ? "" : ' class="pick-propio"'}>${ic(icTipo(v, t), 1.9)}${esc(t)}</label>`).join("");
}

export function formMant(rec) {
  ctx.hoy = ahora();                       // fecha por defecto = hoy de verdad, no la del último repintado
  const db = ctx.db;
  if (!db.vehicles.length) { formVehiculo(); return; }
  const n = !rec;
  const vid = rec?.vid || (st.vid && V(st.vid) ? st.vid : db.vehicles[0].id);
  const r = rec || { fecha: hoyISO(), km: null, desc: "", tareas: ["Aceite y filtro"], coste: null, taller: "", notas: "" };
  const pista = x => `Mira el cuentakilómetros${kmEstimado(V(x)) ? `: hoy serían unos ${num(kmHoy(V(x)))} km` : ""}`;
  sheet(`${sheetHead(n ? "Nuevo mantenimiento" : "Editar registro")}
  <form id="f-mant">
   <label>Vehículo<select id="m-v">${db.vehicles.map(v => `<option value="${esc(v.id)}" ${v.id === vid ? "selected" : ""}>${esc(v.nombre)} · ${esc(v.matricula)}</option>`).join("")}</select></label>
   <div><p class="small muted field-h">¿Qué se ha hecho? Marca todo lo que aplique</p>
    <div class="picks" id="m-picks">${picks(vid, r.tareas)}</div></div>
   <div id="m-itv" class="itv-mas" hidden><label>Próxima ITV<input id="m-prox" type="date"></label>
    <p class="small muted">Compruébala con el informe o la pegatina: los avisos contarán desde ahí. ¿No la ha pasado? <button type="button" class="enlace" id="m-itv-no">Apunta el resultado aquí</button></p></div>
   <label>Descripción<input id="m-d" maxlength="1000" value="${esc(r.desc)}" placeholder="Ej. Aceite 5W30 y filtros"></label>
   <div class="grid2"><label>Fecha<input id="m-f" type="date" value="${esc(r.fecha)}" max="${esc(hoyISO())}" required></label>
   <label>Kilómetros<input id="m-k" inputmode="numeric" autocomplete="off" value="${r.km ?? ""}" placeholder="${n && kmEstimado(V(vid)) ? "≈ " + num(kmHoy(V(vid))) : "Si lo sabes"}"${n ? ' aria-describedby="m-k-h"' : ""}></label></div>
   ${n ? `<p class="small muted pista-k" id="m-k-h">${pista(vid)}</p>` : ""}
   <div class="grid2"><label>Coste (€)<input id="m-c" inputmode="decimal" autocomplete="off" value="${r.coste != null ? String(r.coste).replace(".", ",") : ""}" placeholder="0,00"></label><label>Taller<input id="m-w" list="dl-tal" autocomplete="off" maxlength="120" value="${esc(r.taller)}" placeholder="Ej. Norauto"><datalist id="dl-tal">${talleres().map(t => `<option value="${esc(t.nombre)}">`).join("")}</datalist></label></div>
   <label>Notas<textarea id="m-n" rows="2" maxlength="2000" placeholder="Referencias, garantía, próxima revisión…">${esc(r.notas)}</textarea></label>
   <div><p class="small muted field-h">Factura o ticket</p><div class="adj" id="m-adj"></div>
    <input id="m-foto" type="file" accept="image/*" multiple class="so"></div>
   <button class="btn green" type="submit">${n ? "Guardar mantenimiento" : "Guardar cambios"}</button>
   ${n ? "" : `<button class="btn danger" type="button" id="m-del">Eliminar registro</button>`}</form>`);
  $("#m-v").addEventListener("change", e => {          // los componentes propios cambian con el vehículo
    const marcadas = $$("#m-picks input:checked").map(i => i.value);
    $("#m-picks").innerHTML = picks(e.target.value, marcadas);
  });
  $("#m-v").onchange = e => { if (!n) return; const x = V(e.target.value); $("#m-k").placeholder = kmEstimado(x) ? "≈ " + num(kmHoy(x)) : "Si lo sabes"; $("#m-k-h").textContent = pista(x.id); };
  ["#m-k", "#m-f", "#m-v"].forEach(s => $(s).addEventListener("input", () => delete $("#m-k").dataset.ok));
  /* Al marcar ITV se pide la próxima fecha, para que los avisos cuenten desde la nueva. No sale si es una ITV antigua
     (hay otra posterior, o la próxima ya apuntada es más tarde) ni al editar un registro que ya la tenía. */
  let proxTocada = false;
  const pintaItv = () => {
    const marcada = $$("#m-picks input:checked").some(i => i.value === "ITV") && !r.tareas.includes("ITV");
    const prox = marcada && $("#m-f").value ? proximaItvPropuesta(V($("#m-v").value), $("#m-f").value) : null;
    $("#m-itv").hidden = !prox;
    if (prox && !proxTocada) $("#m-prox").value = prox;
  };
  $("#m-prox").addEventListener("input", () => { proxTocada = true; });
  $("#m-picks").addEventListener("change", pintaItv);
  $("#m-f").addEventListener("change", pintaItv);
  $("#m-v").addEventListener("change", () => { proxTocada = false; pintaItv(); });
  const fotos = [...(r.fotos || [])], originales = new Set(fotos);
  /* Pasa a la hoja de la ITV con lo que ya se haya escrito aquí */
  $("#m-itv-no").onclick = async e => {
    if (!await fotosListas($("#m-foto"), e.target)) return;
    formItvResultado(null, $("#m-v").value, { fecha: $("#m-f").value, km: $("#m-k").value, coste: $("#m-c").value, taller: $("#m-w").value, notas: $("#m-n").value, fotos });
  };
  /* Las fotos guardadas que se quiten desaparecen al guardar el registro (registros.guardar borra las que ya no cuelgan);
     las recién añadidas (provisionales) y quitadas antes de guardar se borran al momento. */
  adjuntos($("#m-adj"), $("#m-foto"), fotos, ({ quitada } = {}) => {
    if (quitada && !originales.has(quitada)) fotosApi.eliminar(quitada).catch(() => {});
    return true;
  });
  const del = $("#m-del");
  if (del) confirmar(del, "Pulsa otra vez para eliminarlo", async () => {
    const x = await guardando(() => registros.eliminar(rec.id));
    if (!x.ok) return;
    closeSheet(); pedirRender("silencioso"); toast(x.v != null ? `Registro eliminado. Los km vuelven a ${fmtKm(x.v)}` : "Registro eliminado");
  });
  $("#f-mant").onsubmit = unaVez(async e => {
    const tareas = $$(".picks input:checked").map(i => i.value);
    if (!tareas.length) { toast("Marca al menos un trabajo"); return; }
    ctx.hoy = ahora();
    if ($("#m-f").value > hoyISO()) { toast("La fecha no puede ser futura: apunta el trabajo cuando esté hecho"); $("#m-f").focus(); return; }
    const prox = $("#m-itv").hidden ? null : $("#m-prox").value;
    if (prox === "") { toast("Pon la fecha de la próxima ITV"); $("#m-prox").focus(); return; }
    const km = leerNumero($("#m-k").value), c = leerNumero($("#m-c").value, { decimal: true });
    if (Number.isNaN(km)) { toast("Escribe los kilómetros solo con números, por ejemplo 120.500"); $("#m-k").focus(); return; }
    if (Number.isNaN(c)) { toast("Escribe el coste como 45,50"); $("#m-c").focus(); return; }
    if (!await fotosListas($("#m-foto"), e.target.querySelector("[type=submit]"))) return;
    const data = { vid: $("#m-v").value, tareas, desc: $("#m-d").value.trim() || tareas.join(", "), fecha: $("#m-f").value, km, coste: c, taller: $("#m-w").value.trim(), notas: $("#m-n").value.trim(), fotos: [...fotos] };
    const v = V(data.vid);
    if (km != null) {
      const aviso = chequeoKm(v, data.fecha, km, rec);
      if (aviso && !$("#m-k").dataset.ok) { $("#m-k").dataset.ok = 1; toast(aviso + " Pulsa Guardar otra vez si es correcto."); $("#m-k").focus(); return; }
    }
    /* registros.guardar actualiza km/kmFecha del vehículo si la lectura es igual o más reciente que la última */
    const x = await guardando(async () => {
      const g = await registros.guardar(n ? data : { ...rec, ...data });
      if (prox) await anotarItvFavorable(data.vid, prox);
      return g;
    });
    if (!x.ok) return;
    closeSheet(); go("vehiculo", data.vid); toast((n ? "Mantenimiento guardado" : "Cambios guardados") + (prox ? `. Próxima ITV: ${fmtD(prox)}` : ""));
  });
}

/* Kilómetros: lectura desde la portada (guardarKm), hoja «Actualizar kilómetros» y «Recordármelo dentro de una semana». */
import * as vehiculos from "../datos/vehiculos.js";
import { isoDia } from "../dominio/formato.js";
import { st, ctx, ahora } from "./estado.js";
import { $, leerNumero } from "./util.js";
import { num, V, kmFecha, ritmo, kmHoy, kmEstimado, kmMes, fmtKm, fmtD, hoyISO, chequeoKm, kmPendientes } from "./puente.js";
import { sheet, sheetHead, closeSheet, toast } from "./capas.js";
import { guardando } from "./errores.js";
import { pedirRender } from "./render.js";

/** Guarda una lectura de km de hoy. Si no encaja, avisa y pide pulsar otra vez (marca ok en el elemento). */
export async function guardarKm(v, km, okEl) {
  ctx.hoy = ahora();                       // «hoy» al guardar, no el del último repintado (la app puede llevar días abierta)
  const hoy = hoyISO(), aviso = chequeoKm(v, hoy, km);
  if (aviso && !okEl.dataset.ok) { okEl.dataset.ok = 1; toast(aviso + " Pulsa Guardar otra vez si es correcto."); return false; }
  return (await guardando(() => vehiculos.guardarLecturaKm(v.id, { fecha: hoy, km }))).ok;
}

/** Km escritos en un campo («120.500» vale). null y aviso si está vacío o no se entiende. */
function kmDe(inp) {
  const k = leerNumero(inp.value);
  if (k == null || Number.isNaN(k)) { toast("Escribe los kilómetros solo con números, por ejemplo 120.500"); inp.focus(); return null; }
  return k;
}

/** Envío de la pregunta mensual de la portada */
export async function enviarKmMes(form) {
  const v = V(form.dataset.kmv), inp = form.querySelector("input");
  if (inp.value.trim() === "" || !v) return;
  const km = kmDe(inp);
  if (km == null) return;
  if (await guardarKm(v, km, inp)) { pedirRender("silencioso"); toast(`${v.nombre}: ${fmtKm(km)} guardados`); }
}

export async function posponerKm() {
  const x = new Date(ctx.hoy); x.setDate(x.getDate() + 7);
  const r = await guardando(() => vehiculos.posponerPreguntaKm(kmPendientes().map(v => v.id), isoDia(x)));
  if (!r.ok) return;
  pedirRender("silencioso");
  toast("Te lo volveré a preguntar en una semana");
}

export function formKm() {
  ctx.hoy = ahora();
  const v = V(st.vid);
  if (!v) return;
  const f = kmFecha(v), r = ritmo(v), est = kmHoy(v);
  sheet(`${sheetHead("Actualizar kilómetros")}<form id="f-km">
  <div class="kmbox">
   <div><span class="muted small">Última lectura</span><b class="num">${fmtKm(v.km)}</b><span class="muted small num">${f ? fmtD(f) : "Sin fecha"}</span></div>
   <div><span class="muted small">Estimado hoy</span><b class="num">${kmEstimado(v) ? "≈ " : ""}${fmtKm(est)}</b><span class="muted small num">${r.real ? `${num(kmMes(v))} km/mes` : "Ritmo sin calcular"}</span></div>
  </div>
  <p class="small muted">${r.real ? `Ritmo calculado con ${r.n} lecturas de los últimos 3 años. Cuantas más veces apuntes los km, más fino será el aviso.` : "Aún no hay lecturas recientes suficientes, así que no se estiman los km de hoy. Apunta los km ahora y otra vez dentro de unas semanas para calcular tu ritmo."}</p>
  <label>Kilómetros que marca ahora el cuentakilómetros<input id="k-v" inputmode="numeric" autocomplete="off" placeholder="${kmEstimado(v) ? "≈ " : ""}${num(est)}" required></label>
  <button class="btn green" type="submit">Guardar lectura</button></form>`);
  $("#k-v").oninput = () => delete $("#k-v").dataset.ok;
  $("#f-km").onsubmit = async e => {
    e.preventDefault();
    const km = kmDe($("#k-v"));
    if (km == null || !await guardarKm(v, km, $("#k-v"))) return;
    closeSheet(); pedirRender("silencioso"); toast("Kilómetros actualizados");
  };
}

/* Hoja «Historial para vender» y generación del PDF (jsPDF 2.5.1 + jspdf-autotable 3.8.2, de app/vendor/, bajo demanda).
   Mismo diseño de PDF que el prototipo (L1086-1110). Colores = tokens --pdf-* en RGB. */
import { ctx, st } from "./estado.js";
import { $, esc } from "./util.js";
import { num, V, partesVehiculo, fmtKm, fmtD, fmtDate, eur, coste, kmFecha, hoyISO } from "./puente.js";
import { sheet, sheetHead, toast } from "./capas.js";
import { guardarArchivo } from "./archivos.js";

let _pdf = null;
function cargarPDF() {
  const js = src => new Promise((ok, ko) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = ko; document.head.append(s); });
  const url = f => new URL("../../vendor/" + f, import.meta.url).href;
  return _pdf ||= js(url("jspdf-2.5.1.umd.min.js"))
    .then(() => js(url("jspdf-autotable-3.8.2.min.js")))
    .then(() => window.jspdf.jsPDF)
    .catch(e => { _pdf = null; throw e; });
}

export function formHistorial() {
  const v = V(st.vid);
  if (!v) return;
  const recs = ctx.db.records.filter(r => r.vid === v.id && !r.tareas.includes("Compra"));
  cargarPDF().catch(() => {});
  sheet(`${sheetHead("Historial para vender")}<form id="f-hist" data-libre>
   <p class="small muted">Un PDF con ${recs.length === 1 ? "el único trabajo" : `los ${num(recs.length)} trabajos`} de ${esc(v.nombre)}, del más reciente al más antiguo, con fecha, km y taller. No incluye la póliza ni las fotos.</p>
   <label class="check"><input type="checkbox" id="h-c"><span>Incluir lo que costó cada trabajo</span></label>
   <label class="check"><input type="checkbox" id="h-v" ${v.bastidor ? "checked" : "disabled"}><span>Incluir el nº de bastidor${v.bastidor ? "" : " (no lo has rellenado)"}</span></label>
   <button class="btn green" type="submit" ${recs.length ? "" : "disabled"}>Crear PDF</button></form>`);
  $("#f-hist").onsubmit = async e => {
    e.preventDefault();
    const b = e.submitter || $("#f-hist .btn");
    b.disabled = true; b.textContent = "Creando PDF…";
    try {
      const blob = await crearHistorial(v, { costes: $("#h-c").checked, vin: $("#h-v").checked });
      /* historial_<vehículo sin prefijo>_AAAA-MM-DD.pdf */
      const nombre = `historial_${String(v.id).replace(/^veh-/, "")}_${hoyISO()}.pdf`;
      await guardarArchivo(nombre, blob, "PDF guardado", { compartir: true });
    } catch (_) { toast("No se ha podido crear el PDF"); }
    b.disabled = false; b.textContent = "Crear PDF";
  };
}

async function crearHistorial(v, { costes, vin }) {
  const jsPDF = await cargarPDF(), doc = new jsPDF({ unit: "mm", format: "a4" });
  const t = s => String(s ?? "").replace(/[  ]/g, " ");
  const recs = ctx.db.records.filter(r => r.vid === v.id && !r.tareas.includes("Compra")).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const W = 210, M = 16; let y = 24;
  doc.setFont("helvetica", "bold"); doc.setFontSize(20); doc.setTextColor(30, 34, 40); doc.text("Historial de mantenimiento", M, y);
  y += 9; doc.setFontSize(13); doc.text(t([v.nombre, partesVehiculo(v).version].filter(Boolean).join(" · ")), M, y);
  y += 4; doc.setDrawColor(220, 224, 228); doc.line(M, y, W - M, y);
  const fk = kmFecha(v);
  const datos = [["Matrícula", v.matricula], vin && v.bastidor && ["Nº de bastidor", v.bastidor], v.anio && ["Año", v.anio], v.combustible && ["Combustible", v.combustible],
    ["Kilómetros", t(fmtKm(v.km)) + (fk ? ` (lectura del ${t(fmtD(fk))})` : "")], ["Trabajos registrados", recs.length ? `${recs.length}, entre ${recs.at(-1).fecha.slice(0, 4)} y ${recs[0].fecha.slice(0, 4)}` : "0"],
    costes && ["Invertido en mantenimiento", t(eur(recs.reduce((a, r) => a + coste(r), 0), 0))]].filter(Boolean);
  doc.setFontSize(10); y += 8;
  datos.forEach(([k, val]) => { doc.setFont("helvetica", "normal"); doc.setTextColor(110, 116, 124); doc.text(k, M, y); doc.setFont("helvetica", "bold"); doc.setTextColor(30, 34, 40); doc.text(t(val), M + 52, y); y += 6; });
  const head = [["Fecha", "Km", "Trabajo realizado", "Taller", ...(costes ? ["Coste"] : [])]];
  const body = recs.map(r => [t(fmtD(r.fecha)), r.km != null ? t(num(r.km)) : "—", t(r.desc) + (r.notas ? "\n" + t(r.notas) : ""), t(r.taller) || "—", ...(costes ? [r.coste != null ? t(eur(r.coste)) : "—"] : [])]);
  doc.autoTable({
    startY: y + 4, head, body, margin: { left: M, right: M, bottom: 20 }, theme: "grid",
    styles: { font: "helvetica", fontSize: 9, cellPadding: 2.6, textColor: [30, 34, 40], lineColor: [226, 229, 233], lineWidth: .2, valign: "top" },
    headStyles: { fillColor: [47, 107, 79], textColor: 255, fontStyle: "bold" }, alternateRowStyles: { fillColor: [247, 248, 249] },
    columnStyles: { 0: { cellWidth: 24 }, 1: { cellWidth: 18, halign: "right" }, 3: { cellWidth: 30 }, ...(costes ? { 4: { cellWidth: 20, halign: "right" } } : {}) },
    didDrawPage: () => {
      doc.setFontSize(8); doc.setFont("helvetica", "normal"); doc.setTextColor(140, 146, 154);
      doc.text(t(`Datos registrados por el propietario en Taller de Bolsillo · ${fmtDate(new Date())}`), M, 287);
      doc.text(`Página ${doc.getNumberOfPages()}`, W - M, 287, { align: "right" });
    }
  });
  return doc.output("blob");
}

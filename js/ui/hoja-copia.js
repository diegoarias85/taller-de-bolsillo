/* Copia de seguridad: guardar en un archivo y hoja «Restaurar copia». */
import * as copia from "../datos/copia.js";
import { st } from "./estado.js";
import { $, esc } from "./util.js";
import { plural, fmtD } from "./puente.js";
import { sheet, sheetHead, closeSheet, confirmar, toast } from "./capas.js";
import { guardando, msgError } from "./errores.js";
import { guardarArchivo } from "./archivos.js";
import { pedirRender } from "./render.js";
import { go } from "./ruta.js";
import { invalidarUrls } from "./fotos-ui.js";
import { estadoServidor } from "./servidor-ui.js";
import { ctx } from "./estado.js";

/** Fotos de facturas y papeles que conoce la app ahora (las de coche no cuentan: la copia las trae aparte) */
async function contarFotos() {
  const db = ctx.db;
  if (!db) return 0;
  const ids = new Set();
  db.records.forEach(r => (r.fotos || []).forEach(i => ids.add(i)));
  db.vehicles.forEach(v => Object.values(v.docs || {}).forEach(l => (l || []).forEach(i => ids.add(i))));
  return ids.size;
}

export async function exportar() {
  const r = await guardando(() => copia.exportar(), "No se ha podido guardar la copia aquí");
  if (!r.ok) return;
  const omitidas = r.v.omitidas ?? 0;
  const ok = await guardarArchivo(r.v.nombre, r.v.blob, "Copia guardada");
  if (ok) {
    pedirRender("silencioso");           // exportar() ya ha anotado la fecha de la última copia
    if (omitidas > 0) setTimeout(() => toast(`Copia guardada sin ${omitidas} ${omitidas === 1 ? "foto" : "fotos"} que aún no están en este móvil. Conéctate a casa y repite la copia`), 2600);
  }
}

export async function importar(file) {
  let leida;
  try { leida = await copia.leerCopia(file); }
  catch (e) { toast(msgError(e, "Ese archivo no es una copia de Taller de Bolsillo")); return; }
  const { resumen: rs, datos } = leida;
  const nombres = Array.isArray(rs.nombres) ? rs.nombres.join(", ") : (rs.nombres || "");
  const s = await estadoServidor();
  const servidor = !!s?.sesion;                 // solo afecta al servidor y a otros móviles si hay sesión iniciada
  /* A6: la copia trae menos fotos de las que se conocen aquí → al restaurar se borrarían (y en los demás móviles) */
  let fotosAhora = 0;
  try { fotosAhora = await contarFotos(); } catch (_) { /* sin dato */ }
  const fotosCopia = (rs.fotos || 0) + (rs.fotosPapeles || 0);
  const menos = fotosAhora > fotosCopia;
  sheet(`${sheetHead("Restaurar copia")}
   <div class="kmbox"><div><span class="muted small">Vehículos</span><b class="num">${rs.vehiculos}</b><span class="muted small">${esc(nombres)}</span></div>
    <div><span class="muted small">Registros</span><b class="num">${rs.registros}</b><span class="muted small">${rs.fotos ? plural(rs.fotos, "foto de facturas", "fotos de facturas") : "Sin fotos de facturas"}</span></div></div>
   <p class="small muted my-14">${rs.ultimaCopia ? `Copia del ${fmtD(rs.ultimaCopia)}. ` : ""}Los datos que tienes ahora en la app se sustituirán por los de la copia.${servidor ? " También cambiarán los datos de tu servidor de casa y los de tus otros móviles." : ""}</p>
   ${menos ? `<p class="small t-txt-bad mb-14">Ojo: ahora tienes ${fotosAhora} ${fotosAhora === 1 ? "foto" : "fotos"} de facturas y papeles y esta copia trae ${fotosCopia}. Las que no estén en la copia se perderán.</p>` : ""}
   <button class="btn green" type="button" id="imp-ok">Restaurar copia</button>`);
  confirmar($("#imp-ok"), "Pulsa otra vez para sustituir tus datos", async () => {
    const r = await guardando(() => copia.restaurar(datos));
    if (!r.ok) return;
    invalidarUrls();                              // las fotos pueden ser otras con los mismos ids
    closeSheet();
    st.filtro = "Todos"; st.modo = "anio";
    if (location.hash === "#/inicio") pedirRender("entrada"); else go("inicio");
    toast("Copia restaurada");
  });
}

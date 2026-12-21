/* Primer arranque sin datos: el tutorial y, al terminarlo o saltarlo, la hoja de bienvenida con los caminos para empezar. */
import * as copia from "../datos/copia.js";
import * as ajustes from "../datos/ajustes.js";
import { ctx } from "./estado.js";
import { ic } from "./iconos.js";
import { sheet, sheetHead, closeSheet, sheetAbierta, toast } from "./capas.js";
import { guardando } from "./errores.js";
import { importar } from "./hoja-copia.js";
import { formServidor } from "./hoja-servidor.js";
import { pedirRender } from "./render.js";
import { $ } from "./util.js";
import { estadoServidor } from "./servidor-ui.js";
import { invalidarUrls } from "./fotos-ui.js";
import { formVehiculo } from "./hoja-vehiculo.js";
import { hayDatosIniciales } from "../datos/copia.js";
import { PUBLICA } from "../config.js";
import { verTutorial } from "./tutorial.js";

/** Ajuste local (no se sincroniza): ya se enseñaron el tutorial y la bienvenida */
const CLAVE = "bienvenidaVista";

export async function mostrarBienvenidaSiToca() {
  if (!ctx.cargado || ctx.db.vehicles.length || ctx.db.records.length) return;
  let vista = false;
  try { vista = !!await ajustes.obtener(CLAVE); } catch (_) { /* si no se puede leer, se enseña */ }
  if (vista) return;
  /* Se apunta al terminar o saltar el tutorial: si se cierra la app a medias, la próxima vez vuelve a salir */
  verTutorial({ fin: "Entrar en la app", alCerrar: async () => {
    try { await ajustes.guardar(CLAVE, true); } catch (_) { /* no es crítico */ }
    if (!ctx.db.vehicles.length && !sheetAbierta()) formBienvenida();
  } });
}

export async function formBienvenida() {
  if (PUBLICA) { bienvenidaPublica(); return; }
  const s = await estadoServidor();
  const hayServidor = !!(s?.configurado || s?.sesion);
  sheet(`${sheetHead("Te damos la bienvenida")}
  <p class="small muted mb-6">Taller de Bolsillo guarda el mantenimiento de los vehículos de casa. Aún no hay datos: elige cómo empezar.</p>
  ${hayServidor ? `<p class="small t-txt-warn mb-10">Este móvil ya está conectado a un servidor. Lo más seguro es «Conectar con el servidor de casa»: cargar los datos del Excel podría sustituir los que ya tienes guardados allí.</p>` : ""}
  <div class="list">
   <label class="li carousel" for="bv-file"><span class="ico">${ic("upload")}</span>
    <span class="fila-txt"><b>Restaurar copia</b><span class="sub">Un archivo de copia del prototipo o de esta app</span></span><span class="muted">›</span></label>
   ${hayDatosIniciales() ? `<button class="li carousel" type="button" data-bv="excel"><span class="ico">${ic("doc")}</span>
    <span class="fila-txt"><b>Empezar con mis datos del Excel</b><span class="sub">Mazda CX-5, Kia Picanto y VW T3 con su historial</span></span><span class="muted">›</span></button>` : ""}
   <button class="li carousel" type="button" data-bv="servidor"><span class="ico">${ic("server")}</span>
    <span class="fila-txt"><b>Conectar con el servidor de casa</b><span class="sub">Recupera los datos que ya tienes guardados en casa</span></span><span class="muted">›</span></button>
  </div>
  <input id="bv-file" type="file" accept=".json,application/json" class="so">`);
  $("#bv-file").onchange = e => { const f = e.target.files[0]; e.target.value = ""; if (f) importar(f); };
  $('[data-bv="servidor"]').onclick = () => formServidor();
  const bx = $('[data-bv="excel"]');
  if (!bx) return;
  const cargarExcel = async () => {
    const r = await guardando(() => copia.cargarDatosIniciales());
    if (!r.ok) return;
    invalidarUrls();
    closeSheet(); pedirRender("entrada"); toast("Datos del Excel cargados");
  };
  if (hayServidor) {
    /* dos pasos: la primera pulsación avisa */
    bx.onclick = () => {
      if (bx.dataset.armed) { cargarExcel(); return; }
      bx.dataset.armed = 1;
      bx.querySelector(".sub").textContent = "Pulsa otra vez: puede sustituir los datos del servidor";
    };
  } else bx.onclick = cargarExcel;
}

/* Versión pública: sin servidor ni datos iniciales; empezar de cero o restaurar una copia propia */
function bienvenidaPublica() {
  sheet(`${sheetHead("Te damos la bienvenida")}
  <p class="small muted mb-6">Taller de Bolsillo guarda el mantenimiento de tus vehículos en este móvil, sin cuentas ni servidores. Haz de vez en cuando una copia de seguridad desde «Ajustes» para no perder nada.</p>
  <div class="list">
   <button class="li carousel" type="button" data-bv="nuevo"><span class="ico">${ic("plus")}</span>
    <span class="fila-txt"><b>Añadir un vehículo</b><span class="sub">Empieza desde cero con tu coche, moto o furgoneta</span></span><span class="muted">›</span></button>
   <label class="li carousel" for="bv-file"><span class="ico">${ic("upload")}</span>
    <span class="fila-txt"><b>Restaurar copia</b><span class="sub">Un archivo de copia guardado desde esta app</span></span><span class="muted">›</span></label>
  </div>
  <input id="bv-file" type="file" accept=".json,application/json" class="so">`);
  $("#bv-file").onchange = e => { const f = e.target.files[0]; e.target.value = ""; if (f) importar(f); };
  $('[data-bv="nuevo"]').onclick = () => formVehiculo();
}

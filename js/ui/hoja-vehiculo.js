/* Hojas: Nuevo / Editar vehículo (formVehiculo) y Foto del vehículo (formFoto). */
import * as vehiculos from "../datos/vehiculos.js";
import * as fotos from "../datos/fotos.js";
import { st } from "./estado.js";
import { $, $$, esc, leerNumero } from "./util.js";
import { ic } from "./iconos.js";
import { silueta } from "./silueta.js";
import { foto } from "./componentes.js";
import { U } from "./fotos-ui.js";
import { COLORS, V, partesVehiculo } from "./puente.js";
import { sheet, sheetHead, closeSheet, confirmar, toast, unaVez, marcarCambios } from "./capas.js";
import { guardando, TXT_SIN_ESPACIO } from "./errores.js";
import { go } from "./ruta.js";
import { pedirRender } from "./render.js";
import { rueda } from "./rueda-color.js";
import { botonesFoto, conCamara, preparando, fotosListas } from "./elegir-foto.js";

const msgFoto = e => e?.code === "sin-espacio" ? TXT_SIN_ESPACIO : "No se ha podido leer esa imagen";

export function formVehiculo(v) {
  const n = !v;
  v = v || { nombre: "", marca: "", modelo: "", version: "", anio: "", matricula: "", bastidor: "", combustible: "", km: 0, color: COLORS[1], tipo: "coche", itv: "", seguro: { cia: "", vence: "", poliza: "" }, neumatico: "", fotoId: null };
  const tmp = { fotoId: v.fotoId, url: U(v.fotoId), fotoRecorte: v.fotoRecorte, fotoPropia: v.fotoPropia, color: v.color, tipo: v.tipo, subida: null };
  const propio = !!v.color && !COLORS.includes(v.color);      // color elegido en la rueda
  const pv = partesVehiculo(v);
  sheet(`${sheetHead(n ? "Nuevo vehículo" : "Editar vehículo")}
  <form id="f-veh">
   <div class="drop"><div class="photo" id="pv-photo"></div>
    ${botonesFoto("fv-foto", "soft")}
    <input id="fv-foto" type="file" accept="image/*" class="so">
    <p class="muted small">Una foto tuya o una imagen del modelo. Las de fondo transparente (PNG) quedan mejor.</p></div>
   <div class="grid2"><label>Marca<input id="fv-ma" required maxlength="40" value="${esc(pv.marca)}" placeholder="Ej. Mazda" autocapitalize="words"></label><label>Modelo<input id="fv-m" maxlength="40" value="${esc(pv.modelo)}" placeholder="Ej. CX-5" autocapitalize="words"></label></div>
   <label>Versión<input id="fv-ve" maxlength="80" value="${esc(pv.version)}" placeholder="Ej. 2.2 Skyactiv-D 150 CV"></label>
   <div class="grid2"><label>Matrícula<input id="fv-p" required maxlength="20" value="${esc(v.matricula)}" placeholder="0000 XXX"></label><label>Año<input id="fv-a" type="number" inputmode="numeric" min="1900" max="2100" value="${esc(v.anio)}" placeholder="2018"></label></div>
   <label>Nº de bastidor (VIN)<input id="fv-vin" class="vin" value="${esc(v.bastidor)}" maxlength="17" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="17 caracteres, figura en el permiso de circulación"></label>
   <div class="grid2"><label>Tipo<select id="fv-t">${[["coche", "Turismo"], ["suv", "SUV / todoterreno"], ["furgoneta", "Furgoneta"], ["moto", "Moto"]].map(([k, l]) => `<option value="${esc(k)}" ${k === v.tipo ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
    <label>Combustible<select id="fv-c"><option value="">Sin indicar</option>${["Gasolina", "Diésel", "Híbrido", "Eléctrico", "GLP"].map(c => `<option ${c === v.combustible ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></label></div>
   <div class="grid2"><label>Kilómetros<input id="fv-k" inputmode="numeric" autocomplete="off" value="${esc(v.km || "")}" placeholder="Ej. 84.500"></label><label>Neumático<input id="fv-ne" maxlength="40" value="${esc(v.neumatico)}" placeholder="225/45 R17"></label></div>
   <div class="grid2"><label>Próxima ITV<input id="fv-i" type="date" value="${esc(v.itv || "")}"></label><label>Seguro vence<input id="fv-sv" type="date" value="${esc(v.seguro?.vence || "")}"></label></div>
   <div class="grid2"><label>Compañía de seguro<input id="fv-sc" maxlength="80" value="${esc(v.seguro?.cia)}" placeholder="Ej. Mapfre"></label><label>Nº de póliza<input id="fv-sp" class="vin" maxlength="40" value="${esc(v.seguro?.poliza)}" autocomplete="off" spellcheck="false" placeholder="Ej. 0123456789"></label></div>
   <div><p class="small muted field-h">Color (para la silueta si no hay foto)</p><div class="swatches">${COLORS.map((c, i) => `<input type="radio" name="col" id="col${i}" value="${esc(c)}" ${c === v.color ? "checked" : ""}><label for="col${i}" style="background:${esc(c)}" aria-label="${["Blanco", "Gris plata", "Gris oscuro", "Negro", "Rojo", "Azul", "Verde", "Amarillo mostaza"][i] || `Color ${i + 1}`}"></label>`).join("")}
    <input type="radio" name="col" id="col-x" value="${esc(propio ? v.color : "")}" ${propio ? "checked" : ""}><label for="col-x" class="sw-propio"><span class="sw-dot"${propio ? ` style="background:${esc(v.color)}"` : ""}></span>Elige tu color</label></div>
    <div id="fv-rueda" class="rueda-caja"${propio ? "" : " hidden"}></div></div>
   <button class="btn green" type="submit">${n ? "Añadir vehículo" : "Guardar cambios"}</button>
   ${n ? "" : `<button class="btn danger" type="button" id="fv-del">Eliminar vehículo</button>`}
  </form>`);
  const prev = () => { $("#pv-photo").innerHTML = tmp.url ? `<img src="${tmp.url}" alt="Vista previa" class="${tmp.fotoRecorte ? "cut" : ""}">` : silueta({ ...v, color: tmp.color, tipo: tmp.tipo }); };
  prev();
  conCamara($("#fv-foto"));
  $("#fv-foto").onchange = e => preparando($("#fv-foto"), ponerFoto(e.target.files[0]));
  async function ponerFoto(f) {
    if (!f) return;
    const caja = $("#pv-photo"), entrada = $("#fv-foto");
    caja.classList.add("preparando");
    try {
      const r = await fotos.desdeArchivo(f);
      if (tmp.subida) fotos.eliminar(tmp.subida).catch(() => {});      // la anterior elegida y no guardada
      tmp.subida = r.id; tmp.fotoId = r.id; tmp.url = await fotos.url(r.id); tmp.fotoRecorte = r.recorte; tmp.fotoPropia = true;
      prev();
    } catch (err) { entrada._fallo = true; toast(msgFoto(err)); }
    caja.classList.remove("preparando");
  }
  $("#fv-t").onchange = e => { tmp.tipo = e.target.value; prev(); };
  /* «Elige tu color»: abre la rueda; cada movimiento cambia el color de la silueta al momento */
  const radioX = $("#col-x"), caja = $("#fv-rueda");
  let ruedaLista = false;
  const abrirRueda = () => {
    caja.hidden = false;
    if (!ruedaLista) {
      ruedaLista = true;
      rueda(caja, radioX.value || tmp.color || "#3a6b8f", col => {
        radioX.value = col; radioX.checked = true; tmp.color = col;
        $(".sw-propio .sw-dot").style.background = col; prev(); marcarCambios();
      });
    }
  };
  if (propio) abrirRueda();
  $$('input[name="col"]').forEach(r => r.onchange = () => {
    if (r === radioX) { abrirRueda(); if (r.value) { tmp.color = r.value; prev(); } return; }
    caja.hidden = true; tmp.color = r.value; prev();
  });
  const del = $("#fv-del");
  if (del) confirmar(del, "Pulsa otra vez para eliminarlo con su historial", async () => {
    const r = await guardando(() => vehiculos.eliminar(v.id));
    if (!r.ok) return;
    closeSheet(); go("vehiculos"); toast("Vehículo eliminado");
  });
  $("#f-veh").onsubmit = unaVez(async e => {
    const kmN = leerNumero($("#fv-k").value) ?? 0;
    if (Number.isNaN(kmN)) { toast("Escribe los kilómetros solo con números, por ejemplo 120.500"); $("#fv-k").focus(); return; }
    if (!await fotosListas($("#fv-foto"), e.target.querySelector("[type=submit]"))) return;
    /* Si cambian los km, vehiculos.guardar anota la lectura de hoy (kmFecha y kmLog), como el prototipo */
    const campos = {
      marca: $("#fv-ma").value.trim(), modelo: $("#fv-m").value.trim(), version: $("#fv-ve").value.trim(),
      nombre: [$("#fv-ma").value.trim(), $("#fv-m").value.trim()].filter(Boolean).join(" ").slice(0, 80), matricula: $("#fv-p").value.trim().toUpperCase(),
      bastidor: $("#fv-vin").value.replace(/\s+/g, "").toUpperCase(), anio: $("#fv-a").value, tipo: tmp.tipo, combustible: $("#fv-c").value,
      km: kmN, neumatico: $("#fv-ne").value.trim(), itv: $("#fv-i").value, color: tmp.color
    };
    const segCampos = { cia: $("#fv-sc").value.trim(), poliza: $("#fv-sp").value.trim().toUpperCase(), vence: $("#fv-sv").value };
    const distinto = (a, b) => String(a ?? "") !== String(b ?? "");
    const r = await guardando(async () => {
      if (n) return vehiculos.guardar({ ...v, ...campos, seguro: segCampos, fotoId: tmp.fotoId, fotoRecorte: tmp.fotoRecorte, fotoPropia: tmp.fotoPropia || v.fotoPropia });
      /* Se parte de la fila actual (el sync pudo cambiarla con la hoja abierta) y solo se aplica lo que la persona ha tocado */
      const fresco = await vehiculos.obtener(v.id);
      const cambios = {};
      for (const k of Object.keys(campos)) if (distinto(campos[k], v[k])) cambios[k] = campos[k];
      const seg = {};
      for (const k of Object.keys(segCampos)) if (distinto(segCampos[k], v.seguro?.[k])) seg[k] = segCampos[k];
      if (Object.keys(seg).length) cambios.seguro = { ...(fresco.seguro || {}), ...seg };
      if (tmp.subida) Object.assign(cambios, { fotoId: tmp.fotoId, fotoRecorte: tmp.fotoRecorte, fotoPropia: true });
      return vehiculos.guardar({ ...fresco, ...cambios });      // adopta la foto nueva y borra la sustituida
    });
    if (!r.ok) return;
    closeSheet();
    go("vehiculo", r.v?.id || v.id);
    toast(n ? "Vehículo añadido" : "Cambios guardados");
  });
}

export function formFoto() {
  const v = V(st.vid);
  if (!v) return;
  sheet(`${sheetHead("Foto del vehículo")}<div class="drop"><div class="photo">${foto(v)}</div>
   ${botonesFoto("ff", "green")}
   <input id="ff" type="file" accept="image/*" class="so">
   <p class="muted small">Sube una foto tuya o una imagen descargada del modelo. Se guarda reducida para no ocupar espacio.</p>
   ${v.fotoId ? `<button class="btn soft" type="button" id="ff-quitar">Quitar foto y usar silueta</button>` : ""}</div>`);
  conCamara($("#ff"));
  $("#ff").onchange = async e => {
    const f = e.target.files[0];
    if (!f) return;
    let r;
    try { r = await fotos.desdeArchivo(f); } catch (err) { toast(msgFoto(err)); return; }
    const g = await guardando(async () => vehiculos.guardar({ ...await vehiculos.obtener(v.id), fotoId: r.id, fotoRecorte: r.recorte, fotoPropia: true }));
    if (!g.ok) { fotos.eliminar(r.id).catch(() => {}); return; }
    closeSheet(); pedirRender("silencioso"); toast("Foto actualizada");
  };
  const q = $("#ff-quitar");
  if (q) confirmar(q, "Pulsa otra vez para quitar la foto", async () => {
    const g = await guardando(async () => vehiculos.guardar({ ...await vehiculos.obtener(v.id), fotoId: null, fotoQuitada: true }));
    if (!g.ok) return;      // vehiculos.guardar borra la foto que ya no cuelga del vehículo
    closeSheet(); pedirRender("silencioso"); toast("Foto quitada");
  });
}

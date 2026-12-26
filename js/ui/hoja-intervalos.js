/* Hoja: Componentes e intervalos de mantenimiento de un vehículo.
   Arriba, los componentes propios de ese vehículo (bujías, alternador…), que se pueden añadir,
   cambiar y quitar; debajo, los trabajos generales con su intervalo.
   Todo se guarda en v.intervalos (ver dominio/calculos.js): {extra:true, km, m, ic, desde?} para los propios. */
import * as vehiculos from "../datos/vehiculos.js";
import { st, ctx } from "./estado.js";
import { $, $$, esc, leerNumero } from "./util.js";
import { ic } from "./iconos.js";
import { TIPOS, INTERVALABLES, V, cadaTxt, extrasDe, fmtD, num, hoyISO } from "./puente.js";
import { sheet, sheetHead, closeSheet, confirmar, toast, unaVez, marcarCambios } from "./capas.js";
import { guardando } from "./errores.js";
import { pedirRender } from "./render.js";

const ICONOS = { wrench: "Llave", bujia: "Bujía", motor: "Motor", correa: "Correa", aceite: "Aceite", drop: "Líquido",
  surtidor: "Combustible", wind: "Aire", ventilador: "Ventilador", brake: "Freno", tire: "Rueda", equilibrado: "Equilibrado",
  embrague: "Embrague", battery: "Batería", gear: "Engranaje", revision: "Revisión", check: "Visto", key: "Llave de contacto" };
/* Icono que se propone al escribir el nombre de un componente nuevo (hasta que se elija uno a mano) */
const PISTAS = [[/buj[ií]a|calentador/i, "bujia"], [/correa|cadena|distribuci/i, "correa"], [/aceite/i, "aceite"],
  [/embrague/i, "embrague"], [/bater[ií]a|alternador|arranque/i, "battery"], [/freno|pastilla|disco/i, "brake"],
  [/neum[aá]tico|rueda|amortiguador|r[oó]tula|silentblock|suspensi/i, "tire"], [/combustible|gasolina|di[eé]sel|inyector/i, "surtidor"],
  [/aire acondicionado|climatizaci|ventilador/i, "ventilador"], [/filtro|aire/i, "wind"],
  [/anticongelante|refrigerante|l[ií]quido|bomba de agua|escobilla/i, "drop"], [/motor|part[ií]culas|turbo/i, "motor"]];
const pista = nombre => PISTAS.find(([re]) => re.test(nombre))?.[1] || null;
const SUGERENCIAS = ["Bujías", "Alternador", "Amortiguadores", "Correa auxiliar", "Bomba de agua", "Anticongelante",
  "Aceite de caja de cambios", "Discos de freno", "Pastillas de freno", "Escobillas", "Líquido de dirección",
  "Recarga del aire acondicionado", "Cadena de distribución", "Kit de embrague", "Calentadores", "Filtro de partículas",
  "Silentblocks", "Rótulas", "Cadena y piñones", "Aceite de horquilla"];
let nuevos = 0;

/* Último registro del libro con ese trabajo (o null) */
const ultimoLibro = (v, t) => ctx.db.records.filter(r => r.vid === v.id && r.tareas.includes(t)).sort((a, b) => b.fecha.localeCompare(a.fecha))[0] || null;

function cajaExtra(v, t, o = {}) {
  const id = "x" + (nuevos++), nuevo = t == null, lib = nuevo ? null : ultimoLibro(v, t), icSel = o.ic || "wrench";
  return `<div class="intv intv-x" ${nuevo ? "data-nuevo" : `data-t="${esc(t)}"`}>
   <div class="intv-h"><span class="intv-ic">${ic(icSel)}</span>
    ${nuevo ? `<label class="intv-nom">Nombre<input data-k="nombre" list="dl-comp" maxlength="40" autocomplete="off" placeholder="Ej. Bujías" required></label>` : `<b>${esc(t)}</b>`}
    <button type="button" class="round sm intv-del" aria-label="Quitar ${nuevo ? "este componente" : esc(t)}">${ic("x", 1.9)}</button></div>
   <div class="ic-pick" role="radiogroup" aria-label="Icono">${Object.entries(ICONOS).map(([n, nom]) => `<input type="radio" name="ic-${id}" id="ic-${id}-${n}" value="${n}" ${n === icSel ? "checked" : ""}><label for="ic-${id}-${n}" aria-label="Icono ${nom}" title="${nom}">${ic(n)}</label>`).join("")}</div>
   <div class="grid2"><label>Cada (km)<input inputmode="numeric" autocomplete="off" data-k="km" value="${o.km || ""}" placeholder="—"></label>
    <label>o cada (meses)<input inputmode="numeric" autocomplete="off" data-k="m" value="${o.m || ""}" placeholder="—"></label></div>
   ${lib ? `<p class="small muted">Último cambio en el libro: ${fmtD(lib.fecha)}${lib.km != null ? " · " + num(lib.km) + " km" : ""}. Se cuenta desde ahí.</p>` : `<p class="small muted field-h">¿Cuándo se cambió por última vez? Si no lo sabes, déjalo vacío y apúntalo en el libro cuando lo cambies.</p>
   <div class="grid2"><label>Fecha<input type="date" data-k="dfecha" max="${hoyISO()}" value="${esc(o.desde?.fecha || "")}"></label>
    <label>Kilómetros<input inputmode="numeric" autocomplete="off" data-k="dkm" value="${o.desde?.km ?? ""}" placeholder="Si lo sabes"></label></div>`}
  </div>`;
}

function activarExtra(box) {
  let aMano = false;
  const poner = n => { const r = box.querySelector(`.ic-pick input[value="${n}"]`); if (r) r.checked = true; box.querySelector(".intv-ic").innerHTML = ic(n); };
  box.querySelectorAll(".ic-pick input").forEach(r => r.onchange = () => { aMano = true; poner(r.value); });
  const nom = box.querySelector('[data-k="nombre"]');
  if (nom) nom.addEventListener("input", () => { if (!aMano) poner(pista(nom.value) || "wrench"); });
  const del = box.querySelector(".intv-del");
  if (box.hasAttribute("data-nuevo")) del.onclick = () => box.remove();
  else confirmar(del, "Pulsa otra vez para quitarlo", () => { box.remove(); marcarCambios(); toast("Se quitará al guardar. Los registros del libro se conservan"); });
}

export function formIntervalos() {
  const v = V(st.vid);
  if (!v) return;
  const ov = v.intervalos || {};
  const usados = new Set(extrasDe(v).map(([t]) => t.toLowerCase()));
  sheet(`${sheetHead("Componentes de " + esc(v.nombre))}<form id="f-int" novalidate>
   <h3 class="intv-sec">Componentes propios</h3>
   <p class="small muted">Piezas de este vehículo que quieras vigilar y que no están en la lista general: bujías, alternador, amortiguadores… Te avisará igual que con el aceite.</p>
   <div class="stack g14" id="int-extras">${extrasDe(v).map(([t, o]) => cajaExtra(v, t, o)).join("")}</div>
   <button class="btn soft" type="button" id="int-add">+ Añadir componente</button>
   <datalist id="dl-comp">${SUGERENCIAS.filter(s => !usados.has(s.toLowerCase())).map(s => `<option value="${esc(s)}">`).join("")}</datalist>
   <h3 class="intv-sec">Trabajos generales</h3>
   <p class="small muted">Cada cuánto toca cada trabajo en este vehículo, lo que llegue antes. Deja un campo vacío si no cuenta (p. ej. el líquido de frenos solo por tiempo). Desmarca lo que no lleve tu vehículo.</p>
   ${INTERVALABLES.map(t => {
     const d = TIPOS[t], o = ov[t] || {}, on = !o.off, km = o.km ?? d.km, m = o.m ?? d.m;
     return `<div class="intv intv-g${on ? "" : " off"}" data-t="${esc(t)}">
     <div class="intv-h"><span class="intv-ic">${ic(d.ic)}</span><b>${esc(t)}</b>${o.km != null || o.m != null ? `<span class="tag t-info">Propio</span>` : ""}
      <label class="sw"><input type="checkbox" ${on ? "checked" : ""} aria-label="${esc(t)} aplica a este vehículo"><span></span></label></div>
     <div class="grid2"><label>Cada (km)<input inputmode="numeric" autocomplete="off" data-k="km" value="${km || ""}" placeholder="—" ${on ? "" : "disabled"}></label>
      <label>o cada (meses)<input inputmode="numeric" autocomplete="off" data-k="m" value="${m || ""}" placeholder="—" ${on ? "" : "disabled"}></label></div>
     <p class="small muted intv-def">General: ${cadaTxt({ km: d.km, m: d.m })}</p></div>`;
   }).join("")}
   <button class="btn green" type="submit">Guardar</button>
   <button class="btn soft" type="button" id="int-reset">Volver a los intervalos generales</button></form>`);
  $$("#f-int .intv-x").forEach(activarExtra);
  $("#int-add").onclick = () => {
    $("#int-extras").insertAdjacentHTML("beforeend", cajaExtra(v, null));
    const box = $("#int-extras").lastElementChild;
    activarExtra(box);
    box.querySelector('[data-k="nombre"]').focus();
  };
  $$("#f-int .intv-g").forEach(box => {
    const cb = box.querySelector(".sw input");
    cb.onchange = () => { box.classList.toggle("off", !cb.checked); box.querySelectorAll("input[data-k]").forEach(x => x.disabled = !cb.checked); };
  });
  /* Solo quita los cambios a los trabajos generales; los componentes propios se quedan */
  confirmar($("#int-reset"), "Pulsa otra vez para quitar los intervalos cambiados", async () => {
    const r = await guardando(async () => {
      const x = await vehiculos.obtener(v.id);
      const extras = Object.fromEntries(Object.entries(x.intervalos || {}).filter(([, o]) => o?.extra));
      return vehiculos.guardar({ ...x, intervalos: Object.keys(extras).length ? extras : null });
    });
    if (!r.ok) return;
    closeSheet(); pedirRender("silencioso"); toast("Intervalos generales restaurados");
  });
  $("#f-int").onsubmit = unaVez(async () => {
    const nuevo = {}, mal = (box, txt) => { toast(txt); box.scrollIntoView({ block: "center" }); };
    const vistos = new Set();
    for (const box of $$("#f-int .intv-x")) {
      const t = box.dataset.t ?? box.querySelector('[data-k="nombre"]').value.trim().replace(/\s+/g, " ");
      const q = k => box.querySelector(`[data-k="${k}"]`);
      if (!t) return mal(box, "Ponle nombre al componente");
      const tl = t.toLowerCase();
      if (Object.keys(TIPOS).some(x => x.toLowerCase() === tl)) return mal(box, `«${t}» ya está en los trabajos generales: cambia su intervalo abajo`);
      if (vistos.has(tl)) return mal(box, `«${t}» está repetido`);
      vistos.add(tl);
      const km = leerNumero(q("km").value) ?? 0, m = leerNumero(q("m").value) ?? 0;
      if (Number.isNaN(km) || Number.isNaN(m)) return mal(box, `${t}: escribe solo números, por ejemplo 60.000`);
      if (!km && !m) return mal(box, `${t}: pon cada cuántos km o meses toca`);
      const x = { extra: true, km, m, ic: box.querySelector(".ic-pick input:checked")?.value || "wrench" };
      if (q("dfecha")) {
        const df = q("dfecha").value, dk = leerNumero(q("dkm").value);
        if (Number.isNaN(dk)) return mal(box, `${t}: escribe los kilómetros solo con números`);
        if (df && df > hoyISO()) return mal(box, `${t}: la fecha del último cambio no puede ser futura`);
        if (dk != null && !df) return mal(box, `${t}: pon también la fecha del último cambio`);
        if (df) x.desde = { fecha: df, km: dk ?? null };
      } else if (ov[t]?.desde) x.desde = ov[t].desde;      // ya hay registros en el libro: se conserva lo que hubiera
      nuevo[t] = x;
    }
    for (const box of $$("#f-int .intv-g")) {
      const t = box.dataset.t, d = TIPOS[t], on = box.querySelector(".sw input").checked;
      if (!on) { nuevo[t] = { off: true }; continue; }
      const val = k => leerNumero(box.querySelector(`[data-k="${k}"]`).value) ?? 0;
      const km = val("km"), m = val("m");
      if (Number.isNaN(km) || Number.isNaN(m)) return mal(box, `${t}: escribe solo números, por ejemplo 15.000`);
      if (!km && !m) return mal(box, `${t}: pon km o meses, o desmárcalo`);
      if (km !== (d.km || 0) || m !== (d.m || 0)) nuevo[t] = { km, m };
    }
    if (JSON.stringify(nuevo).length > 4800) { toast("Demasiados componentes: quita alguno"); return; }
    const r = await guardando(async () => vehiculos.guardar({ ...await vehiculos.obtener(v.id), intervalos: Object.keys(nuevo).length ? nuevo : null }));
    if (!r.ok) return;
    closeSheet(); pedirRender("silencioso"); toast("Componentes guardados");
  });
}

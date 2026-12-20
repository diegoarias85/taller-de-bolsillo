/* Hoja: Nuevo / Editar taller. */
import * as talleresApi from "../datos/talleres.js";
import { $, esc } from "./util.js";
import { mismo } from "./puente.js";
import { sheet, sheetHead, closeSheet, confirmar, toast } from "./capas.js";
import { guardando } from "./errores.js";
import { pedirRender } from "./render.js";

export function formTaller(t) {
  const n = !t?.id;
  t = t || { nombre: "" };
  sheet(`${sheetHead(n ? "Nuevo taller" : "Editar taller")}<form id="f-tal">
   <label>Nombre<input id="t-n" required maxlength="120" value="${esc(t.nombre)}" placeholder="Ej. Norauto Alcalá"></label>
   <label>Teléfono<input id="t-t" type="tel" inputmode="tel" maxlength="40" value="${esc(t.tel)}" placeholder="600 000 000"></label>
   <label>Dirección<input id="t-d" maxlength="200" value="${esc(t.dir)}" placeholder="Calle, número y ciudad"></label>
   <label>Notas<textarea id="t-o" rows="2" maxlength="1000" placeholder="Horario, persona de contacto, qué hacen bien…">${esc(t.notas)}</textarea></label>
   <button class="btn green" type="submit">${n ? "Guardar taller" : "Guardar cambios"}</button>
   ${n ? "" : `<button class="btn danger" type="button" id="t-del">Eliminar contacto</button>`}</form>`);
  const del = $("#t-del");
  if (del) confirmar(del, "Pulsa otra vez para eliminarlo (los trabajos se conservan)", async () => {
    const r = await guardando(() => talleresApi.eliminar(t.id));
    if (!r.ok) return;
    closeSheet(); pedirRender("silencioso"); toast("Contacto eliminado");
  });
  $("#f-tal").onsubmit = async e => {
    e.preventDefault();
    const data = { nombre: $("#t-n").value.trim(), tel: $("#t-t").value.trim(), dir: $("#t-d").value.trim(), notas: $("#t-o").value.trim() };
    if (!data.nombre) return;
    const r = await guardando(async () => {
      await talleresApi.guardar(n ? data : { id: t.id, ...data });
      /* Si cambia el nombre, los trabajos que lo usaban pasan a llamarse igual */
      if (!mismo(data.nombre, t.nombre) && t.nombre) await talleresApi.renombrar(t.nombre, data.nombre);
    });
    if (!r.ok) return;
    closeSheet(); pedirRender("silencioso"); toast(n ? "Taller guardado" : "Cambios guardados");
  };
}

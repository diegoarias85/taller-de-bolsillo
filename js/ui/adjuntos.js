/* Miniaturas con añadir, ver y quitar (facturas y papeles).
   ids: lista de ids de fotos (se modifica). onChange({quitada?}) puede devolver false si no se pudo guardar. */
import * as fotos from "../datos/fotos.js";
import { ic } from "./iconos.js";
import { U, precargar } from "./fotos-ui.js";
import { visor, toast, marcarCambios } from "./capas.js";
import { TXT_SIN_ESPACIO } from "./errores.js";
import { HAY_CAMARA, conCamara, preparando } from "./elegir-foto.js";

export async function adjuntos(box, input, ids, onChange) {
  conCamara(input);
  let enCurso = 0;                     // fotos que se están preparando
  await precargar(ids);
  const pinta = () => {
    box.innerHTML = ids.map((id, i) => `<div class="adj-it"><button type="button" class="adj-ver" data-i="${i}" aria-label="Ver foto ${i + 1}"><img src="${U(id) || ""}" alt=""></button><button type="button" class="adj-x" data-x="${i}" aria-label="Quitar foto ${i + 1}">${ic("x", 2.4)}</button></div>`).join("")
      + `<div class="adj-add adj-prep" role="status">Preparando…</div>`.repeat(enCurso)
      + (HAY_CAMARA
        ? `<label class="adj-add" for="${input.id}-cam"><span class="ico-s w20">${ic("cam")}</span><span>Hacer foto</span></label><label class="adj-add" for="${input.id}"><span class="ico-s w20">${ic("imagen")}</span><span>Elegir foto</span></label>`
        : `<label class="adj-add" for="${input.id}"><span class="ico-s w20">${ic("cam")}</span><span>${ids.length ? "Otra" : "Añadir foto"}</span></label>`);
    box.querySelectorAll(".adj-ver").forEach(b => b.onclick = () => {
      const i = +b.dataset.i;
      const pares = ids.map((id, k) => [k, U(id)]).filter(p => p[1]);
      visor(pares.map(p => p[1]), Math.max(0, pares.findIndex(p => p[0] === i)));
    });
    box.querySelectorAll(".adj-x").forEach(b => b.onclick = async () => {
      /* Dos toques, como el resto de borrados (QA C2): el primero arma el botón 4 s */
      if (!b.dataset.armed) {
        b.dataset.armed = 1; b.setAttribute("aria-label", `Pulsa otra vez para quitar la foto ${+b.dataset.x + 1}`);
        toast("Pulsa otra vez la ✕ para quitar la foto");
        setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; b.setAttribute("aria-label", `Quitar foto ${+b.dataset.x + 1}`); } }, 4000);
        return;
      }
      const i = +b.dataset.x, [q] = ids.splice(i, 1);
      if (await onChange?.({ quitada: q }) === false) ids.splice(i, 0, q);
      if (input.form) marcarCambios();
      await precargar(ids);              // onChange puede haber cambiado los ids (fotos adoptadas)
      pinta();
    });
  };
  input.onchange = e => preparando(input, anadir(e.target));
  async function anadir(origen) {
    const nuevos = [], archivos = [...origen.files];
    origen.value = "";
    if (!archivos.length) return;
    enCurso += archivos.length; pinta();
    for (const f of archivos) {
      try { nuevos.push((await fotos.desdeArchivo(f, { max: 1600, documento: true })).id); }
      catch (err) { input._fallo = true; toast(err?.code === "sin-espacio" ? TXT_SIN_ESPACIO : "No se ha podido leer una de las imágenes"); }
    }
    if (nuevos.length) {
      await precargar(nuevos);
      const n0 = ids.length;
      ids.push(...nuevos);
      if (await onChange?.({ anadidas: nuevos }) === false) { ids.splice(n0); nuevos.forEach(id => fotos.eliminar(id).catch(() => {})); }
      await precargar(ids);              // si guardar() cambió los ids provisionales por los definitivos
    }
    enCurso -= archivos.length;
    pinta();
  }
  pinta();
}

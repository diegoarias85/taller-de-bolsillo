/* Hacer una foto o elegir una guardada.
   Un <input type=file accept="image/*"> abre en Android el selector de fotos de Google, que no ofrece la cámara. Por eso:
   - «Hacer foto» es un segundo input con capture, que abre la cámara directamente. Solo en pantallas táctiles.
   - «Elegir foto» admite en Android un tipo más: así se abre el selector general (galería, archivos del móvil…)
     en vez del de Google. Si se elige algo que no es una imagen, fotos.desdeArchivo lo rechaza y sale el aviso de siempre. */
import { ic } from "./iconos.js";

export const HAY_CAMARA = matchMedia("(any-pointer: coarse)").matches;
export const ACEPTA_FOTO = /Android/i.test(navigator.userAgent) ? "image/*,application/octet-stream" : "image/*";

/** Los dos botones (labels) para el input `id`; `clase` es la del principal. Después hay que llamar a conCamara(input). */
export const botonesFoto = (id, clase) => HAY_CAMARA
  ? `<div class="grid2 fotos-bot"><label class="btn ${clase} con-ico" for="${id}-cam"><span class="ico-s">${ic("cam")}</span>Hacer foto</label><label class="btn soft con-ico" for="${id}"><span class="ico-s">${ic("imagen")}</span>Elegir foto</label></div>`
  : `<label class="btn ${clase} con-ico" for="${id}"><span class="ico-s">${ic("cam")}</span>Elegir foto</label>`;

/** Añade junto a `input` el de la cámara (id «…-cam»), que usa su mismo onchange */
export function conCamara(input) {
  input.accept = ACEPTA_FOTO;
  if (!HAY_CAMARA) return;
  const cam = document.createElement("input");
  Object.assign(cam, { type: "file", accept: "image/*", id: input.id + "-cam", className: "so" });
  cam.setAttribute("capture", "environment");
  cam.onchange = e => input.onchange?.(e);
  input.before(cam);
}

/* Preparar una foto grande tarda unos segundos. Mientras tanto queda apuntado en el input, para que Guardar la espere. */
export function preparando(input, trabajo) {
  const p = Promise.allSettled([input._foto, trabajo]);
  input._foto = p;
  p.then(() => { if (input._foto === p) input._foto = null; });
  return trabajo;
}

/** Espera a las fotos que se estén preparando. Devuelve false si alguna ha fallado durante la espera (ya con su aviso)
    o si la hoja se ha cerrado: entonces no hay que guardar. */
export async function fotosListas(input, boton) {
  input._fallo = false;
  if (!input._foto) return true;
  const txt = boton.textContent;
  boton.textContent = "Preparando la foto…";
  while (input._foto) await input._foto;
  boton.textContent = txt;
  return input.isConnected && !input._fallo;
}

/* Piezas de marcado compartidas por varias vistas (mismas clases y textos que el prototipo). */
import { SL } from "../dominio/tipos.js";
import { esc } from "./util.js";
import { silueta } from "./silueta.js";
import { U } from "./fotos-ui.js";

export const tag = s => `<span class="tag t-${s}">${SL[s]}</span>`;

/** Foto del vehículo con recorte (sin caja) o silueta si no hay foto */
export const foto = v => {
  const u = U(v.fotoId);
  return u ? `<img src="${u}" alt="Foto de ${esc(v.nombre)}" class="${v.fotoRecorte ? "cut" : ""}">` : silueta(v);
};

export const thumb = v => {
  const u = U(v.fotoId);
  return `<span class="thumb">${u ? `<img src="${u}" alt="" class="${v.fotoRecorte ? "cut" : ""}">` : silueta(v, "")}</span>`;
};

/** Estado vacío ÚNICO de la app (QA ronda 2, C7): tarjeta centrada con título, texto y, si hay acción, botón verde.
    `accion` = [texto, data-act]. `tile` lo pinta sin tarjeta, para dentro de un tile o de otra tarjeta. */
export const vacio = (titulo, texto, accion, tile = false) =>
  `<${tile ? "div" : "section"} class="${tile ? "" : "card "}e-vacio"><h2>${titulo}</h2><p class="muted">${texto}</p>${accion ? `<button class="btn green" data-act="${accion[1]}">${accion[0]}</button>` : ""}</${tile ? "div" : "section"}>`;

/** Mini-barras de KPI (el retraso de cada barra va en línea, como el prototipo; la animación la decide data-motion) */
export const mini = (vals, hi, cls) => {
  const m = Math.max(1, ...vals);
  return `<div class="mini">${vals.map((v, i) => `<span class="${i === hi ? cls : ""}" style="height:${Math.max(12, v / m * 100)}%;animation-delay:${(.2 + i * .04).toFixed(2)}s"></span>`).join("")}</div>`;
};

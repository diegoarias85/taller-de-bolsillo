/* Silueta de estudio mientras no hay foto (geometría exacta del prototipo, L559-589).
   Las partes fijas usan los tokens --sil-*; la carrocería usa el color del vehículo. */
import { esc } from "./util.js";

export function silueta(v, cls = "ph") {
  const c = esc(v.color || "#c9ced6"), id = "g" + String(v.id || "x").replace(/[^a-z0-9-]/gi, "") + Math.random().toString(36).slice(2, 6);
  const defs = `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".2"/></linearGradient></defs>`;
  const wheel = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="var(--sil-tire)"/><circle cx="${x}" cy="${y}" r="${r * .55}" fill="var(--sil-rim)"/><circle cx="${x}" cy="${y}" r="${r * .18}" fill="var(--sil-hub)"/>`;
  const paint = p => `<path d="${p}" fill="${c}" stroke="rgba(0,0,0,.12)"/><path d="${p}" fill="url(#${id})"/>`;
  if (v.tipo === "moto") return `<svg class="${cls}" viewBox="0 0 320 170" aria-hidden="true">${defs}
   <ellipse cx="160" cy="156" rx="130" ry="8" fill="#000" opacity=".12"/>${wheel(72, 120, 36)}${wheel(250, 120, 36)}
   <path d="M72 120 112 70h40l30 30 68 20" fill="none" stroke="var(--sil-trim)" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><path d="M250 120 214 60" stroke="var(--sil-trim)" stroke-width="7" stroke-linecap="round"/>
   ${paint("M118 62c6-14 22-20 44-20h18c10 0 16 6 16 14v10h-78z")}<path d="M80 66h44l-4 8H86z" fill="var(--sil-frame)"/><circle cx="232" cy="58" r="8" fill="var(--sil-moto-lamp)" stroke="var(--sil-frame)" stroke-width="3"/></svg>`;
  if (v.tipo === "furgoneta") {
    const body = "M18 106 L18 44 C18 33 24 26 36 26 L262 26 C274 26 280 32 283 42 L292 78 C302 80 306 88 306 96 L306 108 C306 112 303 114 299 114 L284 114 A28 28 0 0 0 228 114 L106 114 A28 28 0 0 0 50 114 L24 114 C20 114 18 111 18 106 Z";
    return `<svg class="${cls}" viewBox="0 0 320 160" aria-hidden="true">${defs}<ellipse cx="164" cy="142" rx="142" ry="9" fill="#000" opacity=".13"/>
     ${paint(body)}<path d="M18 78 H292" stroke="rgba(0,0,0,.12)" stroke-width="2"/>
     <rect x="34" y="34" width="58" height="34" rx="6" fill="var(--sil-glass)"/><rect x="100" y="34" width="58" height="34" rx="6" fill="var(--sil-glass)"/><rect x="166" y="34" width="44" height="34" rx="6" fill="var(--sil-glass)"/>
     <path d="M222 34 L262 34 C270 34 274 37 276 44 L283 72 L222 72 Z" fill="var(--sil-glass)"/>
     <path d="M292 88h12" stroke="var(--sil-head-light)" stroke-width="5" stroke-linecap="round"/><path d="M20 88h6" stroke="var(--sil-tail-light)" stroke-width="5" stroke-linecap="round"/>
     ${wheel(78, 114, 24)}${wheel(256, 114, 24)}</svg>`;
  }
  const suv = v.tipo === "suv";
  const body = suv
    ? "M22 98 C22 82 30 74 46 72 L92 68 L118 32 C122 27 128 25 136 25 L228 25 C238 25 244 29 250 36 L278 68 L292 72 C302 74 306 82 306 94 L306 108 C306 112 303 114 299 114 L286 114 A30 30 0 0 0 226 114 L108 114 A30 30 0 0 0 48 114 L28 114 C24 114 22 111 22 107 Z"
    : "M18 100 C18 86 26 80 42 78 L92 72 L124 42 C128 38 136 34 146 34 L214 34 C228 34 236 38 246 48 L272 72 L294 78 C303 80 308 88 308 98 L308 106 C308 110 305 112 301 112 L284 112 A28 28 0 0 0 228 112 L104 112 A28 28 0 0 0 48 112 L24 112 C20 112 18 109 18 106 Z";
  const win = suv
    ? `<path d="M102 68 L124 36 C127 32 131 31 136 31 L176 31 L176 68 Z" fill="var(--sil-glass)"/><path d="M184 31 L226 31 C234 31 239 33 243 38 L268 68 L184 68 Z" fill="var(--sil-glass)"/>`
    : `<path d="M104 72 L130 46 C133 43 138 41 146 41 L178 41 L178 72 Z" fill="var(--sil-glass)"/><path d="M186 41 L214 41 C224 41 230 44 237 51 L258 72 L186 72 Z" fill="var(--sil-glass)"/>`;
  const wy = suv ? 114 : 112, wr = suv ? 26 : 24;
  return `<svg class="${cls}" viewBox="0 0 320 160" aria-hidden="true">${defs}<ellipse cx="164" cy="${wy + 28}" rx="140" ry="9" fill="#000" opacity=".13"/>
   ${paint(body)}${win}${suv ? '<path d="M128 22h96" stroke="var(--sil-trim)" stroke-width="4" stroke-linecap="round"/>' : ""}
   <path d="M292 82h12" stroke="var(--sil-head-light)" stroke-width="5" stroke-linecap="round"/><path d="M22 86h8" stroke="var(--sil-tail-light)" stroke-width="5" stroke-linecap="round"/>
   ${wheel(78, wy, wr)}${wheel(256, wy, wr)}</svg>`;
}

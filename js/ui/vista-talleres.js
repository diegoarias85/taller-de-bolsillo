/* Vista: Mis talleres (#/talleres). */
import { esc } from "./util.js";
import { ic } from "./iconos.js";
import { vacio } from "./componentes.js";
import { eur, fmtD, V, talleres } from "./puente.js";

export function vTalleres() {
  const ts = talleres();
  return `<header class="head"><button class="round" data-go="mas" aria-label="Volver a Ajustes">${ic("back", 1.9)}</button><div style="flex:1;min-width:0"><h1>Mis talleres</h1><p class="sub">Contactos y trabajos hechos en cada uno</p></div><button class="round" data-act="taller-nuevo" aria-label="Añadir taller">${ic("plus")}</button></header>
  ${ts.length ? ts.map(t => {
    const tel = String(t.tel || "").replace(/[^\d+]/g, "");
    const coches = [...new Set(t.rs.map(r => V(r.vid)?.nombre).filter(Boolean))];
    return `<section class="card taller">
    <div class="row between" style="gap:10px;align-items:flex-start"><div style="min-width:0"><h2>${esc(t.nombre)}</h2><p class="sub">${esc(t.dir || (t.id ? "Sin dirección" : "Del historial, sin datos de contacto"))}</p></div><button class="chip" data-taller="${esc(t.nombre)}">${t.id ? "Editar" : "Completar"}</button></div>
    <div class="tstats"><div><b class="num">${t.rs.length}</b><span>${t.rs.length === 1 ? "trabajo" : "trabajos"}</span></div><div><b class="num">${eur(t.gasto, 0)}</b><span>gastado</span></div><div><b class="num">${t.rs[0] ? fmtD(t.rs[0].fecha).replace(/ de /g, " ") : "—"}</b><span>último</span></div></div>
    ${coches.length ? `<p class="small muted" style="margin:10px 0 0">${coches.map(esc).join(" · ")}</p>` : ""}
    ${t.notas ? `<p class="small" style="margin:6px 0 0">${esc(t.notas)}</p>` : ""}
    ${tel || t.dir ? `<div class="row" style="gap:8px;margin-top:12px;flex-wrap:wrap">${tel ? `<a class="btn soft tbtn" href="tel:${tel}"><span class="ico-s w17">${ic("phone")}</span>Llamar</a>` : ""}${t.dir ? `<a class="btn soft tbtn" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(t.nombre + " " + t.dir)}"><span class="ico-s w17">${ic("pin")}</span>Cómo llegar</a>` : ""}</div>` : ""}
   </section>`;
  }).join("") : vacio("Aún no hay talleres", "Guarda tus talleres de confianza con su teléfono y dirección.", ["Añadir taller", "taller-nuevo"])}`;
}

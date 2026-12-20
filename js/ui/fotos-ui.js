/* Fotos en la interfaz. Las vistas se construyen en síncrono, pero fotos.url(id) es asíncrono:
   antes de pintar se resuelven las URLs necesarias (precargar) y las plantillas las leen con U(id).
   El pintado NUNCA espera a la red: solo se esperan unos ms a las fotos locales; si una foto hay que bajarla del
   servidor se sigue en segundo plano y, al llegar, se pide un repintado silencioso (alLlegarFoto). */
import * as fotos from "../datos/fotos.js";
import { ctx } from "./estado.js";

const TOPE_MS = 250;          // lo máximo que el pintado espera por una foto
const OLVIDO_MS = 60_000;     // una foto que falló no se vuelve a intentar durante este rato
const fallos = new Map();     // id -> hasta cuándo no reintentar
const enSegundoPlano = new Set();
let avisar = () => {};

/** main/render registra aquí cómo repintar cuando llega una foto de fuera */
export const alLlegarFoto = fn => { avisar = fn; };

/** URL ya resuelta de una foto (o null si no está) */
export const U = id => (id ? ctx.urls.get(id) || null : null);

/** Olvida las URLs resueltas (tras restaurar una copia o borrar fotos): se vuelven a pedir en el siguiente pintado */
export function invalidarUrls(id) {
  if (id) { ctx.urls.delete(id); fallos.delete(id); } else { ctx.urls.clear(); fallos.clear(); }
}

const espera = ms => new Promise(r => setTimeout(r, ms));

function resolver(id) {
  const p = (async () => {
    try {
      const u = await fotos.url(id, { red: false });
      if (u) ctx.urls.set(id, u); else fallos.set(id, Date.now() + OLVIDO_MS);
      return u;
    } catch (_) { fallos.set(id, Date.now() + OLVIDO_MS); return null; }
  })();
  return Promise.race([p, espera(TOPE_MS).then(() => "tarde")]).then(r => {
    if (r === "tarde" && !enSegundoPlano.has(id)) {
      enSegundoPlano.add(id);
      p.then(u => { enSegundoPlano.delete(id); if (u) avisar(); });
    }
  });
}

/** Resuelve (y deja en caché) las URLs de estos ids sin esperar a la red. Un fallo no rompe el pintado: saldrá la silueta. */
export async function precargar(ids) {
  const ahoraMs = Date.now();
  const pend = [...new Set(ids.filter(Boolean))].filter(id => !ctx.urls.has(id) && !enSegundoPlano.has(id) && !(fallos.get(id) > ahoraMs));
  await Promise.all(pend.map(resolver));
}

/** URLs de una lista de ids (para visor y adjuntos), en el mismo orden; descarta las que no existan.
    Aquí sí se espera a la descarga: el usuario ha pedido ver esa foto. */
export async function urlsDe(ids) {
  await Promise.all(ids.filter(id => id && !ctx.urls.has(id)).map(async id => {
    try { const u = await fotos.url(id); if (u) ctx.urls.set(id, u); } catch (_) { /* sin foto */ }
  }));
  return ids.map(id => ({ id, url: U(id) })).filter(x => x.url);
}

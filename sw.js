// Service worker de Taller de Bolsillo (módulo: se registra con {type:"module"}, alcance "./").
// - Precaché versionado de todo el «shell» (HTML, CSS, JS, fuentes, iconos, vendor, fotos iniciales).
// - Caché primero para el shell; NUNCA cachea /api/* ni /_/ (siempre a la red).
// - Mensajes: la página envía {tipo:"SKIP_WAITING"}; el SW avisa {tipo:"VERSION_NUEVA"} y {tipo:"NAVEGAR", hash}.
// - Eventos: install, activate, fetch, message, periodicsync ("revisar-avisos"), notificationclick, push (preparado).
//
// La lista PRECACHE y VERSION se regeneran con:  python app/tools/lista_precache.py
// (hay que ejecutarlo cada vez que se añada, quite o cambie un archivo de app/; la VERSION es un hash del contenido).
import { comprobarYNotificar, mostrarAviso } from "./js/notificaciones/index.js";

/* >>> PRECACHE (generado por tools/lista_precache.py: no editar a mano) */
const VERSION = "ea21474c7be9";
const NUMERO = "V017";
const PRECACHE = [
  "./",
  "./css/app.css",
  "./css/motion.css",
  "./css/tokens.css",
  "./fonts/InterTight-latin.woff2",
  "./fonts/OFL.txt",
  "./img/icono-192.png",
  "./img/icono-512.png",
  "./img/icono-maskable-512.png",
  "./img/icono.svg",
  "./index.html",
  "./js/config.js",
  "./js/datos/adaptador-pocketbase.js",
  "./js/datos/ajustes.js",
  "./js/datos/almacenamiento.js",
  "./js/datos/copia.js",
  "./js/datos/db.js",
  "./js/datos/eventos.js",
  "./js/datos/fotos.js",
  "./js/datos/ids.js",
  "./js/datos/instantanea.js",
  "./js/datos/limites.js",
  "./js/datos/registros.js",
  "./js/datos/sync.js",
  "./js/datos/talleres.js",
  "./js/datos/vehiculos.js",
  "./js/dominio/calculos.js",
  "./js/dominio/formato.js",
  "./js/dominio/tipos.js",
  "./js/main.js",
  "./js/notificaciones/index.js",
  "./js/notificaciones/push.js",
  "./js/ui/adjuntos.js",
  "./js/ui/archivos.js",
  "./js/ui/capas.js",
  "./js/ui/componentes.js",
  "./js/ui/elegir-foto.js",
  "./js/ui/errores.js",
  "./js/ui/estado.js",
  "./js/ui/fotos-ui.js",
  "./js/ui/hoja-bienvenida.js",
  "./js/ui/hoja-copia.js",
  "./js/ui/hoja-docs.js",
  "./js/ui/hoja-historial.js",
  "./js/ui/hoja-intervalos.js",
  "./js/ui/hoja-itv.js",
  "./js/ui/hoja-km.js",
  "./js/ui/hoja-mant.js",
  "./js/ui/hoja-servidor.js",
  "./js/ui/hoja-taller.js",
  "./js/ui/hoja-vehiculo.js",
  "./js/ui/iconos.js",
  "./js/ui/intro.js",
  "./js/ui/novedades.js",
  "./js/ui/opcionales.js",
  "./js/ui/puente.js",
  "./js/ui/render.js",
  "./js/ui/rueda-color.js",
  "./js/ui/ruta.js",
  "./js/ui/servidor-ui.js",
  "./js/ui/silueta.js",
  "./js/ui/tutorial.js",
  "./js/ui/util.js",
  "./js/ui/vista-ficha.js",
  "./js/ui/vista-gastos.js",
  "./js/ui/vista-mas.js",
  "./js/ui/vista-talleres.js",
  "./js/ui/vistas-inicio.js",
  "./manifest.webmanifest",
  "./novedades.json",
  "./vendor/jspdf-2.5.1.umd.min.js",
  "./vendor/jspdf-autotable-3.8.2.min.js",
];
/* <<< PRECACHE */

const PREFIJO = "taller-shell-";
const CACHE = PREFIJO + VERSION;
const raiz = self.registration.scope; // p. ej. https://servidor/ o http://localhost:8000/

const abs = (ruta) => new URL(ruta, raiz).href;

self.addEventListener("install", (e) => {
  e.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // cache:"reload" salta la caché HTTP del navegador para que el precaché sea la versión nueva de verdad
      // Si un archivo no se puede guardar, la instalación FALLA y el navegador conserva la versión anterior
      // (mejor que activar un shell incompleto). Se reintentará en la siguiente carga.
      await Promise.all(PRECACHE.map((r) => cache.add(new Request(abs(r), { cache: "reload" }))));
      // Si ya había una versión funcionando, avisar a la página para que ofrezca «Actualizar»
      if (self.registration.active) {
        const cs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        cs.forEach((c) => c.postMessage({ tipo: "VERSION_NUEVA" }));
      }
    })(),
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k.startsWith(PREFIJO) && k !== CACHE) await caches.delete(k);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (e) => {
  if (e.data?.tipo === "SKIP_WAITING") self.skipWaiting();
  if (e.data?.tipo === "VERSION?") e.ports?.[0]?.postMessage({ version: VERSION, numero: NUMERO });   // «Más» enseña la versión
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // otros orígenes (p. ej. «Cómo llegar»): red
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/_/")) return; // el servidor de casa: SIEMPRE red
  if (url.pathname.endsWith("/ca.crt") || url.pathname.includes("/tools/")) return; // certificado de la CA: nunca index.html
  if (req.headers.has("range")) return;
  // Novedades: primero la red, para que la versión instalada lea las de la versión nueva antes de aplicarla
  if (url.pathname.endsWith("/novedades.json")) {
    e.respondWith(fetch(req).catch(async () => (await (await caches.open(CACHE)).match(abs("./novedades.json"))) || Response.error()));
    return;
  }

  e.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const hit = (await cache.match(req, { ignoreSearch: true })) || (req.mode === "navigate" ? await cache.match(abs("./index.html")) : null);
      if (hit) return hit;
      try {
        return await fetch(req);
      } catch (err) {
        if (req.mode === "navigate") {
          const inicio = await cache.match(abs("./index.html"));
          if (inicio) return inicio;
        }
        throw err;
      }
    })(),
  );
});

/* ---------- Avisos ---------- */
self.addEventListener("periodicsync", (e) => {
  if (e.tag === "revisar-avisos") e.waitUntil(comprobarYNotificar("periodicsync").catch(() => {}));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const hash = e.notification.data?.url || "#/avisos";
  e.waitUntil(
    (async () => {
      const destino = abs("./") + hash;
      const cs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const c = cs.find((x) => x.url.startsWith(raiz)) || cs[0];
      if (c) {
        try {
          await c.focus();
          if ("navigate" in c) await c.navigate(destino);
        } catch (_) {
          /* navigate no está permitido: se avisa a la página */
        }
        c.postMessage({ tipo: "NAVEGAR", hash });
        return;
      }
      await self.clients.openWindow(destino);
    })(),
  );
});

/* Web Push (fase 2, aún sin servidor de push: ver notificaciones/push.js) */
self.addEventListener("push", (e) => {
  let datos = {};
  try {
    datos = e.data ? e.data.json() : {};
  } catch (_) {
    datos = { titulo: "Taller de Bolsillo", cuerpo: e.data ? e.data.text() : "" };
  }
  e.waitUntil(mostrarAviso({ titulo: datos.titulo || "Taller de Bolsillo", cuerpo: datos.cuerpo, tag: datos.tag, url: datos.url }));
});

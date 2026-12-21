/* Tutorial de bienvenida: tarjetas a pantalla completa que explican cómo empezar.
   - Sale solo en el primer inicio sin datos (hoja-bienvenida.js) y se repite desde Ajustes. Solo enseña:
     no lee ni escribe datos de la persona. Los dibujos usan ejemplos inventados.
   - Los botones y los puntos no se repintan entre pasos (el foco se queda donde está y los puntos se animan);
     cambian el dibujo y el texto, que es una zona aria-live para que el lector de pantalla lea cada paso.
   - Teclado: Tab, Intro, flechas ← → y Escape (salta). Táctil: también se desliza. Atrás de Android: salta. */
import { ic } from "./iconos.js";
import { silueta } from "./silueta.js";
import { panel, cerrarPanel } from "./capas.js";
import { PUBLICA } from "../config.js";

const COCHE = { id: "tuto", tipo: "suv", color: "#3a6b8f" };

const fila = (i, icono, t, s) => `<div class="li" style="--i:${i}"><span class="ico">${ic(icono)}</span><span class="fila-txt"><b>${t}</b><span class="sub">${s}</span></span></div>`;
const barra = (icono, t, resto, pc, c) => `<div><div class="row between small mb-6"><span class="row"><span class="ico-s muted">${ic(icono)}</span>${t}</span><span class="muted num">${resto}</span></div><div class="hbar"><i class="g-${c}" style="width:${pc}%">${pc}%</i></div></div>`;
const aviso = (i, icono, t, s, clase, etiqueta) => `<div class="card tuto-aviso" style="--i:${i}"><span class="ico">${ic(icono)}</span><span class="fila-txt"><b>${t}</b><span class="sub num">${s}</span></span><span class="tag t-${clase}">${etiqueta}</span></div>`;
const pick = (icono, t, on) => `<span class="tuto-pick${on ? " on" : ""}">${ic(icono, 1.9)}${t}</span>`;

/* t = título, p = texto, d = dibujo (decorativo: va con aria-hidden) */
const PASOS = [
  { t: "Tu garaje, en el bolsillo",
    p: "Apunta lo que le haces a tus vehículos y la app te avisa de lo próximo. Te enseño lo básico en un minuto.",
    d: () => `<div class="tuto-hola">${["aceite", "tire", "bell", "battery"].map((n, k) => `<span class="ico tuto-sat s${k}" style="--i:${k + 2}">${ic(n)}</span>`).join("")}<div class="tuto-coche">${silueta(COCHE)}</div></div>` },
  { t: "Añade tu vehículo",
    p: "Solo hacen falta la marca y la matrícula. Si pones también los kilómetros, la ITV y el seguro, los avisos serán más útiles.",
    d: () => `<div class="card"><div class="row between"><b class="gname">Tu coche</b><span class="plate">0000 XXX</span></div><div class="tuto-coche">${silueta(COCHE)}</div>
     <div class="tuto-datos">${[["Kilómetros", "84.500"], ["ITV", "12 mar"], ["Seguro", "3 sep"]].map(([k, v], i) => `<div style="--i:${i + 3}"><span>${k}</span><b class="num">${v}</b></div>`).join("")}</div></div>` },
  { t: "Apunta cada mantenimiento",
    p: "Pulsa el botón + y marca lo que se ha hecho. Puedes guardar la fecha, los kilómetros, el coste, el taller y la foto de la factura.",
    d: () => `<div class="card stack"><p class="small muted">¿Qué se ha hecho?</p><div class="picks">${pick("aceite", "Aceite y filtro", true)}${pick("brake", "Frenos")}${pick("tire", "Neumáticos")}${pick("battery", "Batería")}</div></div>
     <div class="tuto-dock" style="--i:2">${["home", "car", "plus", "bell", "gear"].map(n => n === "plus" ? `<span class="add">${ic(n, 2)}</span>` : `<span>${ic(n)}</span>`).join("")}</div>` },
  { t: "Deja que te avise",
    p: "Calcula lo siguiente por kilómetros o por tiempo, lo que llegue antes. Una vez al mes te preguntará los kilómetros para afinar.",
    d: () => aviso(0, "check", "ITV", "Venció hace 5 días", "bad", "Vencido") + aviso(1, "aceite", "Aceite y filtro", "Quedan 1.200 km", "warn", "Pronto") + aviso(2, "brake", "Frenos", "Quedan 28.000 km", "ok", "Al día") },
  { t: "Todo en su ficha",
    p: "Toca un vehículo para ver cuánto le queda a cada componente, sus papeles y su libro de mantenimiento. Si lo vendes, saca un PDF con el historial.",
    d: () => `<div class="card stack g14">${barra("brake", "Frenos", "quedan 28.000 km", 70, "ok")}${barra("tire", "Neumáticos", "quedan 17.000 km", 38, "info")}${barra("wind", "Filtro de aire", "quedan 4 meses", 17, "warn")}</div>
     <div class="grid2 tuto-duo" style="--i:2"><div class="tile"><span class="ico">${ic("doc")}</span><b>Papeles</b></div><div class="tile"><span class="ico">${ic("file")}</span><b>Historial en PDF</b></div></div>` },
  { t: "Guarda una copia",
    p: PUBLICA ? "Tus datos están solo en este móvil. En Ajustes puedes guardar una copia en un archivo: hazlo de vez en cuando para no perder nada."
      : "Tus datos se guardan en este móvil. En Ajustes puedes conectar tu servidor de casa y guardar una copia en un archivo.",
    d: () => `<div class="card"><div class="list">${fila(1, "save", "Guardar copia", "En un archivo tuyo")}${PUBLICA ? "" : fila(2, "server", "Servidor de casa", "Sincroniza tus móviles")}${fila(3, "bell", "Notificaciones", "Actívalas para no olvidar nada")}${fila(4, "chart", "Gastos y talleres", "Lo que llevas gastado y dónde")}</div></div>` }
];

const DESLIZAR_PX = 50;

/** Abre el tutorial. `fin` = texto del último botón; `alCerrar` se llama al terminarlo o saltarlo, ya sin él en pantalla. */
export function verTutorial({ fin = "Entendido", alCerrar } = {}) {
  let n = 0;
  const ultimo = PASOS.length - 1;
  const el = document.createElement("div");
  el.className = "tuto";
  el.setAttribute("aria-labelledby", "tuto-t");
  el.innerHTML = `<div class="tuto-top"><span class="small muted num" aria-hidden="true" data-cuenta></span><button class="chip" type="button" data-saltar>Saltar</button></div>
   <div class="tuto-cuerpo"><div class="tuto-dib" aria-hidden="true"></div><div class="tuto-txt" aria-live="polite" aria-atomic="true"></div></div>
   <div class="tuto-pie"><div class="tuto-puntos" aria-hidden="true">${PASOS.map(() => "<i></i>").join("")}</div>
    <div class="tuto-bot"><button class="btn soft" type="button" data-atras>Atrás</button><button class="btn green" type="button" data-sig></button></div></div>`;
  const q = s => el.querySelector(s);
  const atras = q("[data-atras]"), sig = q("[data-sig]"), saltar = q("[data-saltar]");

  const pintar = () => {
    const x = PASOS[n];
    q("[data-cuenta]").textContent = `${n + 1} de ${PASOS.length}`;
    q(".tuto-dib").innerHTML = x.d();
    q(".tuto-txt").innerHTML = `<h2 id="tuto-t" tabindex="-1"><span class="so">Paso ${n + 1} de ${PASOS.length}. </span>${x.t}</h2><p>${x.p}</p>`;
    q(".tuto-cuerpo").scrollTop = 0;
    el.querySelectorAll(".tuto-puntos i").forEach((p, i) => p.classList.toggle("on", i === n));
    sig.textContent = n === 0 ? "Empezar" : n === ultimo ? fin : "Siguiente";
    /* Si el botón enfocado desaparece en este paso, el foco pasa al principal */
    const foco = document.activeElement;
    atras.hidden = n === 0;
    saltar.hidden = n === ultimo;
    if (foco === atras && atras.hidden || foco === saltar && saltar.hidden) sig.focus({ preventScroll: true });
  };
  const mover = d => {
    if (n + d < 0 || n + d > ultimo) return;      // los gestos y las flechas no cierran: solo los botones
    n += d;
    pintar();
  };

  sig.onclick = () => (n === ultimo ? cerrarPanel() : mover(1));
  atras.onclick = () => mover(-1);
  saltar.onclick = () => cerrarPanel();
  el.addEventListener("keydown", e => {
    if (e.key === "ArrowRight") mover(1);
    else if (e.key === "ArrowLeft") mover(-1);
  });
  let toque = null;
  el.addEventListener("touchstart", e => { toque = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, { passive: true });
  el.addEventListener("touchend", e => {
    if (!toque) return;
    const dx = e.changedTouches[0].clientX - toque[0], dy = e.changedTouches[0].clientY - toque[1];
    toque = null;
    if (Math.abs(dx) > DESLIZAR_PX && Math.abs(dx) > 1.5 * Math.abs(dy)) mover(dx < 0 ? 1 : -1);
  }, { passive: true });

  pintar();
  panel(el, alCerrar);
  q("#tuto-t").focus({ preventScroll: true });
}

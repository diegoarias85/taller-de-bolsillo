/* Rueda de color, como la de las bombillas de colores: el ángulo da el tono, la distancia al centro la intensidad,
   y una barra debajo el brillo (para colores oscuros como un azul marino o un granate).
   rueda(contenedor, colorInicial, alCambiar) pinta la rueda y avisa con un "#rrggbb" cada vez que se mueve. */

const hex2 = n => Math.round(n).toString(16).padStart(2, "0");

export function hsvAHex(h, s, v) {
  const f = n => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return "#" + hex2(f(5) * 255) + hex2(f(3) * 255) + hex2(f(1) * 255);
}

export function hexAHsv(hex) {
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(hex || "");
  if (!m) return { h: 0, s: 0, v: 0.8 };
  let x = m[1];
  if (x.length === 3) x = x.split("").map(c => c + c).join("");
  const [r, g, b] = [0, 2, 4].map(i => parseInt(x.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: max ? d / max : 0, v: max };
}

export function rueda(cont, inicial, alCambiar) {
  const c = hexAHsv(inicial);
  cont.innerHTML = `<div class="rueda" role="slider" tabindex="0" aria-label="Tono e intensidad del color"><div class="rueda-osc"></div><span class="rueda-pomo"></span></div>
   <label class="rueda-brillo">Brillo<input type="range" min="5" max="100" step="1" aria-label="Brillo del color"></label>`;
  const disco = cont.querySelector(".rueda"), osc = cont.querySelector(".rueda-osc"), pomo = cont.querySelector(".rueda-pomo"), brillo = cont.querySelector("input");
  brillo.value = Math.round(c.v * 100);

  const pintar = (avisar = true) => {
    const col = hsvAHex(c.h, c.s, c.v), rad = c.h * Math.PI / 180;
    pomo.style.left = 50 + 50 * c.s * Math.sin(rad) + "%";
    pomo.style.top = 50 - 50 * c.s * Math.cos(rad) + "%";
    pomo.style.background = col;
    osc.style.opacity = String(1 - c.v);
    brillo.style.setProperty("--tope", hsvAHex(c.h, c.s, 1));
    disco.setAttribute("aria-valuetext", col);
    if (avisar) alCambiar(col);
  };

  const mover = e => {
    const r = disco.getBoundingClientRect(), R = r.width / 2;
    const dx = e.clientX - r.left - R, dy = e.clientY - r.top - R;
    c.h = (Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360;
    c.s = Math.min(1, Math.hypot(dx, dy) / R);
    pintar();
  };
  disco.addEventListener("pointerdown", e => { e.preventDefault(); disco.setPointerCapture(e.pointerId); mover(e); });
  disco.addEventListener("pointermove", e => { if (disco.hasPointerCapture(e.pointerId)) mover(e); });
  /* Con teclado: flechas izquierda/derecha cambian el tono; arriba/abajo, la intensidad */
  disco.addEventListener("keydown", e => {
    const paso = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, 0.05], ArrowDown: [0, -0.05] }[e.key];
    if (!paso) return;
    e.preventDefault();
    c.h = (c.h + paso[0] + 360) % 360; c.s = Math.max(0, Math.min(1, c.s + paso[1]));
    pintar();
  });
  brillo.addEventListener("input", () => { c.v = brillo.value / 100; pintar(); });
  pintar(false);
}

/* Hoja: Papeles del coche (fotos del permiso, la ficha técnica, el seguro...). */
import * as vehiculos from "../datos/vehiculos.js";
import { st } from "./estado.js";
import { $ } from "./util.js";
import { DOCS, V } from "./puente.js";
import { sheet, sheetHead, toast } from "./capas.js";
import { guardando } from "./errores.js";
import { adjuntos } from "./adjuntos.js";
import { pedirRender } from "./render.js";
import { PUBLICA } from "../config.js";

export async function formDocs(foco) {
  const v = V(st.vid);
  if (!v) return;
  const docs = {};
  DOCS.forEach(([k]) => { docs[k] = [...(v.docs?.[k] || [])]; });
  sheet(`${sheetHead("Papeles del coche")}<div class="stack g18">${DOCS.map(([k, l]) => `<div id="dw-${k}"><p class="small muted field-h">${l}</p><div class="adj" id="da-${k}"></div>
   <input id="df-${k}" type="file" accept="image/*" multiple class="so"></div>`).join("")}
   <p class="small muted">Haz las fotos con buena luz y sin reflejos. Se guardan en este dispositivo${PUBLICA ? "" : ", en tu servidor de casa si lo has conectado"} y en tus copias de seguridad.</p></div>`);
  /* Cada cambio se guarda al momento (como en el prototipo); la vista de detrás se actualiza en silencio.
     vehiculos.guardar da id definitivo a las fotos nuevas y borra las quitadas: se releen los ids del vehículo guardado. */
  const guardar = async ({ quitada, anadidas } = {}) => {
    const r = await guardando(async () => vehiculos.guardar({ ...await vehiculos.obtener(v.id), docs }));   // fila actual, no la de cuando se abrió la hoja
    if (!r.ok) return false;
    DOCS.forEach(([k]) => docs[k].splice(0, docs[k].length, ...(r.v.docs?.[k] || [])));
    pedirRender("silencioso");
    toast(quitada ? "Foto quitada" : anadidas?.length > 1 ? "Fotos guardadas" : "Foto guardada");   /* QA C6: mismo aviso que el resto de guardados */
    return true;
  };
  await Promise.all(DOCS.map(([k]) => adjuntos($("#da-" + k), $("#df-" + k), docs[k], guardar)));
  if (foco) $("#dw-" + foco)?.scrollIntoView({ block: "center" });
}

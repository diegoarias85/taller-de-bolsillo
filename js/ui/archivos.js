/* Guardar un archivo generado: descarga con un enlace o, si se pide y hay archivo compartible (móvil), menú de compartir. */
import { toast } from "./capas.js";

export async function guardarArchivo(nombre, blob, okMsg, { compartir = false } = {}) {
  try {
    if (compartir && matchMedia("(pointer:coarse)").matches && navigator.canShare && typeof File !== "undefined") {
      const file = new File([blob], nombre, { type: blob.type || "application/octet-stream" });
      if (navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], title: nombre }); toast(okMsg); return true; }
        catch (e) { if (e?.name === "AbortError") { toast("Descarga cancelada"); return false; } /* si falla compartir, se descarga */ }
      }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = nombre;
    document.body.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    toast(okMsg);
    return true;
  } catch (_) {
    toast("No se ha podido guardar el archivo aquí");
    return false;
  }
}

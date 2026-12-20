// IndexedDB de Taller de Bolsillo: base "taller-de-bolsillo", versión 1, con migraciones versionadas.
// Almacenes (los nombres coinciden con las colecciones de PocketBase, docs/direccion-creativa.md §10.8):
//   vehiculos · mantenimientos · lecturas_km · talleres · fotos (con el Blob) · ajustes (clave/valor, solo local)
// El módulo del frontend `registros.js` guarda en el almacén `mantenimientos` (equivalencia documentada).

export const NOMBRE_DB = "taller-de-bolsillo";
export const VERSION = 1;

/** Almacenes que se sincronizan, en el orden de subida (nada apunta a algo que el servidor aún no tiene) */
export const SINCRONIZABLES = ["talleres", "vehiculos", "mantenimientos", "lecturas_km", "fotos"];
export const ALMACENES = [...SINCRONIZABLES, "ajustes"];

/** Error de la capa de datos: `code` ∈ sin-espacio · copia-invalida · no-encontrado (+ imagen-invalida) */
export class ErrorDatos extends Error {
  constructor(code, mensaje) {
    super(mensaje || code);
    this.name = "ErrorDatos";
    this.code = code;
  }
}

/** Convierte errores de IndexedDB en errores con `code` */
export function convertir(e) {
  if (e && typeof e.code === "string" && e.name === "ErrorDatos") return e;
  const nombre = e?.name || e?.error?.name;
  if (nombre === "QuotaExceededError" || /quota/i.test(String(e?.message || ""))) {
    return new ErrorDatos("sin-espacio", "No queda espacio para guardar.");
  }
  return e instanceof Error ? e : new Error(String(e?.message || e || "Error de base de datos"));
}

/* Migraciones: se ejecutan en orden para pasar de oldVersion a VERSION. Nunca se editan las ya publicadas. */
const MIGRACIONES = {
  1(db) {
    const almacen = (nombre, indices = []) => {
      const s = db.createObjectStore(nombre, { keyPath: "id" });
      indices.forEach((k) => s.createIndex(k, k));
      s.createIndex("_sync", "_sync"); // cola de pendientes = filas con _sync = "pendiente"
      return s;
    };
    almacen("vehiculos");
    almacen("mantenimientos", ["vid"]);
    almacen("lecturas_km", ["vid"]);
    almacen("talleres");
    almacen("fotos", ["dueno"]);
    db.createObjectStore("ajustes", { keyPath: "clave" });
  },
};

let promesa = null;

/** Abre (una sola vez) la base de datos */
export function abrir() {
  if (!promesa) {
    promesa = new Promise((ok, ko) => {
      if (typeof indexedDB === "undefined") {
        promesa = null;
        ko(new Error("Este navegador no tiene IndexedDB"));
        return;
      }
      const r = indexedDB.open(NOMBRE_DB, VERSION);
      r.onupgradeneeded = (e) => {
        for (let v = e.oldVersion + 1; v <= (e.newVersion || VERSION); v++) MIGRACIONES[v]?.(r.result, r.transaction);
      };
      r.onsuccess = () => {
        const db = r.result;
        db.onversionchange = () => {
          db.close();
          promesa = null;
        };
        ok(db);
      };
      r.onerror = () => {
        promesa = null;
        ko(convertir(r.error));
      };
    });
  }
  return promesa;
}

/** IDBRequest -> Promise */
export const req = (r) =>
  new Promise((ok, ko) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });

/**
 * Ejecuta fn({almacén: IDBObjectStore, …}) dentro de una transacción y resuelve cuando se confirma.
 * Dentro de fn solo se puede esperar a peticiones de IndexedDB (nada de fetch ni timers): la
 * transacción se cerraría. Si fn lanza, se deshace todo (restauración atómica).
 */
export async function tx(nombres, modo, fn) {
  const db = await abrir();
  return new Promise((ok, ko) => {
    let t;
    try {
      t = db.transaction(nombres, modo);
    } catch (e) {
      ko(convertir(e));
      return;
    }
    const s = {};
    nombres.forEach((n) => (s[n] = t.objectStore(n)));
    let resultado, fallo = null;
    t.oncomplete = () => ok(resultado);
    t.onabort = () => ko(convertir(fallo || t.error));
    Promise.resolve()
      .then(() => fn(s))
      .then(
        (r) => {
          resultado = r;
        },
        (e) => {
          fallo = e;
          try {
            t.abort();
          } catch (_) {
            /* ya cerrada */
          }
        },
      );
  });
}

/* Atajos de una sola operación */
export const leer = (almacen, id) => tx([almacen], "readonly", (s) => req(s[almacen].get(id)));
export const todos = (almacen) => tx([almacen], "readonly", (s) => req(s[almacen].getAll()));
export const porIndice = (almacen, indice, valor) => tx([almacen], "readonly", (s) => req(s[almacen].index(indice).getAll(valor)));
export const escribir = (almacen, fila) => tx([almacen], "readwrite", (s) => req(s[almacen].put(fila)));

/** Campos que no deben salir de la capa de datos hacia la UI (el Blob de las fotos) */
export const sinBlob = (f) => {
  if (!f) return f;
  const { blob, ...resto } = f;
  return resto;
};

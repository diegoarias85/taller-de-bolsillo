/* Puente entre la interfaz y el dominio puro.
   El dominio recibe (db, ..., hoy); aquí se atan db y hoy del último render para que las vistas
   se lean igual que las funciones del prototipo: kmHoy(v), plan(v, tipo), avisos()... */
import * as C from "../dominio/calculos.js";
import * as F from "../dominio/formato.js";
import { TIPOS } from "../dominio/tipos.js";
import { ctx } from "./estado.js";

export { TIPOS };
export { INTERVALABLES, SL, COLORS, DOCS } from "../dominio/tipos.js";
export const { num, plural, fmtKm, eur, fmtD, fmtDate, tiempo, restoTxt, etaTxt, cadaTxt, d, addM, clamp } = F;
export const { cuenta, coste, intervalo, mismo, icR, gastoMes, gastoAnio, extrasDe, tiposDe, icTipo } = C;

const D = () => ctx.db, H = () => ctx.hoy;

export const V = id => D().vehicles.find(v => v.id === id);

/* Marca, modelo y versión de un vehículo. Desde la V012 se guardan por separado (marca, modelo, version) y
   el nombre es «Marca Modelo». En los vehículos de antes no hay `marca`: el nombre era «Marca Modelo» y en
   `modelo` estaba la versión (p. ej. nombre «Mazda CX-5», modelo «2.2 Skyactiv-D»). */
export function partesVehiculo(v) {
  if (!v) return { marca: "", modelo: "", version: "" };
  if (v.marca) return { marca: v.marca, modelo: v.modelo || "", version: v.version || "" };
  const [marca = "", ...resto] = String(v.nombre || "").trim().split(/\s+/);
  return { marca, modelo: resto.join(" "), version: v.modelo || "" };
}
export const days = s => F.dias(s, H());
export const hoyISO = () => F.hoyISO(H());

export const kmFecha = v => C.kmFecha(D(), v);
export const ritmo = v => C.ritmo(D(), v, H());
export const kmHoy = v => C.kmHoy(D(), v, H());
export const kmEstimado = v => C.kmEstimado(D(), v, H());
export const kmTxt = v => C.kmTxt(D(), v, H());
export const kmMes = v => C.kmMes(D(), v, H());
export const plan = (v, t) => C.plan(D(), v, t, H());
export const planes = v => C.planes(D(), v, H());
export const legales = v => C.legales(v, H());
export const salud = v => C.salud(D(), v, H());
export const estado = v => C.estado(D(), v, H());
export const avisos = () => C.avisos(D(), H());
export const proximo = () => C.proximo(D(), H());
export const ultimoTrabajo = () => C.ultimoTrabajo(D());
export const kmPendientes = () => C.kmPendientes(D(), H());
export const chequeoKm = (v, fecha, km, sinRec) => C.chequeoKm(D(), v, fecha, km, sinRec);
export const meses = n => C.meses(n, H());
export const gastoPorTipo = recs => C.gastoPorTipo(recs);
export const gastoPorVehiculo = () => C.gastoPorVehiculo(D());
export const talleres = () => C.talleresAgregado(D());

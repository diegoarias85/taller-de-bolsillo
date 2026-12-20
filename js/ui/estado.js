/* Estado compartido de la interfaz.
   - st: lo que muestra la vista (la ruta lo decide; filtro y modo son solo de Gastos).
   - ctx: la instantánea de datos (cargarTodo), la fecha «hoy» del último render y las URLs de fotos ya resueltas. */
export const st = { view: "inicio", vid: null, filtro: "Todos", modo: "anio" };

export const ctx = {
  db: { vehicles: [], records: [], talleres: [], ultimaCopia: null },
  hoy: ahora(),
  urls: new Map(),      // fotoId -> object URL
  cargado: false
};

/* «Hoy» a las 12:00 locales, como TODAY del prototipo, pero se recalcula en cada render */
export function ahora() {
  const x = new Date();
  x.setHours(12, 0, 0, 0);
  return x;
}

/* AAAA-MM-DD de un Date a mediodía, igual que TODAY.toISOString().slice(0,10) del prototipo */
export const iso = x => x.toISOString().slice(0, 10);

/* Ajustes de la versión de la app. Es el ÚNICO archivo que cambia entre las dos versiones:
     · la de casa (este archivo tal cual): datos iniciales del Excel y «Servidor de casa» con sincronización;
     · la pública (app/tools/publicar_github.py lo sobrescribe): arranca vacía, sin servidor ni sincronización;
       para no perder datos solo ofrece guardar y restaurar copias de seguridad.
   Lo nuevo que dependa del servidor de casa o de los datos de casa tiene que mirar PUBLICA y ocultarse. */

/** true en la versión pública */
export const PUBLICA = true;

/** Datos con los que se puede empezar en la bienvenida (relativo a la raíz de la app); null = sin datos iniciales */
export const SEMILLA = null;

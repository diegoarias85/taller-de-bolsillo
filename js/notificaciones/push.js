// Punto preparado para Web Push (fase 2). HOY NO HACE NADA: devuelve {disponible:false}.
//
// Qué faltaría para activarlo:
//  1. En el servidor: descomentar el contenedor `push` de server/docker-compose.yml (Node + `web-push`),
//     generar las claves VAPID (npx web-push generate-vapid-keys) y ponerlas en .env (nunca en el repositorio).
//     El contenedor leería de PocketBase los vehículos/registros, calcularía los mismos avisos que
//     notificaciones/index.js (el dominio es JS puro y se puede reutilizar) y enviaría el push.
//  2. Una colección `suscripciones_push` (usuario, dispositivo, endpoint, p256dh, auth) en una migración nueva.
//  3. En esta app: aquí, pedir `registration.pushManager.subscribe({userVisibleOnly:true, applicationServerKey})`
//     y mandar la suscripción a PocketBase. El service worker ya tiene el manejador `push` preparado,
//     que llama a mostrarAviso() (index.js).
//  4. El servidor necesita salida a Internet para hablar con el servicio push del navegador (FCM en Chrome).

/** @returns {Promise<{disponible:false}>} */
export async function suscribirPush() {
  return { disponible: false };
}

/** @returns {Promise<{disponible:false}>} */
export async function desuscribirPush() {
  return { disponible: false };
}

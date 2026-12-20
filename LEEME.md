# Taller de Bolsillo (versión pública)

Esta carpeta es la versión pública de Taller de Bolsillo, publicada en GitHub Pages para que cualquiera
pueda instalarla en el móvil. **Arranca vacía**: no trae coches, matrículas, historial ni fotos, ni
la opción «Servidor de casa». Todo lo que se apunta se guarda solo en el móvil de cada persona.

> No edites nada aquí a mano: esta carpeta se **regenera entera** desde `app/` con el script
> (solo se conservan `.git/` y este `LEEME.md`).

## Enlace para tus amigos

    https://diegoarias85.github.io/taller-de-bolsillo/

Al abrirlo en Chrome (Android) sale «Instalar aplicación» en el menú ⋮; en iPhone, Safari › Compartir ›
«Añadir a pantalla de inicio». Después funciona sin conexión.

Recuérdales que usen **Más › Guardar copia en un archivo** de vez en cuando: si borran los datos del
navegador o cambian de móvil, la copia es la única forma de recuperarlos.

## Publicar una versión nueva

Desde la carpeta del proyecto (`App - Mantenimientos de Vehículos`), en PowerShell:

    python app/tools/publicar_github.py

El script copia `app/` aquí, quita los datos de casa y todo rastro del servidor, regenera la lista
del service worker y **comprueba que no quede nada** (matrículas, direcciones, IPs…). Si algo no
encaja, para con un error y no deja nada a medias para subir.

Luego, para subirlo:

    cd "..\taller-publico"
    git add -A
    git commit -m "V00x"
    git push

GitHub Pages tarda uno o dos minutos en servir la versión nueva. En los móviles que ya la tienen
instalada aparece el aviso «Hay una versión nueva» y se actualiza al pulsarlo.

El número (V001, V002…) es el mismo que el de la versión de casa: sale de `app/tools/version.json`,
que solo cambia al publicar en el OMV con `lista_precache.py --publicar`. Si publicas aquí antes que
en casa, verás el número que tendrá la siguiente versión de casa.

## Primera vez (hecho el 20-12-2026)

1. Git y GitHub CLI instalados con winget; sesión iniciada con `gh auth login` (cuenta diegoarias85).
2. Repositorio: `gh repo create taller-de-bolsillo --public --source . --push`
3. Pages: Settings › Pages › Source «Deploy from a branch», rama `main`, carpeta `/ (root)`.

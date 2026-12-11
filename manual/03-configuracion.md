# Configuración

> Revisión del documento: **1** · Fecha: **2026-12-11** · Base de código: [`75674bb`](https://github.com/eusp/shiro-ags/commit/75674bbf8640012e302a74f383f1fe6d988e94a0)

Empieza por [Instalación](01-instalacion.md) si todavía no has ejecutado el shell. La configuración se reparte entre AGS, Hyprland y Shiro Theme.

## Qué archivo editar

| Quiero cambiar… | Dónde buscar |
|---|---|
| Colores y fondos del tema | Paletas JSON en `~/.config/shiro-theme/themes/` y fondos en `~/.config/shiro-theme/wallpapers/`. Consulta [Shiro Theme](https://github.com/eusp/shiro-theme). |
| Espaciado, tipografía o aspecto de un widget | SCSS de cada componente en [`styles/`](../styles/). [`style.scss`](../style.scss) define el orden de carga. |
| Contenido o conducta de un widget | [`widget/`](../widget/). Consulta el mapa de [Arquitectura](04-arquitectura.md). |
| Atajos y arranque automático | Configuración Lua de Hyprland. En Shiro los atajos están en `~/.config/hypr/conf/bindings.lua` y el inicio de AGS en `~/.config/hypr/hyprland.lua`. |
| Equipos para el audio remoto | `PC_HOST`, `LT_HOST` y sus direcciones en [`scripts/audio-route.sh`](../scripts/audio-route.sh). Es una función opcional que requiere configurar ambos extremos. |
| Historial, notas y aplicaciones ancladas | AGS los guarda en `~/.config/ags/state/` por defecto. Haz una copia si vas a migrar de equipo. |

Los cambios en TypeScript o SCSS entran al volver a iniciar AGS. Las opciones del selector de temas se aplican durante la sesión.

## Cambiar de tema

En el menú derecho, abre **Tema**, selecciona una paleta y elige el fondo estático o animado. AGS lee las paletas de Shiro Theme y aplica los colores de inmediato. Después invoca los generadores de Shiro Theme para escribir `styles/colors.scss`, actualizar el tema de Hyprland y solicitar que recargue su configuración y su fondo.

`styles/colors.scss` es una salida generada. Edita la paleta original en `shiro-theme/themes/` si quieres conservar los cambios al volver a aplicar un tema. Shiro Theme guarda el tema activo y el modo de fondo en `current-theme` y `wallpaper-mode` de cada equipo.

La aplicación al tema de SDDM depende de que esté instalado y haya permiso de escritura. El cambio de GRUB o Limine se gestiona con el generador de arranque de Shiro Theme y depende de la configuración y los permisos del equipo. Para esos pasos, usa la [guía de Shiro Theme](https://github.com/eusp/shiro-theme#uso-rápido).

## Ajustes por equipo

La [referencia del sistema](06-ajustes-del-sistema.md) describe el hardware de la PC y la laptop usadas en el proyecto. La [guía del UPS](07-ups.md) aplica al equipo de escritorio con NUT. Puedes abrir AGS en Hyprland con las dependencias de la guía de instalación y activar estas integraciones según tu hardware.

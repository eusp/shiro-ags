# Arquitectura

> Revisión del documento: **5** · Fecha: **2026-12-11** · Base de código: [`630a24c`](https://github.com/eusp/shiro-ags/commit/630a24c8e889c17d61b22e6cccf9c4f8f37dca83)

Shiro AGS es una aplicación GJS. GTK4 crea los widgets; Astal y GTK layer shell permiten anclar las barras y los menús al escritorio de Hyprland. Hyprland gestiona las ventanas y workspaces. AGS consume su estado y muestra controles para interactuar con él.

## De los archivos al escritorio

1. [`scripts/ags`](../scripts/ags) recibe `ags run` y llama a [`scripts/build.mjs`](../scripts/build.mjs). Rolldown empaqueta los módulos, TypeScript transforma TypeScript y JSX, y Sass compila los estilos.
2. El comando ejecuta el paquete con GJS y carga GTK layer shell. [`app.ts`](../app.ts) inicia la aplicación, aplica la paleta, crea las barras por monitor y mantiene las ventanas compartidas.
3. Los widgets consultan los servicios de [`lib/`](../lib/). Los servicios reciben eventos de Hyprland, D-Bus y audio, y exponen el estado a la interfaz. Los comandos que pueden tardar se ejecutan de forma asíncrona.
4. Los archivos de usuario se mantienen fuera de Git. Los cambios del código pueden llegar desde GitHub sin sustituir las notas, los pines o el tema activo de cada equipo.

## Mapa de carpetas

| Ruta | Responsabilidad |
|---|---|
| [`widget/TopBar/`](../widget/TopBar/) | Workspaces, reloj, portapapeles, bandeja e indicadores de red, audio y energía |
| [`widget/SideBar/`](../widget/SideBar/) | Lanzador de apps, ventanas del workspace, medios y visualizador |
| [`widget/RightMenu/`](../widget/RightMenu/) | Buscador, brillo, rendimiento, temas y acciones de sesión |
| [`widget/Notes/`](../widget/Notes/) y [`widget/Shared/`](../widget/Shared/) | Editor de notas, popovers y componentes comunes |
| [`lib/`](../lib/) | Adaptadores de sistema, estado persistente, registro y lanzamiento de apps |
| [`styles/`](../styles/) y [`style.scss`](../style.scss) | Estilos por componente, tokens SCSS y orden de importación |
| [`scripts/`](../scripts/) y [`types/`](../types/) | CLI, empaquetado, utilidades y tipos que faltan en los paquetes instalados |
| [`tests/`](../tests/) | Pruebas unitarias y de integración |
| `state/` | Estado local creado durante el uso |
| [`manual/`](README.md) y `docs/` | Manual público y notas de trabajo locales, respectivamente |

## Integraciones

- [`lib/hyprland.ts`](../lib/hyprland.ts) usa `hyprctl` para consultar y enviar acciones, y el socket de eventos para reaccionar a cambios.
- [`lib/notifd.ts`](../lib/notifd.ts) implementa el servicio de notificaciones del escritorio. [`lib/tray.ts`](../lib/tray.ts) aloja los iconos de bandeja y lee sus menús.
- [`lib/network.ts`](../lib/network.ts), [`lib/bluetooth.ts`](../lib/bluetooth.ts) y [`lib/battery.ts`](../lib/battery.ts) consultan NetworkManager, BlueZ y UPower por D-Bus.
- [`lib/wp.ts`](../lib/wp.ts) usa `wpctl` y `pactl` para volumen y cambios de salida. [`lib/mpris.ts`](../lib/mpris.ts) controla reproductores a través de MPRIS.
- El [selector de temas](../widget/RightMenu/ThemeSelector.tsx) aplica la paleta GTK e invoca Shiro Theme. La [guía de configuración](03-configuracion.md#cambiar-de-tema) explica las salidas de ese proceso.

## Desarrollar y probar

Los componentes JSX de este repositorio crean widgets GTK4 mediante `ags/gtk4`. Usa las propiedades de GTK4, como `cssClasses`, y vincula la limpieza de las señales y fuentes GLib al ciclo de vida del widget. Las barras por monitor tienen un ámbito de limpieza independiente en `app.ts`.

Ejecuta `npm test` para revisar tipos, scripts, estilos, empaquetado y pruebas. `npm run test:integration` ejecuta pruebas de Notificaciones y bandeja con GJS y un D-Bus privado, una prueba de eventos y reconexión de Hyprland con un socket temporal una simulación del audio con `pactl` y `wpctl`, y una prueba del guardado y la migración de Notas. `npm run check` verifica tipos sin emitir JavaScript.

Para comprobar el arranque y los paneles en una sesión gráfica privada, consulta la [prueba de arranque](05-diagnostico.md#prueba-gráfica-aislada).

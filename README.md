# shiro-ags

Una configuración de AGS (Aylur's GTK Shell) v3 altamente personalizada, minimalista y funcional, diseñada para Hyprland. Es el shell del escritorio Shiro y forma parte de [shiro-theme](https://github.com/eusp/shiro-theme).

Proyectos Shiro: [shiro-theme](https://github.com/eusp/shiro-theme) ·
**shiro-ags** ·
[shiro-hyprland](https://github.com/eusp/shiro-hyprland) ·
[shiro-sddm](https://github.com/eusp/shiro-sddm) ·
[shiro-grub](https://github.com/eusp/shiro-grub) ·
[shiro-limine](https://github.com/eusp/shiro-limine)

## ✨ Características Principales

- **Barra Superior (TopBar)**:
    - Indicadores de red, volumen, micrófono, batería y bluetooth.
    - El menú de volumen permite enviar el audio al otro equipo (PC ↔ laptop) y volver a la salida local.
    - **Alerta de batería baja/crítica**: notificación automática (con repetición cada 5 min) si te quedás sin cargador, basada en el `WarningLevel` que ya calcula UPower.
    - Historial de portapapeles integrado (`cliphist`).
    - Monitor de recursos (CPU/RAM) en tiempo real.
    - **Panel flotante de Fecha/Hora**: Al hacer clic en el reloj central se despliega un popover premium con:
        - Calendario interactivo (izquierda) — se restablece automáticamente al día actual cada vez que se abre.
        - Reloj digital completo `HH:MM:SS` con fecha extendida (derecha superior).
        - Centro de notificaciones reactivo con botón "Limpiar todo" e iconos de descarte individual (derecha inferior).
    - Sistema de popovers modulares con diseño premium unificado (MenuPopover).
- **Barra Lateral (SideBar)**:
    - Lanzador de aplicaciones dinámico que rastrea el workspace actual.
    - **Fijado (Pinning) Persistente:** Opciones de menú contextual para anclar y desanclar aplicaciones favoritas.
    - Visualizador de audio reactivo con escala logarítmica (20Hz-20kHz).
    - Controles de medios integrados (se colapsan cuando no hay nada reproduciéndose).
- **Menú Derecho (RightMenu)**:
    - Configuración rápida (Mute, Bluetooth, WiFi).
    - Centro de notificaciones.
    - Buscador de aplicaciones y **panel de aplicaciones ancladas** con funcionamiento reactivo.
    - **Selector de temas integrado** con previsualización del wallpaper: cada tarjeta de tema tiene dos íconos (animado `.mp4` / estático `.png`) que aplican ese tema completo (colores AGS, bordes Hyprland y fondo de pantalla) en caliente, sin reiniciar nada.
    - Menú de apagado.

## 🎨 Sistema de Diseño

- **Paleta de Colores**: Definida por [shiro-theme](https://github.com/eusp/shiro-theme) — variables CSS nativas en `styles/colors.scss`.  
  Los estilos usan `var(--primary)`, `var(--base)`, etc. en lugar de variables Sass, lo que permite **hot-reload de colores en runtime** sin recompilar ni reiniciar AGS.
- **Hot-reload de tema**: Al seleccionar un tema en el widget, se inyecta un `Gtk.CssProvider` con prioridad 900 (mayor que la prioridad de carga de AGS) que sobreescribe todas las variables de color al instante.
- **Popovers Unificados**: Todos los menús flotantes comparten el mismo estilo:
    - Borde sutil en los lados y abajo (sin borde superior).
    - Bordes redondeados solo en la parte inferior.
    - Sombra inferior y fondo semitransparente oscuro.

## 🛠️ Tecnologías

- **AGS v3 (Astal/GTK4)**: Framework principal — de Astal solo se usa `Astal.Window` (`astal-gtk4`). AGS ejecuta los `.ts`/`.tsx` directamente, sin paso de compilación.
- **TypeScript**: Para una lógica robusta y tipada.
- **SCSS**: Estilos modulares y variables.
- **cliphist**: Para la gestión del portapapeles.
- **nm-connection-editor**: Para la configuración de red.

### Sin dependencias de astal-libs

Los módulos de integración con el sistema (`AstalHyprland`, `AstalNotifd`, `AstalBattery`, `AstalTray`, `AstalNetwork`, `AstalBluetooth`, `AstalMpris`, `AstalWp`, `AstalApps`) **no se usan** — solo estaban disponibles en un build viejo de `astal-libs` que se desincronizaba cada vez que se actualizaba Hyprland o el resto de astal. En su lugar, `lib/` implementa cada integración hablando directo con el sistema:

- `lib/hyprland.ts` — `hyprctl` + el socket de eventos de Hyprland (`.socket2.sock`).
- `lib/notifd.ts` — implementa el servicio D-Bus `org.freedesktop.Notifications` (AGS es su propio demonio de notificaciones).
- `lib/battery.ts` — UPower por D-Bus.
- `lib/tray.ts` — implementa `org.kde.StatusNotifierWatcher`/`StatusNotifierItem`/`DBusMenu` (AGS también hace de host del tray para todo el sistema).
- `lib/network.ts` — NetworkManager por D-Bus.
- `lib/bluetooth.ts` — bluez por D-Bus.
- `lib/mpris.ts` — MPRIS2 por D-Bus.
- `lib/wp.ts` — `wpctl`/`pactl subscribe` (WirePlumber no tiene una API D-Bus simple).
- `lib/apps.ts` — `Gio.AppInfo` directo.
- `lib/icons.ts` — resuelve el ícono real de una app (desde su `.desktop`, por `wm_class`/id/nombre) para la sidebar y el preview de apps por workspace en la topbar, en vez de adivinar nombres `<algo>-symbolic` que la mayoría de los temas de iconos no tienen por app.

Esto significa que AGS ya no depende de que `astal-libs` tenga la misma versión que Hyprland/el resto del sistema — el problema que rompía todo (errores en bucle, ~60% de CPU sostenido) al actualizar Hyprland no debería volver a pasar.

## 🚀 Instalación y Uso

1.  Instala las dependencias y la librería de AGS v3 siguiendo [SETUP.md](SETUP.md) (Arch/CachyOS o Fedora/Nobara). No hace falta Go: el comando `ags` es `scripts/ags`.
2.  Clona el repositorio en `~/.config/shiro-ags` y enlázalo como `~/.config/ags` — o deja que lo haga `install.sh` de [shiro-theme](https://github.com/eusp/shiro-theme).
3.  Ejecuta con:
    ```bash
    ags run ~/.config/ags/app.ts
    ```

> No ejecutes `tsc` para "compilar": generaría un `.js` al lado de cada archivo. Para revisar tipos usa `npm run check` (no emite nada).

`npm test` comprueba tipos, scripts, estilos y empaquetado, y ejecuta las pruebas unitarias y de integración.
`npm run test:integration` prueba Notificaciones y la bandeja con GJS en sesiones privadas de D-Bus y con estado temporal.

`scripts/ags run` guarda la salida de AGS en
`${XDG_STATE_HOME:-$HOME/.local/state}/shiro-ags/logs/latest.log`. Los archivos
se rotan por día y se conservan siete fechas. Busca `[watchdog]` para localizar
retrasos del bucle principal de GTK.

Para medir el arranque, inicia AGS con `SHIRO_AGS_DEBUG=1` y busca las entradas
`[inicio]`, `[barras]` y `[notas]` en el registro. Si quieres comparar
renderizadores en el mismo equipo, repite la medición con `GSK_RENDERER=gl`.

> Si AGS deja de arrancar, revisa [REPARAR_AGS.md](REPARAR_AGS.md).

## 📂 Estructura del Proyecto

- `lib/`: Servicios de estado persistente (`pins.ts`, `notesStore.ts`) y las integraciones de sistema propias descritas arriba (`hyprland.ts`, `notifd.ts`, `battery.ts`, `tray.ts`, `network.ts`, `bluetooth.ts`, `mpris.ts`, `wp.ts`, `apps.ts`, `icons.ts`).
- `widget/`: Todos los componentes de la interfaz.
    - `Shared/`: Componentes reutilizables (ej. `MenuPopover.tsx`).
    - `TopBar/`: Widgets de la barra superior.
        - `Clock.tsx`: Reloj + popover de calendario, reloj digital y notificaciones.
    - `SideBar/`, `RightMenu/`: Widgets específicos de cada sección.
- `scripts/`: Scripts de shell usados por los widgets (`audio-route.sh`: enviar el audio a la otra máquina; `clipboard-send.sh`: copiar un elemento del historial en el portapapeles de la otra máquina).
- `state/`: estado local (`notes.json`, `pinned.json`, `bt-devices.json`, `notifications.json`: notas, apps ancladas, dispositivos Bluetooth recordados e historial de notificaciones). No está en git; el shell crea la carpeta y los archivos solo, y mueve ahí los JSON que versiones anteriores dejaban sueltos en la raíz.
- `styles/`: SCSS por componente, con la misma estructura que `widget/`. El orden de carga, que decide la cascada, está en `style.scss`.
    - `colors.scss`: Variables CSS del tema activo (auto-generado por shiro-theme, no editar).
    - `abstracts/`: tokens (`$radius-md`, `$font-ui`…) y mixins. No generan CSS; cada archivo los importa con `@use "../abstracts" as *`.
    - `topbar/`, `sidebar/`, `rightmenu/`: un archivo por widget, incluido el contenido de los popovers que abre.
    - `shared/`: base común de los popovers, notificaciones emergentes y aviso de batería.
    - Los colores siempre van como `var(--primary)`, nunca como variable de Sass: así el selector de temas los cambia en caliente.
- `app.ts`: Definición de las ventanas, configuración principal e inyección inicial de variables CSS del tema.
- `widget/RightMenu/ThemeSelector.tsx`: Selector de temas con hot-reload — carga temas desde `~/.config/shiro-theme/themes/`, previsualiza el wallpaper y aplica colores + fondo en caliente.

# Guía de Instalación

> Revisión del documento: **2** · Fecha: **2026-12-11** · Base de código: [`75674bb`](https://github.com/eusp/shiro-ags/commit/75674bbf8640012e302a74f383f1fe6d988e94a0)

La configuración actual usa AGS **3.1.2**, Astal para GTK4 y los comandos Lua de [Hyprland 0.55 o posterior](https://wiki.hypr.land/0.55.0/configuring/). Se comprobó la puesta en marcha en CachyOS con Hyprland 0.57.2. Los pasos de Nobara/Fedora se conservan como referencia y su disponibilidad depende de la versión del sistema.

## Elige una instalación

- **Escritorio Shiro completo en Arch/CachyOS.** Empieza por el [instalador de Shiro Theme](https://github.com/eusp/shiro-theme#instalación-en-un-sistema-nuevo). Instala y enlaza los repositorios necesarios, y prepara sus temas. El instalador pregunta por la integración de SDDM y detecta el cargador de arranque del sistema.
- **Solo AGS en una sesión Hyprland que ya funciona.** Instala las dependencias de [Arch/CachyOS](#arch--cachyos) o [Nobara/Fedora](#nobarafedora), clona AGS y [genera la paleta inicial](#generar-la-paleta-inicial). Esta ruta usa el generador de colores de Shiro Theme para AGS.

## Arch / CachyOS

### 1. Paquetes de los repos
```bash
sudo pacman -S --needed git base-devel nodejs npm curl \
    hyprland gjs gtk4 gtk4-layer-shell dart-sass dbus libnotify wl-clipboard cliphist \
    pipewire-pulse wireplumber libpulse pavucontrol networkmanager nm-connection-editor \
    upower bluez bluez-utils brightnessctl gobject-introspection \
    ttf-jetbrains-mono-nerd adwaita-icon-theme avahi nss-mdns
```

`powerprofilesctl`: CachyOS puede traer `tuned-ppd`, que ya lo incluye. Si no existe el comando,
instala `power-profiles-daemon` (no los dos, chocan).

### 2. Astal core (AUR)
Solo se usan `astal-io` y `astal4` (ver la sección de Astal más abajo):

```bash
sudo pacman -S --needed paru      # CachyOS ya no trae helper de AUR preinstalado
paru -S libastal-io-git libastal-4-git
```

### 3. Librería de AGS v3
Solo se usa la librería JS de AGS (TypeScript, se instala tal cual), no su CLI, que está escrito
en Go: el comando `ags` es `scripts/ags` de este repo (ver [Primer arranque](#primer-arranque)).
`package.json` la busca en `/usr/local/share/ags/js`:

```bash
sudo mkdir -p /usr/local/share/ags/js
curl -fsSL https://github.com/aylur/ags/archive/refs/tags/v3.1.2.tar.gz | tar -xz -C /tmp
sudo cp -r /tmp/ags-3.1.2/{lib,package.json,package-lock.json} /usr/local/share/ags/js/
cd /usr/local/share/ags/js && sudo npm install --omit=dev   # deja gnim en node_modules/
```

### 4. Clonar la configuración
```bash
git clone https://github.com/eusp/shiro-ags.git ~/.config/shiro-ags
ln -s ~/.config/shiro-ags ~/.config/ags
cd ~/.config/shiro-ags && npm install
sudo ln -sfn ~/.config/shiro-ags/scripts/ags /usr/local/bin/ags
```

### 5. Detalles de Arch
- **`*.local` (audio-route.sh)**: Arch no resuelve mDNS por defecto. `sudo systemctl enable --now avahi-daemon`
  y en `/etc/nsswitch.conf` agrega `mdns_minimal [NOTFOUND=return]` antes de `resolve` en la línea `hosts:`.
- **Firewall (audio-route.sh)**: el audio viaja por RTP y el equipo que recibe necesita el puerto UDP 46000 abierto
  para la red local: ajusta la regla de tu firewall a la subred local del equipo emisor y al puerto UDP 46000.
- **Hostnames**: `scripts/audio-route.sh` busca `CachyOS-PC` / `CachyOS-Laptop`. Si cambias el nombre de los
  equipos, edita `PC_HOST`/`LT_HOST` (y las direcciones `.local`) al principio del script.
- **Brillo**: `sudo usermod -aG video $USER` en el laptop.
- **UPS (solo la PC)**: el indicador del UPS necesita NUT configurado. Ver [Guía del UPS](07-ups.md).
- **Ajustes del sistema**: Bluetooth de la PC con el Wi-Fi apagado, batería y Wi-Fi de la laptop. Ver [Ajustes del sistema](06-ajustes-del-sistema.md).

---

## Nobara/Fedora

### 1. Hyprland y herramientas del sistema
```bash
sudo dnf install hyprland gjs gtk4-layer-shell wl-clipboard cliphist \
    pipewire-pulseaudio pulseaudio-utils wireplumber NetworkManager nm-connection-editor \
    upower bluez power-profiles-daemon brightnessctl libnotify pavucontrol curl nodejs nodejs-npm
```

Qué usa cada una:
- `hyprctl` (Hyprland): workspaces, ventana activa, layout de teclado, salir de la sesión.
- `wpctl` / `pactl` / `parec` / `paplay`: volumen, micrófono, visualizador de audio y sonido de notificaciones.
- NetworkManager: estado, escaneo y control de Wi-Fi por D-Bus.
- UPower, bluez y MPRIS se leen por D-Bus — solo tienen que estar corriendo.
- Servicio de perfiles de energía: AGS lee y cambia el perfil por D-Bus.
- `brightnessctl`: slider de brillo (ver notas abajo).
- `cliphist` + `wl-copy`: historial del portapapeles.
- `curl`: descarga de la librería de AGS durante la instalación.
- `node`: el selector de temas ejecuta los builders de `~/.config/shiro-theme`.

### 2. Astal (core)
De Astal el código solo usa `Astal.Window` (ventanas layer-shell), que viene en `astal-gtk4`.
Los módulos de `astal-libs` (AstalHyprland, AstalNetwork, etc.) **no se usan** — `lib/` los
reemplaza (ver [mapa de carpetas](04-arquitectura.md#mapa-de-carpetas)). Aun así el paquete `astal-gtk4` de este COPR arrastra `astal-io` y
`astal-libs` como dependencias; es normal que se instalen.

```bash
sudo dnf copr enable sdegler/hyprland
sudo dnf install astal-io astal-gtk4
```

### 3. Librería de AGS v3
Igual que en Arch: solo la librería JS, sin compilar nada (no hace falta Go).

```bash
sudo mkdir -p /usr/local/share/ags/js
curl -fsSL https://github.com/aylur/ags/archive/refs/tags/v3.1.2.tar.gz | tar -xz -C /tmp
sudo cp -r /tmp/ags-3.1.2/{lib,package.json,package-lock.json} /usr/local/share/ags/js/
cd /usr/local/share/ags/js && sudo npm install --omit=dev   # deja gnim en node_modules/
```

Los estilos SCSS se compilan con `sass` (dart-sass), que tiene que estar en el `PATH`
(en esta máquina está en `/usr/local/bin/sass`).

### 4. Clonar la configuración
```bash
git clone https://github.com/eusp/shiro-ags.git ~/.config/shiro-ags
ln -s ~/.config/shiro-ags ~/.config/ags
cd ~/.config/shiro-ags
npm install
sudo ln -sfn ~/.config/shiro-ags/scripts/ags /usr/local/bin/ags
```

`state/` (notas, apps ancladas, dispositivos Bluetooth e historial de notificaciones) no está
en git: el shell crea la carpeta y sus JSON solo la primera vez que los necesita.

## Generar la paleta inicial

El primer arranque necesita `~/.config/shiro-ags/styles/colors.scss`. Si el instalador de Shiro Theme ya lo generó, puedes pasar al primer arranque. En una instalación manual, clona Shiro Theme si falta y ejecuta su generador de AGS como usuario normal:

```bash
if [ ! -d "$HOME/.config/shiro-theme" ]; then
    git clone https://github.com/eusp/shiro-theme.git "$HOME/.config/shiro-theme"
fi
node "$HOME/.config/shiro-theme/builders/ags.js"
test -r "$HOME/.config/shiro-ags/styles/colors.scss"
```

El generador escribe los colores para AGS. La guía de [Configuración](03-configuracion.md#cambiar-de-tema) explica cómo cambiar de paleta después.

## Primer arranque

Abre una terminal **dentro de tu sesión de Hyprland** y ejecuta:

```bash
ags run ~/.config/ags/app.ts
```

Deberías ver una barra horizontal arriba y una barra de aplicaciones a la izquierda. En otra terminal, `ags list` debe mostrar `ags`. Para aprender los controles, sigue [Primeros pasos](02-primeros-pasos.md). Si falta alguna barra o falla el arranque, abre [Diagnóstico](05-diagnostico.md).

La configuración de [shiro-hyprland](https://github.com/eusp/shiro-hyprland) incluye el arranque automático en `hyprland.lua`. Si usas una configuración propia en Lua, puedes añadir esta llamada dentro de tu manejador de inicio:

```lua
hl.exec_cmd("ags run ~/.config/ags/app.ts")
```

## Tipos, iconos y notas de instalación

Tipos para el editor y `npm run check`
- GJS/GTK4/GioUnix/Adw vienen de los paquetes `@girs/*` de npm (versión `4.0.0-rc.17`, la que usa gnim).
- Astal no tiene paquete de tipos (solo instala el typelib), así que `types/gi-extra.d.ts` declara
  a mano lo que se usa (`Astal.Window`, sus enums y `Astal.Slider`).
- `npm run check` filtra diagnósticos que proceden del código instalado de AGS/gnim
  (`/usr/local/share/ags/js`), no en esta configuración.

### Iconos y fuentes
Los íconos de aplicación (sidebar, preview de apps por workspace en la topbar) se resuelven a partir
del `Icon=` real del `.desktop` de cada app (`lib/icons.ts`), no adivinando nombres — así que el tema
de iconos que uses necesita variedad de íconos de apps a color, no solo los simbólicos de Adwaita.

- **Paquete de Iconos recomendado**: [Papirus](https://github.com/PapirusDevelopmentTeam/papirus-icon-theme)
  (`papirus-icon-theme` en Arch/CachyOS, repo `extra`) — flat, gran cobertura de apps, ~110 MB instalado.
  Activalo con `gsettings set org.gnome.desktop.interface icon-theme 'Papirus-Dark'` (o `'Papirus'` para
  el tema claro) y, si usás apps GTK3 sin un daemon de xsettings corriendo, replicá el mismo nombre en
  `~/.config/gtk-3.0/settings.ini` y `~/.config/gtk-4.0/settings.ini` (`gtk-icon-theme-name=Papirus-Dark`).
- **Fuente Recomendada**: `JetBrainsMono Nerd Font`.

```bash
sudo dnf install jetbrains-mono-fonts-all # Luego instala manualmente la versión Nerd Font o usa un gestor de fuentes.
```

---

### Notas Adicionales
- **Visualizador de Audio**: requiere `pipewire-pulse` (viene por defecto en Nobara) para que `parec` funcione.
- **Fuentes**: si ves rectángulos en lugar de iconos, verifica que la Nerd Font esté instalada y reconocida por el sistema.
- **Brillo (RightMenu)**: el slider usa `brightnessctl` sobre el panel de retroiluminación real (`/sys/class/backlight`), pensado para pantallas de laptop.
    - Debe existir un dispositivo en `/sys/class/backlight/` (`brightnessctl -c backlight -l` lo lista). Los monitores externos por VGA/HDMI normalmente **no** lo exponen — en ese caso el widget se oculta solo.
    - Puede requerir pertenecer al grupo `video`: `sudo usermod -aG video $USER` (cierra sesión y vuelve a entrar).
- **Enviar audio a otro equipo (menú de volumen)**. El envío usa SSH para iniciar el receptor y RTP sobre UDP 46000 para transportar el audio entre `CachyOS-PC` y `CachyOS-Laptop`. La salida virtual `send_to_other` arranca al 100%. El volumen de escucha se ajusta en el equipo receptor. Si usas `normalize-volume.sh`, excluye `send_to_other` del volumen inicial para conservar ese nivel.
- **Registro de audio**. Consulta [Registros](05-diagnostico.md#registros) para ver la ruta y la rotación.
- **Idioma de teclado (TopBar)**: `hyprctl devices -j` puede listar varios "teclados" (mouse con teclas propias, cada sub-interfaz HID de un teclado mecánico, botones de power, etc.) — `KeyboardLayout.tsx` usa el que Hyprland marca con `"main": true`, no el primero de la lista, para no terminar cambiándole el idioma a un dispositivo que nadie usa para escribir.

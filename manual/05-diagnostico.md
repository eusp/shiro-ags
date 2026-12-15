# Diagnóstico y reparación

> Revisión del documento: **4** · Fecha: **2026-12-13** · Base de código: [`01d27a7`](https://github.com/eusp/shiro-ags/commit/01d27a790d100310da44bff415b2d77b98954cbb) con los cambios locales de diagnóstico

## Registros

| Registro | Ruta relativa a `${XDG_STATE_HOME:-$HOME/.local/state}/shiro-ags/` | Rotación |
|---|---|---|
| AGS y mensajes de GTK | `logs/latest.log` | Un archivo diario, con retención de siete fechas |
| Envío de audio por RTP | `audio-route.log` | A 1 MiB conserva el anterior como `audio-route.log.1` |

```bash
tail -F "${XDG_STATE_HOME:-$HOME/.local/state}/shiro-ags/logs/latest.log"
```

Busca `[lifecycle]` para los arranques y las pantallas detectadas, y `[watchdog]` para las demoras del bucle principal. Para medir cada etapa, inicia AGS con `SHIRO_AGS_DEBUG=1` y busca `[inicio]`, `[barras]` y `[notas]`. Puedes comparar otra ejecución con `GSK_RENDERER=gl`.

## Prueba gráfica aislada

Desde una sesión Wayland con Hyprland instalado, ejecuta:

```bash
npm run test:smoke
```

La prueba abre un Hyprland anidado con un bus D-Bus privado y datos temporales. Ejecuta el CLI de AGS, comprueba las barras, el resaltado tras cambiar de workspace, la apertura y el cierre del calendario, Notas y el aviso de batería. También revisa el registro por errores de JavaScript y CSS. Usa servicios simulados para audio y Bluetooth.

El resultado incluye cinco segundos de CPU en reposo, el máximo retraso observado en los primeros dos segundos de AGS y los avisos del watchdog. Con diagnóstico activo, el watchdog toma muestras cada 20 ms durante esos dos segundos e informa el máximo aunque quede por debajo del umbral de aviso de 100 ms. La prueba espera esa muestra antes de enviar peticiones a AGS. Para conservar los archivos de la ejecución, usa `SHIRO_SMOKE_KEEP_LOGS=1 npm run test:smoke`. Si la prueba falla, deja esos archivos para diagnóstico.

Esta comprobación usa Wayland y se ejecuta aparte de `npm test`.

## Antecedentes de Nobara/Fedora

1. **Repositorio COPR dado de baja.** El COPR original (`fbeigbeder/astal`) desapareció (*404 Not Found*).
   Fedora marcó `aylurs-gtk-shell` y los `libastal-*` como huérfanos y los desinstaló en un
   `dnf upgrade`/`autoremove`, dejando el error:
   ```log
   JS ERROR: Error: Requiring Astal, version 4.0: Typelib file for namespace 'Astal', version '4.0' not found
   ```
2. **`astal-libs` desincronizado con Hyprland.** Después se usó `astal-libs` (un solo paquete con
   todos los módulos) desde `solopasha/hyprland`. Cada vez que Hyprland se actualizaba, el build de
   `astal-libs` quedaba viejo: errores en bucle y ~60% de CPU sostenido.

## Dependencias actuales

- **Sin `astal-libs`:** los módulos AstalHyprland, AstalNetwork, AstalBattery, etc. se reemplazaron
  por integraciones propias en `lib/` (hyprctl, D-Bus, wpctl). Solo se depende del core:
  `astal-io` y `astal-gtk4`.
- **Astal core** viene del COPR `sdegler/hyprland` (`solopasha/hyprland` quedó deshabilitado).
- **AGS v3:** solo su librería JS, en `/usr/local/share/ags/js`. El comando `ags` es
  `scripts/ags` de este repo (enlazado en `/usr/local/bin/ags`), que empaqueta el código con Node antes de ejecutar GJS. Go se usa en el CLI oficial de AGS.
- **Hyprland 0.55+ con config en Lua:** los `hyprctl dispatch` clásicos y `hyprctl keyword` no
  funcionan; el código usa `hyprctl dispatch "hl.dsp.…"` y `hyprctl switchxkblayout`.

La instalación completa desde cero está en [Instalación](01-instalacion.md).

> En **Arch/CachyOS** el COPR no aplica: `astal-io`/`astal4` vienen de AUR (`libastal-io-git`,
> `libastal-4-git`). Donde la tabla de abajo dice `dnf install ...`, usa `paru -S libastal-io-git libastal-4-git`.

---

## Si AGS no arranca

Comprueba primero `ags list`. Si el log acaba con una salida del proceso y no hay un inicio posterior, lánzalo desde una terminal de Hyprland. Si ya había una instancia abierta, el primer comando la cierra.
```bash
ags quit
ags run ~/.config/ags/app.ts
```

| Síntoma | Causa probable | Solución |
|---|---|---|
| `Typelib file for namespace 'Astal', version '4.0' not found` | Se desinstaló `astal-gtk4`/`astal-io` | `sudo dnf install astal-io astal-gtk4` (COPR `sdegler/hyprland`) |
| `ags: command not found` | Se borró `/usr/local/bin/ags` | `sudo ln -sfn ~/.config/shiro-ags/scripts/ags /usr/local/bin/ags` |
| `Cannot find package 'rolldown'` | Faltan las dependencias de npm | `cd ~/.config/shiro-ags && npm install` |
| `SyntaxError: illegal character U+0040` o `meta is undefined` | `scripts/build.mjs` no convirtió los decoradores de gnim | Revisar el plugin `typescript` y el `banner` de `Symbol.metadata` en `scripts/build.mjs` |
| Botones de Hyprland (salir, layout de teclado) no hacen nada | Sintaxis clásica de `hyprctl` con config en Lua | Usar `hl.dsp.*` / `switchxkblayout` (ver commits `6ef0b09`, `51328c5`) |
| Los estilos no cargan | Falta `sass` en el `PATH` | Instalar dart-sass |

Verificación rápida del core de Astal:
```bash
gjs -c "imports.gi.versions.Astal = '4.0'; imports.gi.Astal; imports.gi.AstalIO; log('Astal OK')"
```

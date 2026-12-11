# Primeros pasos con AGS

> Revisión del documento: **2** · Fecha: **2026-12-11** · Base de código: [`75674bb`](https://github.com/eusp/shiro-ags/commit/75674bbf8640012e302a74f383f1fe6d988e94a0)

Al terminar la [instalación](01-instalacion.md), AGS añade las dos barras a la sesión de Hyprland. El botón del extremo derecho de la barra superior abre el menú derecho.

| Si quieres… | Usa… |
|---|---|
| Cambiar de escritorio virtual | Los círculos de la izquierda de la barra superior. El círculo activo indica tu workspace actual. |
| Ver el calendario o las notificaciones | El reloj en el centro de la barra superior. |
| Elegir una salida de sonido o ajustar el micrófono | Los iconos de audio y micrófono. El menú de volumen también muestra el envío a otro equipo si está configurado. |
| Abrir una app o volver a una ventana | La barra lateral. El menú contextual permite anclar aplicaciones. |
| Controlar la reproducción | Los controles de medios de la barra lateral cuando hay un reproductor disponible. |
| Buscar apps, ver el rendimiento o cambiar de tema | El menú derecho. La opción de brillo aparece cuando hay una pantalla con retroiluminación compatible. |
| Traer las notas al frente | `Super+N` con la configuración de Shiro Hyprland, o `ags request notes` desde una terminal. |

## Actualizar desde GitHub

Mantén tus cambios de desarrollo en la máquina donde trabajas y publica los commits antes de actualizar otra copia. Ejecuta en el equipo que quieras actualizar:

```bash
git -C ~/.config/shiro-ags pull --ff-only
```

Si cambiaron `package.json` o `package-lock.json`, ejecuta `npm install` en el repositorio. Para cargar el código actualizado, reinicia AGS en una terminal de Hyprland:

```bash
ags quit
ags run ~/.config/ags/app.ts
```

`ags quit` detiene el proceso. El segundo comando empaqueta y ejecuta la nueva versión en primer plano.

## Comandos útiles

| Comando | Acción |
|---|---|
| `ags list` | Lista las instancias activas |
| `ags toggle rightmenu` | Abre o cierra el menú derecho |
| `ags request notes` | Alterna las notas entre el escritorio y el primer plano |
| `ags inspect` | Abre el inspector de GTK |

Sigue [Configuración](03-configuracion.md) para personalizar el escritorio o [Arquitectura](04-arquitectura.md) para orientarte en el código.

## Audio entre equipos

La opción **Enviar al otro equipo** inicia la recepción por SSH y envía el audio por RTP. La salida virtual `send_to_other` arranca al 100 %. Ajusta el volumen de escucha en el receptor. Para instalar esta integración, revisa [los requisitos de red y los nombres de equipo](01-instalacion.md#5-detalles-de-arch).

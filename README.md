# shiro-ags

Shell del escritorio Shiro para Hyprland, basado en AGS v3 y GTK4.

> Revisión del documento: **1** · Fecha: **2026-12-11** · Base de código: [`af99850`](https://github.com/eusp/shiro-ags/commit/af99850cca44350c602707c7e3c7ee7c74cfa62e)

- **Barra superior** con workspaces, portapapeles, bandeja, controles de audio y un reloj que abre el calendario y las notificaciones.
- **Barra lateral** con aplicaciones ancladas, ventanas del workspace, controles de medios y visualizador de audio.
- **Menú derecho** con brillo, rendimiento, buscador de aplicaciones, temas y acciones de sesión.
- **Notas** en el escritorio. `Super+N` las trae al frente en la configuración de [shiro-hyprland](https://github.com/eusp/shiro-hyprland).

## Empezar

Sigue la [guía de instalación](manual/01-instalacion.md). Una vez instaladas las dependencias, ejecuta AGS desde una terminal de Hyprland:

```bash
ags run ~/.config/ags/app.ts
```

El [índice del manual](manual/README.md) reúne los comandos de uso y actualización, el diagnóstico, los ajustes por equipo y los pendientes. El [registro de arranque](manual/03-diagnostico.md#registros) se guarda en `~/.local/state/shiro-ags/logs/latest.log` por defecto.

Proyectos relacionados · [shiro-theme](https://github.com/eusp/shiro-theme) · [shiro-hyprland](https://github.com/eusp/shiro-hyprland) · [shiro-sddm](https://github.com/eusp/shiro-sddm) · [shiro-grub](https://github.com/eusp/shiro-grub) · [shiro-limine](https://github.com/eusp/shiro-limine)

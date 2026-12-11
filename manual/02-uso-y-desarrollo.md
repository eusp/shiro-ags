# Uso y desarrollo

> Revisión del documento: **1** · Fecha: **2026-12-11** · Base de código: [`af99850`](https://github.com/eusp/shiro-ags/commit/af99850cca44350c602707c7e3c7ee7c74cfa62e)

## Actualizar e iniciar AGS

Haz los cambios en la PC, verifica con `npm test` y publica los commits en GitHub. Para actualizar la copia de la laptop desde GitHub, ejecuta allí:

```bash
git -C ~/.config/shiro-ags pull --ff-only
```

Si cambian `package.json` o `package-lock.json`, ejecuta `npm install` en el repositorio. El proceso de AGS sigue ejecutando el código con el que arrancó. Para cargar la actualización en la sesión gráfica:

```bash
ags quit
ags run ~/.config/ags/app.ts
```

`ags quit` detiene el proceso. El segundo comando empaqueta y ejecuta la nueva versión en primer plano.

| Comando | Acción |
|---|---|
| `ags list` | Lista las instancias activas |
| `ags toggle rightmenu` | Abre o cierra el menú derecho |
| `ags request notes` | Alterna las notas entre el escritorio y el primer plano |
| `ags inspect` | Abre el inspector de GTK |

## Verificar cambios

`npm test` comprueba tipos, sintaxis de los scripts, SCSS y empaquetado. También ejecuta las pruebas unitarias del visualizador y los registros. Las pruebas de integración usan GJS y `dbus-run-session` para probar Notificaciones y la bandeja en sesiones privadas de D-Bus.

Puedes ejecutar las etapas por separado con `npm run test:static`, `npm run test:unit` y `npm run test:integration`. `npm run check` verifica tipos sin escribir archivos JavaScript.

## Estructura

- [`app.ts`](../app.ts) inicia el shell, crea las barras por salida y mantiene las ventanas compartidas.
- [`widget/`](../widget/) contiene las barras, el menú derecho, las notas y los componentes de GTK.
- [`lib/`](../lib/) contiene el estado persistente y las integraciones con Hyprland, D-Bus, PipeWire y WirePlumber.
- [`scripts/ags`](../scripts/ags) implementa el CLI local. [`scripts/build.mjs`](../scripts/build.mjs) convierte TypeScript, JSX y SCSS en el paquete que ejecuta GJS.
- [`styles/`](../styles/) contiene los estilos. [shiro-theme](https://github.com/eusp/shiro-theme) genera localmente `styles/colors.scss` para el tema elegido.
- `state/` guarda notas, aplicaciones ancladas, dispositivos Bluetooth recordados e historial de notificaciones. AGS crea esa carpeta al usarla y Git la ignora.
- [`tests/`](../tests/) contiene las pruebas unitarias e integraciones.

El paquete de Astal aporta las ventanas GTK4 y el soporte de aplicación. Los servicios como notificaciones, audio y workspaces se implementan en `lib/`; se comunican con sus respectivas interfaces del sistema.

## Audio entre PC y laptop

La opción **Enviar al otro equipo** del menú de volumen inicia la recepción por SSH y envía audio por RTP. La salida virtual `send_to_other` arranca al 100 % y el equipo receptor conserva su propio volumen. El menú mantiene disponibles las opciones de salida mientras la ruta se autorrepara. Para los requisitos de red, consulta [Instalación](01-instalacion.md#5-detalles-de-arch).

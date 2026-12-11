# Manual de Shiro AGS

> Revisión del documento: **1** · Fecha: **2026-12-11** · Base de código: [`af99850`](https://github.com/eusp/shiro-ags/commit/af99850cca44350c602707c7e3c7ee7c74cfa62e)

| Guía | Contenido |
|---|---|
| [01. Instalación](01-instalacion.md) | Dependencias, AGS v3 y puesta en marcha en Arch/CachyOS o Nobara/Fedora |
| [02. Uso y desarrollo](02-uso-y-desarrollo.md) | Actualización desde GitHub, comandos, pruebas y estructura del código |
| [03. Diagnóstico](03-diagnostico.md) | Registros, tiempos de arranque y pasos de reparación |
| [04. Ajustes del sistema](04-ajustes-del-sistema.md) | Configuración de Bluetooth, batería y Wi‑Fi por equipo |
| [05. UPS](05-ups.md) | Configuración de NUT para el UPS CDP de la PC |
| [06. Pendientes](06-pendientes.md) | Trabajo aplazado para futuras revisiones |

## Cómo mantener el manual

`manual/` contiene la documentación que se publica en GitHub. `docs/` está en `.gitignore` y queda para auditorías, borradores y notas locales.

Cada guía indica su propia **revisión**, **fecha** y **base de código**. La revisión cuenta las actualizaciones de ese documento. La base es el último commit del código que se tomó como referencia al revisarlo. Las revisiones del manual son independientes de la versión de AGS.

Para actualizar una guía, parte del hash de su encabezado y revisa solo los commits posteriores que afectan su tema. Por ejemplo, para la guía de diagnóstico:

```bash
git log --oneline af99850..HEAD -- app.ts scripts/ags scripts/ags-log lib/logger.ts
git diff af99850..HEAD -- app.ts scripts/ags scripts/ags-log lib/logger.ts
```

Actualiza los apartados afectados, sube la revisión de esa guía, cambia la fecha y apunta su base al commit de código revisado. Si un cambio de código y su documentación van en el mismo trabajo, puedes guardar primero el commit de código y usarlo como base en el commit de documentación. El índice cambia cuando cambia el mapa de guías.

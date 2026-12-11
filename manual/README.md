# Manual de Shiro AGS

> Revisión del documento: **2** · Fecha: **2026-12-11** · Base de código: [`75674bb`](https://github.com/eusp/shiro-ags/commit/75674bbf8640012e302a74f383f1fe6d988e94a0)

Shiro AGS es la interfaz que ves dentro de una sesión de Hyprland. Si llegaste desde GitHub y quieres probarla, comienza por la guía 01. Para añadir toda la configuración Shiro a tu sistema, empieza en el repositorio de Shiro Theme.

## Guías

| Guía | Qué encontrarás |
|---|---|
| [01. Instalación](01-instalacion.md) | Elegir la instalación completa o añadir solo AGS a Hyprland |
| [02. Primeros pasos](02-primeros-pasos.md) | Encontrar los controles, abrir el menú y actualizar AGS |
| [03. Configuración](03-configuracion.md) | Personalizar temas, estilos, atajos y ajustes locales |
| [04. Arquitectura](04-arquitectura.md) | Cómo inicia AGS, qué hay en cada carpeta y cómo ejecutar las pruebas |
| [05. Diagnóstico](05-diagnostico.md) | Encontrar los logs y recuperar un arranque fallido |
| [06. Ajustes del sistema](06-ajustes-del-sistema.md) | Referencia para los equipos del proyecto |
| [07. UPS](07-ups.md) | Referencia del UPS CDP de la PC con NUT |
| [08. Pendientes](08-pendientes.md) | Trabajo aplazado |

## Cómo se reparte Shiro

| Repositorio | Qué controla |
|---|---|
| [shiro-theme](https://github.com/eusp/shiro-theme) | Paletas, fondos, instalador y generadores que sincronizan los componentes |
| [shiro-ags](../README.md) | Barras, menús, notificaciones, notas y selector de temas durante la sesión |
| [shiro-hyprland](https://github.com/eusp/shiro-hyprland) | Ventanas, escritorios virtuales, atajos y fondo de la sesión |
| [shiro-sddm](https://github.com/eusp/shiro-sddm) | Pantalla de inicio de sesión en sistemas con SDDM |
| [shiro-grub](https://github.com/eusp/shiro-grub) y [shiro-limine](https://github.com/eusp/shiro-limine) | Menú que aparece al arrancar el equipo, según el cargador instalado |

Shiro Theme es la referencia para instalar el conjunto y entender cómo se aplica un tema a varios componentes. Cada repositorio explica su propia configuración y muestra su parte del sistema. En AGS mostramos el escritorio durante la sesión. Las capturas del login y del arranque corresponden a sus respectivos repositorios. Una galería que muestre el mismo tema en todas las etapas encaja en Shiro Theme.

## Cómo mantener el manual

`manual/` contiene la documentación que se publica en GitHub. `docs/` está en `.gitignore` y queda para auditorías, borradores y notas locales.

Cada guía indica su propia **revisión**, **fecha** y **base de código**. La revisión cuenta las actualizaciones de ese documento. La base es el último commit del código que se tomó como referencia al revisarlo. Las revisiones del manual son independientes de la versión de AGS.

Para actualizar una guía, parte del hash de su encabezado y revisa solo los commits posteriores que afectan su tema. Por ejemplo, para la guía de diagnóstico:

```bash
git log --oneline 75674bb..HEAD -- app.ts scripts/ags scripts/ags-log lib/logger.ts
git diff 75674bb..HEAD -- app.ts scripts/ags scripts/ags-log lib/logger.ts
```

Actualiza los apartados afectados, sube la revisión de esa guía, cambia la fecha y apunta su base al commit de código revisado. Si un cambio de código y su documentación van en el mismo trabajo, puedes guardar primero el commit de código y usarlo como base en el commit de documentación. El índice cambia cuando cambia el mapa de guías.

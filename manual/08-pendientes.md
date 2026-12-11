# Pendientes de Shiro AGS

> Revisión del documento: **2** · Fecha: **2026-12-11** · Base de código: [`75674bb`](https://github.com/eusp/shiro-ags/commit/75674bbf8640012e302a74f383f1fe6d988e94a0)

## Pantallas y transmisión inalámbrica

- Retomar el panel para pantallas externas cuando se reactive este trabajo. El prototipo del commit `359ae03` permitía duplicar, extender y elegir resolución y frecuencia con reversión después de 15 segundos. Se retiró del menú. Si se recupera, queda probarlo desde el panel con HDMI físico y decidir si los cambios deben persistir al reiniciar.
- Evaluar un botón **Transmitir pantalla…** en el menú de AGS. Ya se comprobó que Chromium transmite la pantalla completa al receptor Chromecast del usuario. Validar qué integración puede abrir el selector de receptores y delegar la captura y la transmisión en una aplicación compatible. Comprobar también el audio si se requiere.

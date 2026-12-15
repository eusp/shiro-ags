import app from "ags/gtk4/app"
import { createRoot } from "gnim"
import { Astal, Gtk, Gdk } from "ags/gtk4"
import GLib from "gi://GLib"
import Gio from "gi://Gio"
import style from "./style.scss"
import TopBar from "./widget/TopBar"
import SideBar from "./widget/SideBar"
import RightMenu from "./widget/RightMenu"
import Notes, { toggleNotesFront } from "./widget/Notes"
import NotificationPopup from "./widget/Shared/NotificationPopup"
import BatteryAlertOverlay from "./widget/Shared/BatteryAlertOverlay"
import Battery from "./lib/battery"
import { log, measure, startWatchdog } from "./lib/logger"

// ─── Bootstrap theme CSS vars on startup ─────────────────────────────────────
// The SCSS is compiled with the current theme at build time, but we also inject
// CSS custom properties so that ThemeSelector can hot-reload colors at runtime.

function loadStartupTheme() {
    const shiroDir = `${GLib.get_home_dir()}/.config/shiro-theme`

    try {
        const [okSlug, slugBytes] = GLib.file_get_contents(`${shiroDir}/current-theme`)
        if (!okSlug) return
        const slug = new TextDecoder().decode(slugBytes).trim()

        const [okTheme, themeBytes] = GLib.file_get_contents(`${shiroDir}/themes/${slug}.json`)
        if (!okTheme) return
        const t = JSON.parse(new TextDecoder().decode(themeBytes))

        const c = (hex: string) => {
            if (!hex || hex.length < 7) return "0, 0, 0"
            return `${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)}`
        }

        const cssVars = `
* {
  --base: ${t.base}; --base-rgb: ${c(t.base)};
  --text: ${t.text}; --text-rgb: ${c(t.text)};
  --subtext0: ${t.subtext0}; --subtext0-rgb: ${c(t.subtext0)};
  --surface0: ${t.surface0}; --surface0-rgb: ${c(t.surface0)};
  --surface1: ${t.surface1}; --surface1-rgb: ${c(t.surface1)};
  --surface2: ${t.surface2}; --surface2-rgb: ${c(t.surface2)};
  --overlay0: ${t.overlay0}; --overlay0-rgb: ${c(t.overlay0)};
  --overlay1: ${t.overlay1}; --overlay1-rgb: ${c(t.overlay1)};
  --primary: ${t.primary}; --primary-rgb: ${c(t.primary)};
  --primary-alt: ${t.primaryAlt}; --primary-alt-rgb: ${c(t.primaryAlt)};
  --primary-muted: ${t.primaryMuted}; --primary-muted-rgb: ${c(t.primaryMuted)};
  --danger: ${t.danger}; --danger-rgb: ${c(t.danger)};
  --warning: ${t.warning}; --warning-rgb: ${c(t.warning)};
  --success: ${t.success}; --success-rgb: ${c(t.success)};
  --info: ${t.info}; --info-rgb: ${c(t.info)};
  --accent0: ${t.accent0}; --accent0-rgb: ${c(t.accent0)};
  --accent1: ${t.accent1}; --accent1-rgb: ${c(t.accent1)};
  --accent2: ${t.accent2}; --accent2-rgb: ${c(t.accent2)};
  --accent3: ${t.accent3}; --accent3-rgb: ${c(t.accent3)};
  --mantle: ${t.mantle}; --mantle-rgb: ${c(t.mantle)};
  --crust: ${t.crust}; --crust-rgb: ${c(t.crust)};
}
`
        const provider = new Gtk.CssProvider()
        try {
            provider.load_from_string(cssVars)
        } catch {
            const bytes = new TextEncoder().encode(cssVars)
            ;(provider as any).load_from_data(bytes, bytes.length)
        }

        const display = Gdk.Display.get_default()
        if (display) {
            Gtk.StyleContext.add_provider_for_display(
                display,
                provider,
                Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION + 1,
            )
        }
    } catch (e) {
        console.warn("shiro-theme: could not load startup theme vars", e)
    }
}

let prepareSharedWindows: (() => void) | undefined

app.start({
    css: style,
    // Lets you fire the low-battery overlay on demand for testing, e.g.:
    //   ags request battery-alert            (20%, non-critical)
    //   ags request battery-alert 5 critical
    requestHandler(argv: string[], response: (res: string) => void) {
        if (argv[0] === "battery-alert") {
            prepareSharedWindows?.()
            const pct = parseInt(argv[1] ?? "20", 10)
            const critical = argv[2] === "critical"
            ;(Battery.get_default() as any).emit("low-battery", pct, critical)
            response(`ok: ${critical ? "critical" : "low"} ${pct}%`)
            return
        }
        if (argv[0] === "notes") {
            prepareSharedWindows?.()
            toggleNotesFront()
            response("ok")
            return
        }
        response(`unknown request: ${argv.join(" ")}`)
    },
    main() {
        const stopWatchdog = startWatchdog()
        log("INFO", "lifecycle", `inicio en ${GLib.get_host_name()}`)
        app.connect("shutdown", () => {
            stopWatchdog()
            log("INFO", "lifecycle", "apagado")
        })
        measure("inicio", "tema", loadStartupTheme)
        const bars = new Map<Gdk.Monitor, { top: Astal.Window; side: Astal.Window; dispose: () => void }>()
        app.connect("shutdown", () => bars.forEach(windows => windows.dispose()))
        let nextWindowId = 0
        let primary: Gdk.Monitor | undefined
        let rightMenu: { window: Astal.Window; dispose: () => void } | undefined
        let sharedWindows: Astal.Window[] = []
        const restoreVisible = new Set<Astal.Window>()
        let sharedStartup = 0
        let disposeSharedWindows: (() => void) | undefined
        const initSharedWindows = () => {
            if (!primary || sharedWindows.length) return
            const monitor = primary
            // Una sola instancia mantiene las notas y evita reproducir cada
            // sonido de notificación una vez por pantalla.
            sharedWindows = createRoot(dispose => {
                disposeSharedWindows = dispose
                return [
                    measure("inicio", "notificaciones", () => NotificationPopup(monitor)),
                    measure("inicio", "alerta de batería", () => BatteryAlertOverlay(monitor)),
                    measure("inicio", "notas", () => Notes(monitor)),
                ]
            })
        }
        prepareSharedWindows = initSharedWindows
        app.connect("shutdown", () => {
            if (sharedStartup) GLib.source_remove(sharedStartup)
            prepareSharedWindows = undefined
            disposeSharedWindows?.()
            rightMenu?.dispose()
        })

        const syncMonitors = () => {
            const monitors = app.get_monitors()
            const connected = new Set(monitors)
            log("INFO", "lifecycle", `pantallas: ${monitors.map(m => m.get_connector() ?? "?").join(", ") || "ninguna"}`)
            for (const [monitor, windows] of bars) {
                if (connected.has(monitor)) continue
                windows.top.set_child(null)
                windows.top.destroy()
                windows.side.set_child(null)
                windows.side.destroy()
                windows.dispose()
                bars.delete(monitor)
            }

            if (!primary || !connected.has(primary)) primary = monitors[0]
            if (!primary) {
                rightMenu?.window.hide()
                sharedWindows.forEach(window => {
                    if (window.visible) restoreVisible.add(window)
                    window.hide()
                })
                return
            }

            if (rightMenu) {
                if (!connected.has(rightMenu.window.gdkmonitor)) {
                    rightMenu.window.hide()
                    rightMenu.window.gdkmonitor = primary
                }
                for (const window of sharedWindows) {
                    const visible = restoreVisible.delete(window) || window.visible
                    if (window.gdkmonitor !== primary) {
                        window.hide()
                        window.gdkmonitor = primary
                    }
                    if (visible) window.show()
                }
            } else {
                const monitor = primary
                rightMenu = createRoot(dispose => ({
                    dispose,
                    window: measure("inicio", "menú derecho", () => RightMenu(monitor)),
                }))
            }

            for (const monitor of monitors) {
                if (bars.has(monitor)) continue
                const id = ++nextWindowId
                const connector = monitor.get_connector() ?? "?"
                bars.set(monitor, createRoot(dispose => ({
                    dispose,
                    top: measure("barras", `superior ${connector}`, () => TopBar(monitor, `topbar-${id}`)),
                    side: measure("barras", `lateral ${connector}`, () => SideBar(monitor, `sidebar-${id}`)),
                })))
            }

            for (const [monitor, windows] of bars) {
                if (monitor === primary) {
                    windows.top.name = "topbar"
                    windows.side.name = "sidebar"
                }
            }
            if (!sharedWindows.length && !sharedStartup) {
                sharedStartup = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                    sharedStartup = 0
                    initSharedWindows()
                    return GLib.SOURCE_REMOVE
                })
            }
        }
        app.connect("notify::monitors", syncMonitors)
        syncMonitors()
    },
})

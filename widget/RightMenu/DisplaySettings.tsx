import { Gtk } from "ags/gtk4"
import { execAsync } from "ags/process"
import GLib from "gi://GLib?version=2.0"
import Hyprland from "../../lib/hyprland"
import { onUnroot } from "../Shared/onUnroot"

interface Monitor {
    id: number
    name: string
    description: string
    width: number
    height: number
    refreshRate: number
    scale: number
    x: number
    y: number
    disabled: boolean
    mirrorOf: string
    availableModes: string[]
}

const monitorList = async (): Promise<Monitor[]> =>
    JSON.parse(await execAsync(["hyprctl", "-j", "monitors", "all"]))

async function setMonitor(
    name: string, mode: string, position: string, scale: number, mirror: string, disabled: boolean,
) {
    if (!/^[\w.-]+$/.test(name) || (mirror && !/^[\w.-]+$/.test(mirror))) {
        throw new Error("Conector de pantalla inválido")
    }
    if (!/^(preferred|\d+x\d+@\d+(\.\d+)?(?:Hz)?)$/.test(mode) ||
        !/^(auto|-?\d+x-?\d+)$/.test(position) || !Number.isFinite(scale)) {
        throw new Error("Modo de pantalla inválido")
    }
    const rule = `hl.monitor({output="${name}",mode="${mode.replace(/Hz$/, "")}",position="${position}",scale=${scale},mirror="${mirror}",disabled=${disabled}})`
    const result = await execAsync(["hyprctl", "eval", rule])
    if (result.trim() !== "ok") throw new Error(result.trim() || "Hyprland rechazó el cambio")
}

const mirrorName = (monitor: Monitor, all: Monitor[]) =>
    all.find(m => String(m.id) === monitor.mirrorOf || m.name === monitor.mirrorOf)?.name ?? ""

export default function DisplaySettings() {
    const expander = new Gtk.Expander({ label: "Pantallas" })
    const box = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 6 })
    const output = new Gtk.ComboBoxText()
    const layout = new Gtk.ComboBoxText()
    const mode = new Gtk.ComboBoxText()
    const status = new Gtk.Label({ wrap: true, xalign: 0 })
    const apply = new Gtk.Button({ label: "Aplicar" })
    const keep = new Gtk.Button({ label: "Conservar" })
    const revert = new Gtk.Button({ label: "Revertir" })
    const confirmation = new Gtk.Box({ spacing: 6, visible: false })
    confirmation.append(keep)
    confirmation.append(revert)
    for (const child of [output, layout, mode, apply, confirmation, status]) box.append(child)
    expander.set_child(box)
    output.tooltip_text = "Pantalla externa"
    layout.tooltip_text = "Modo de pantalla"
    mode.tooltip_text = "Resolución y frecuencia"
    layout.append("extend", "Extender")
    layout.append("mirror", "Duplicar")
    apply.sensitive = false

    let monitors: Monitor[] = []
    let primary: Monitor | undefined
    let busy = false
    let refreshVersion = 0
    let timer = 0
    let rollback: (() => Promise<void>) | undefined

    function selectOutput() {
        const selected = monitors.find(m => m.name === output.get_active_id())
        mode.remove_all()
        apply.sensitive = Boolean(selected) && !busy
        if (!selected) return
        layout.set_active_id(mirrorName(selected, monitors) ? "mirror" : "extend")
        mode.append("preferred", "Resolución preferida")
        for (const value of new Set(selected.availableModes ?? [])) mode.append(value, value)
        const current = (selected.availableModes ?? []).find(value => {
            const [dimensions, frequency] = value.split("@")
            return dimensions === `${selected.width}x${selected.height}` &&
                Math.abs(parseFloat(frequency) - selected.refreshRate) < 0.06
        })
        mode.set_active_id(current ?? "preferred")
    }

    async function refresh() {
        const version = ++refreshVersion
        try {
            const current = await monitorList()
            if (version !== refreshVersion) return
            const selected = output.get_active_id()
            monitors = current
            const active = monitors.filter(m => !m.disabled && !mirrorName(m, monitors))
            primary = active.find(m => /^(eDP|LVDS|DSI)-/.test(m.name)) ?? active[0]
            output.remove_all()
            for (const monitor of monitors) {
                if (primary && monitor.name !== primary.name) {
                    output.append(monitor.name, monitor.description || monitor.name)
                }
            }
            if (!selected || !output.set_active_id(selected)) output.set_active(0)
            const found = Boolean(output.get_active_id())
            output.visible = layout.visible = mode.visible = apply.visible = found
            status.label = found ? "" : "Conecta una segunda pantalla."
        } catch (error) {
            if (version !== refreshVersion) return
            apply.sensitive = false
            status.label = String(error)
        }
    }

    const setBusy = (value: boolean) => {
        busy = value
        output.sensitive = layout.sensitive = mode.sensitive = !value
        apply.sensitive = !value && Boolean(output.get_active_id())
    }

    async function finish(save: boolean) {
        if (!rollback) return
        if (timer) GLib.source_remove(timer)
        timer = 0
        const restore = rollback
        rollback = undefined
        confirmation.visible = false
        try {
            if (!save) await restore()
            await refresh()
        } catch (error) {
            status.label = `No se pudo restaurar la pantalla. ${error}`
        } finally {
            setBusy(false)
        }
    }

    output.connect("changed", selectOutput)
    expander.connect("notify::expanded", () => {
        if (expander.expanded && !busy) void refresh()
    })
    const hypr = Hyprland.get_default()
    const displaysSignal = hypr.connect("displays-changed", () => {
        if (expander.get_mapped() && expander.expanded && !busy) void refresh()
    })
    expander.connect("map", () => {
        if (expander.expanded && !busy) void refresh()
    })
    onUnroot(expander, () => hypr.disconnect(displaysSignal))

    apply.connect("clicked", async () => {
        const selected = monitors.find(m => m.name === output.get_active_id())
        const requested = mode.get_active_id()
        if (!selected || !requested || !primary || busy) return
        const source = primary.name
        const oldMirror = mirrorName(selected, monitors)
        const nextMirror = layout.get_active_id() === "mirror" ? source : ""
        const scale = selected.scale || 1
        const position = `${selected.x}x${selected.y}`
        const previousMode = selected.width && selected.height
            ? `${selected.width}x${selected.height}@${selected.refreshRate}` : "preferred"
        setBusy(true)
        rollback = async () => {
            if (nextMirror && !oldMirror && !selected.disabled) {
                await setMonitor(selected.name, previousMode, position, scale, "", true)
            }
            await setMonitor(selected.name, previousMode, position, scale, oldMirror, selected.disabled)
        }
        try {
            // Hyprland may retain the mirrored Wayland output until it is re-enabled.
            if (oldMirror && !nextMirror) {
                await setMonitor(selected.name, requested, "auto", scale, "", true)
            }
            await setMonitor(
                selected.name, requested, oldMirror || selected.disabled ? "auto" : position,
                scale, nextMirror, false,
            )
            confirmation.visible = true
            let remaining = 15
            status.label = `Confirma el cambio en ${remaining} s.`
            timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
                if (--remaining > 0) {
                    status.label = `Confirma el cambio en ${remaining} s.`
                    return GLib.SOURCE_CONTINUE
                }
                timer = 0
                void finish(false)
                return GLib.SOURCE_REMOVE
            })
        } catch (error) {
            await finish(false)
            status.label = `No se pudo aplicar el cambio. ${error}`
        }
    })
    keep.connect("clicked", () => void finish(true))
    revert.connect("clicked", () => void finish(false))
    return expander
}

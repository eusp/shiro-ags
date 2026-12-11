import { Gtk } from "ags/gtk4"
import { execAsync } from "ags/process"
import GLib from "gi://GLib?version=2.0"
import GObject from "gi://GObject?version=2.0"

const POLL_MS = 2000
const DEBOUNCE_MS = 80

async function readBrightness() {
    const output = await execAsync(["brightnessctl", "-m", "-c", "backlight", "-l"])
    const [device, , current, , max] = output.trim().split("\n")[0].split(",")
    const value = Number(current) / Number(max)
    return device && Number.isFinite(value) ? { device, value } : null
}

export default function BrightnessControl() {
    if (!GLib.find_program_in_path("brightnessctl")) return <box />

    const icon = new Gtk.Image({
        iconName: "display-brightness-symbolic",
        cssClasses: ["toggle-icon"],
    })
    const slider = new Gtk.Scale({
        orientation: Gtk.Orientation.HORIZONTAL,
        draw_value: false,
        hexpand: true,
        cssClasses: ["toggle-slider"],
    })
    slider.set_range(0, 1)

    const row = new Gtk.Box({
        cssClasses: ["quick-settings-item", "brightness-control-item"],
        spacing: 12,
    })
    row.append(icon)
    row.append(slider)

    let device = ""
    let debounceId = 0
    let pollId = 0
    let reading = false
    let writing = false
    let pendingValue: number | null = null
    let revision = 0

    const refresh = async () => {
        if (reading || writing || debounceId) return
        reading = true
        const requestedAt = revision
        try {
            const brightness = await readBrightness()
            if (!row.get_mapped() || requestedAt !== revision) return
            device = brightness?.device ?? ""
            icon.visible = slider.visible = !!brightness
            if (brightness) {
                GObject.signal_handler_block(slider, handlerId)
                slider.set_value(brightness.value)
                GObject.signal_handler_unblock(slider, handlerId)
            }
        } catch {
            if (requestedAt === revision) icon.visible = slider.visible = false
        } finally {
            reading = false
        }
    }

    const write = async () => {
        if (writing || pendingValue === null || debounceId) return
        const value = pendingValue
        pendingValue = null
        writing = true
        try {
            await execAsync(["brightnessctl", "-d", device, "set", `${Math.round(value * 100)}%`])
        } catch (error) {
            logError(error as Error, "brightness: could not set backlight")
        } finally {
            writing = false
            if (pendingValue !== null) void write()
            else if (row.get_mapped()) void refresh()
        }
    }

    icon.visible = slider.visible = false
    const handlerId = slider.connect("value-changed", () => {
        if (!device) return
        revision++
        pendingValue = slider.get_value()
        if (debounceId) GLib.source_remove(debounceId)
        debounceId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, DEBOUNCE_MS, () => {
            debounceId = 0
            void write()
            return GLib.SOURCE_REMOVE
        })
    })

    row.connect("map", () => {
        void refresh()
        pollId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, POLL_MS, () => {
            void refresh()
            return GLib.SOURCE_CONTINUE
        })
    })
    row.connect("unmap", () => {
        if (pollId) GLib.source_remove(pollId)
        pollId = 0
    })
    return row
}

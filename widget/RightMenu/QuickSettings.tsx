import { Gtk } from "ags/gtk4"
import Clock from "./Clock"
import BrightnessControl from "./BrightnessControl"
import PerformancePanel from "./PerformancePanel"
import DisplaySettings from "./DisplaySettings"

// Red, Bluetooth, volumen y micrófono se manejan desde la topbar.
// El brillo solo aparece si hay pantalla con backlight (laptop).
export function QuickSettingsList() {
    return (
        <box
            orientation={Gtk.Orientation.VERTICAL}
            cssClasses={["quick-settings-list"]}
            spacing={4}
        >
            <BrightnessControl />
            <DisplaySettings />
            <PerformancePanel />
        </box>
    )
}

export default function QuickSettings() {
    return (
        <box
            orientation={Gtk.Orientation.VERTICAL}
            cssClasses={["quick-settings"]}
            spacing={16}
        >
            <Clock />
            <QuickSettingsList />
        </box>
    )
}

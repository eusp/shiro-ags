import { Gtk } from "ags/gtk4"
import GObject from "gi://GObject"
import { execAsync } from "ags/process"
import Wp from "../../lib/wp"

const wp = Wp.get_default()

export default function SoundControl() {
    const speaker = wp?.defaultSpeaker
    if (!speaker) return <box />

    const icon = new Gtk.Image({
        cssClasses: ["toggle-icon", "white-icon"]
    })

    const muteButton = new Gtk.Button({
        cssClasses: ["mute-button"],
        child: icon
    })

    const slider = new Gtk.Scale({
        orientation: Gtk.Orientation.HORIZONTAL,
        draw_value: false,
        hexpand: true,
        cssClasses: ["toggle-slider"]
    })

    slider.set_range(0, 1)
    const changeId = slider.connect("value-changed", () => {
        const val = slider.get_value()
        if (val > 0 && speaker.mute) {
            speaker.mute = false
        }
        speaker.set_volume(val)
    })

    const update = () => {
        icon.icon_name = speaker.mute ? "audio-volume-muted-symbolic" : (speaker.volumeIcon || "audio-volume-high-symbolic")
        GObject.signal_handler_block(slider, changeId)
        slider.set_value(speaker.mute ? 0 : speaker.volume)
        GObject.signal_handler_unblock(slider, changeId)
    }

    speaker.connect("notify::volume", update)
    speaker.connect("notify::mute", update)
    update()

    muteButton.connect("clicked", () => {
        speaker.mute = !speaker.mute
    })

    return (
        <box cssClasses={["quick-settings-item", "sound-control-item"]} spacing={12}>
            {muteButton}
            {slider}
            <button
                cssClasses={["arrow-button"]}
                onClicked={() => execAsync("pavucontrol").catch(() => { })}
            >
                <label label="" cssClasses={["toggle-arrow"]} />
            </button>
        </box>
    )
}

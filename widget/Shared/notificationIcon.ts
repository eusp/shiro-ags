import type Gtk from "gi://Gtk?version=4.0"
import Gio from "gi://Gio?version=2.0"
import GLib from "gi://GLib?version=2.0"

export function setNotificationIcon(image: Gtk.Image, icon: string) {
    if (icon.startsWith("file://") || GLib.path_is_absolute(icon)) {
        const file = icon.startsWith("file://") ? Gio.File.new_for_uri(icon) : Gio.File.new_for_path(icon)
        const path = file.get_path()
        if (path) {
            image.set_from_file(path)
            if (image.icon_name !== "image-missing") return
        }
        icon = ""
    }
    image.set_from_icon_name(icon || "dialog-information-symbolic")
}

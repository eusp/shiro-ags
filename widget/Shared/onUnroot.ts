import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"

// Los objetos que emiten señales pueden retener un widget incluso después
// de sacarlo de la ventana. Al perder la raíz, suelta esas suscripciones.
export function onUnroot(widget: Gtk.Widget, cleanup: () => void) {
    let rooted = !!widget.get_root()
    const id = widget.connect("notify::root", () => {
        if (widget.get_root()) rooted = true
        else if (rooted) {
            widget.disconnect(id)
            GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                cleanup()
                return GLib.SOURCE_REMOVE
            })
        }
    })
}

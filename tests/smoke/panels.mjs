import GLib from "gi://GLib"
import Gtk from "gi://Gtk?version=4.0"

function* widgets(widget) {
    yield widget
    for (let child = widget.get_first_child(); child; child = child.get_next_sibling())
        yield* widgets(child)
}

const trigger = GLib.build_filenamev([GLib.get_user_runtime_dir(), "test-panels"])
let clicked = false
GLib.timeout_add(GLib.PRIORITY_DEFAULT, 100, () => {
    if (!GLib.file_test(trigger, GLib.FileTest.EXISTS)) return GLib.SOURCE_CONTINUE
    const windows = Gtk.Window.list_toplevels()
    const bar = windows.find(window => window.get_mapped() && window.has_css_class("TopBar"))
    if (!bar) return GLib.SOURCE_CONTINUE

    const children = [...widgets(bar)]
    const workspaces = children.filter(widget => widget.has_css_class("ws-dot"))
    const first = workspaces[0]
    const second = workspaces[1]
    if (!clicked) {
        if (!first?.has_css_class("active")) return GLib.SOURCE_CONTINUE
        second.get_parent().emit("clicked")
        clicked = true
        return GLib.SOURCE_CONTINUE
    }
    if (!second.has_css_class("active") || first.has_css_class("active"))
        return GLib.SOURCE_CONTINUE

    const clock = children.find(widget => widget instanceof Gtk.MenuButton
        && widget.get_popover()?.has_css_class("clock-popover"))
    if (!clock) throw new Error("No se encontró el botón del calendario")
    const popover = clock.get_popover()
    clock.popup()
    if (!popover.get_mapped()) throw new Error("El calendario no se mostró")
    clock.popdown()
    if (popover.get_mapped()) throw new Error("El calendario no se cerró")

    print("Workspace y popover verificados.")
    return GLib.SOURCE_REMOVE
})

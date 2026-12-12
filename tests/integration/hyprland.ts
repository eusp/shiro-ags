import Gio from "gi://Gio"
import GLib from "gi://GLib"
import Hyprland from "../../lib/hyprland"

const runtime = GLib.getenv("XDG_RUNTIME_DIR")
if (!runtime || GLib.getenv("HYPRLAND_INSTANCE_SIGNATURE") !== "test") {
    throw new Error("Se requiere el entorno temporal de la prueba")
}

const directory = `${runtime}/hypr/test`
GLib.mkdir_with_parents(directory, 0o700)
const service = new Gio.SocketService()
service.add_address(Gio.UnixSocketAddress.new(`${directory}/.socket2.sock`), Gio.SocketType.STREAM, Gio.SocketProtocol.DEFAULT, null)

const connections: Gio.SocketConnection[] = []
service.connect("incoming", (_service, connection) => {
    connections.push(connection)
    return true
})
service.start()

function snapshot(internal: number, external: number, externalFocused = false) {
    GLib.file_set_contents(`${runtime}/monitors.json`, JSON.stringify([
        { name: "eDP-1", focused: !externalFocused, activeWorkspace: { id: internal, name: String(internal) } },
        { name: "HDMI-A-1", focused: externalFocused, activeWorkspace: { id: external, name: String(external) } },
    ]))
}

async function waitFor(predicate: () => boolean, message: string) {
    const deadline = GLib.get_monotonic_time() + 4_000_000
    while (!predicate()) {
        if (GLib.get_monotonic_time() >= deadline) throw new Error(message)
        await new Promise<void>(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, 20, () => {
            resolve()
            return GLib.SOURCE_REMOVE
        }))
    }
}

snapshot(1, 2)
const hyprland = Hyprland.get_default()
await waitFor(() => connections.length === 1 && hyprland.workspaceFor("HDMI-A-1").id === 2,
    "El socket o el snapshot inicial no se cargaron")

let changes = 0
hyprland.connect("notify::focused-workspace", () => changes++)
snapshot(1, 3, true)
const encode = (string: string) => new TextEncoder().encode(string)
const events = Uint8Array.from([
    ...encode("windowtitlev2>>aaa,"), 0xff, 0xfe, 0x0a,
    ...encode("focusedmon>>HDMI-A-1,3\nworkspace>>3\nworkspacev2>>3,3\n"),
])
connections[0].get_output_stream().write_all(events, null)
await waitFor(() => hyprland.focusedWorkspace.id === 3, "La ráfaga no actualizó el workspace después del UTF-8 inválido")
if (changes !== 1 || hyprland.workspaceFor("eDP-1").id !== 1) {
    throw new Error("Se emitieron cambios repetidos o se perdió el workspace de la otra pantalla")
}

connections[0].close(null)
snapshot(4, 3)
await waitFor(() => connections.length === 2 && hyprland.focusedWorkspace.id === 4,
    "La reconexión no recuperó el estado actual sin un nuevo evento")
service.stop()

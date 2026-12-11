import Gio from "gi://Gio"
import GLib from "gi://GLib"
import Notifd from "../../lib/notifd"

const name = "org.freedesktop.Notifications"
const path = "/org/freedesktop/Notifications"
const bus = Gio.DBus.session

function requireCheck(condition: unknown, description: string): asserts condition {
    if (!condition) throw new Error(description)
}

function call(method: string, parameters: GLib.Variant) {
    return new Promise<GLib.Variant>((resolve, reject) => {
        bus.call(name, path, name, method, parameters, null, Gio.DBusCallFlags.NONE, 2000, null, (_source, result) => {
            try {
                resolve(bus.call_finish(result))
            } catch (error) {
                reject(error)
            }
        })
    })
}

async function notify(summary: string, replace = 0, timeout = 5000) {
    const arguments_ = new GLib.Variant("(susssasa{sv}i)", ["Prueba", replace, "", summary, "", [], {}, timeout])
    return (await call("Notify", arguments_)).deep_unpack<[number]>()[0]
}

const daemon = Notifd.get_default()
await new Promise<void>(resolve => {
    const watch = Gio.bus_watch_name_on_connection(bus, name, Gio.BusNameWatcherFlags.NONE, () => {
        Gio.bus_unwatch_name(watch)
        resolve()
    }, null)
})

const closed: [number, number][] = []
const signal = bus.signal_subscribe(name, name, "NotificationClosed", path, null, Gio.DBusSignalFlags.NONE,
    (_bus, _sender, _path, _iface, _signal, data) => closed.push(data.deep_unpack<[number, number]>()),
)
async function waitForClose(id: number, expected: number) {
    for (let attempt = 0; attempt < 100; attempt++) {
        const event = closed.find(([closedId]) => closedId === id)
        if (event) {
            requireCheck(event[1] === expected, `Motivo de cierre incorrecto para ${id}`)
            return
        }
        await new Promise<void>(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, 20, () => {
            resolve()
            return GLib.SOURCE_REMOVE
        }))
    }
    throw new Error(`Falta NotificationClosed para ${id}`)
}

function savedHistory(): { id: number; summary: string }[] {
    const [, bytes] = GLib.file_get_contents(`${GLib.get_user_config_dir()}/ags/state/notifications.json`)
    return JSON.parse(new TextDecoder().decode(bytes))
}

const first = await notify("Primera")
requireCheck(await notify("Actualizada", first) === first, "El reemplazo cambió de ID")
requireCheck(savedHistory().length === 1 && savedHistory()[0].summary === "Actualizada", "El reemplazo no quedó guardado")
await call("CloseNotification", new GLib.Variant("(u)", [first]))
await waitForClose(first, 3)
requireCheck(savedHistory().length === 0, "CloseNotification no quitó la entrada del historial")

const expired = await notify("Expira", 0, 40)
await waitForClose(expired, 1)
requireCheck(savedHistory().some(item => item.id === expired), "La expiración quitó la entrada del historial")

const active = await notify("Sigue activa")
let clears = 0
daemon.connect("history-cleared", () => clears++)
daemon.dismissAll()
daemon.dismissAll()
await waitForClose(active, 2)
requireCheck(clears === 1 && savedHistory().length === 0, "El borrado masivo no dejó el historial vacío")
requireCheck(closed.length === 3, "Se emitieron señales de cierre duplicadas")
bus.signal_unsubscribe(signal)

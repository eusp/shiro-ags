import Gio from "gi://Gio"
import GLib from "gi://GLib"
import Tray from "../../lib/tray"

const bus = Gio.DBus.session
const watcher = "org.kde.StatusNotifierWatcher"
const first = "org.shiro.TestItem1"
const second = "org.shiro.TestItem10"
const itemPath = "/StatusNotifierItem"

function call(destination: string, path: string, iface: string, method: string, params: GLib.Variant) {
    return new Promise<GLib.Variant>((resolve, reject) => {
        bus.call(destination, path, iface, method, params, null, Gio.DBusCallFlags.NONE, 2000, null, (_source, result) => {
            try {
                resolve(bus.call_finish(result))
            } catch (error) {
                reject(error)
            }
        })
    })
}

const tray = Tray.get_default()
await new Promise<void>(resolve => {
    const watch = Gio.bus_watch_name_on_connection(bus, watcher, Gio.BusNameWatcherFlags.NONE, () => {
        Gio.bus_unwatch_name(watch)
        resolve()
    }, null)
})

const item = Gio.DBusExportedObject.wrapJSObject(`
<node>
  <interface name="org.kde.StatusNotifierItem">
    <property name="Id" type="s" access="read"/>
    <property name="Title" type="s" access="read"/>
    <property name="IconName" type="s" access="read"/>
  </interface>
</node>`, { Id: "test", Title: "Prueba", IconName: "applications-system" })
item.export(bus, itemPath)

const dbus = "org.freedesktop.DBus"
for (const name of [first, second]) {
    await call(dbus, "/org/freedesktop/DBus", dbus, "RequestName", new GLib.Variant("(su)", [name, 0]))
    await call(watcher, "/StatusNotifierWatcher", watcher, "RegisterStatusNotifierItem", new GLib.Variant("(s)", [name]))
}

async function waitForItems(expected: number) {
    for (let attempt = 0; attempt < 100; attempt++) {
        if (tray.items.length === expected) return
        await new Promise<void>(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, 20, () => {
            resolve()
            return GLib.SOURCE_REMOVE
        }))
    }
    throw new Error(`Se esperaban ${expected} iconos, quedan ${tray.items.length}`)
}

await waitForItems(2)
await call(dbus, "/org/freedesktop/DBus", dbus, "ReleaseName", new GLib.Variant("(s)", [first]))
await waitForItems(1)
if (tray.items[0].busName !== second) throw new Error("Se eliminó el icono con un nombre D-Bus parecido")
item.unexport()

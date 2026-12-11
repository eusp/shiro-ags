import Gio from "gi://Gio?version=2.0"

export function openProxy(
    bus: Gio.BusType, name: string, path: string, iface: string,
    flags = Gio.DBusProxyFlags.DO_NOT_AUTO_START,
): Promise<Gio.DBusProxy> {
    return new Promise((resolve, reject) => {
        Gio.DBusProxy.new_for_bus(bus, flags,
            null, name, path, iface, null, (_source, result) => {
                try {
                    resolve(Gio.DBusProxy.new_for_bus_finish(result))
                } catch (error) {
                    reject(error)
                }
            })
    })
}

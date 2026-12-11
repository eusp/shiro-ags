// Perfiles de energía de power-profiles-daemon por D-Bus (lo mismo que hace
// powerprofilesctl). Cambiarlos no pide contraseña desde la sesión del usuario.
import GLib from "gi://GLib?version=2.0"
import Gio from "gi://Gio?version=2.0"
import { openProxy } from "./dbus"

const BUS_NAME = "org.freedesktop.UPower.PowerProfiles"
const OBJECT_PATH = "/org/freedesktop/UPower/PowerProfiles"
const IFACE = "org.freedesktop.UPower.PowerProfiles"

export type Profile = "power-saver" | "balanced" | "performance"

export const PROFILE_LABEL: Record<string, string> = {
    "power-saver": "Ahorro de energía",
    "balanced": "Balanceado",
    "performance": "Rendimiento",
}

let proxy: Gio.DBusProxy | null = null
let connecting: Promise<Gio.DBusProxy | null> | null = null
const listeners = new Set<() => void>()

function connectProxy() {
    if (proxy) return Promise.resolve(proxy)
    if (!connecting) {
        connecting = openProxy(Gio.BusType.SYSTEM, BUS_NAME, OBJECT_PATH, IFACE, Gio.DBusProxyFlags.NONE)
            .then(p => {
                proxy = p
                const update = () => listeners.forEach(fn => fn())
                p.connect("g-properties-changed", update)
                p.connect("notify::g-name-owner", update)
                update()
                return p
            })
            .catch(e => {
                logError(e, "power-profiles: no se pudo conectar")
                return null
            })
            .finally(() => { connecting = null })
    }
    return connecting
}

// null si el servicio no existe (por ejemplo en la PC sin power-profiles-daemon)
export function activeProfile(): Profile | null {
    const v = proxy?.get_cached_property("ActiveProfile")
    return v ? (v.deep_unpack() as Profile) : null
}

export function availableProfiles(): Profile[] {
    const v = proxy?.get_cached_property("Profiles")
    if (!v) return []
    return (v.recursiveUnpack() as Array<{ Profile: Profile }>).map((p: any) => p.Profile as Profile)
}

export async function setProfile(profile: Profile) {
    const p = await connectProxy()
    if (!p?.get_name_owner()) return
    p.call(
        "org.freedesktop.DBus.Properties.Set",
        new GLib.Variant("(ssv)", [IFACE, "ActiveProfile", new GLib.Variant("s", profile)]),
        Gio.DBusCallFlags.NONE, -1, null,
        (_src: any, res: any) => {
            try { p.call_finish(res) } catch (e) { logError(e as Error, "power-profiles: no se pudo cambiar") }
        },
    )
}

// Ahorro → Balanceado → Rendimiento → Ahorro (solo los que existan)
export function cycleProfile() {
    const order: Profile[] = ["power-saver", "balanced", "performance"]
    const avail = availableProfiles()
    const list = order.filter(p => avail.includes(p))
    if (!list.length) return
    const cur = activeProfile()
    const next = list[(list.indexOf(cur as Profile) + 1) % list.length]
    setProfile(next)
}

export function onProfileChanged(fn: () => void) {
    listeners.add(fn)
    void connectProxy()
    return () => { listeners.delete(fn) }
}

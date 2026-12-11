// Lightweight stand-in for AstalNetwork: talks to NetworkManager over D-Bus
// directly instead of relying on astal's native binding (only available
// bundled with an old, unrelated astal-libs build that drifts out of sync
// with the system's actual astal version).
import GObject from "gi://GObject"
import GLib from "gi://GLib?version=2.0"
import Gio from "gi://Gio?version=2.0"
import { openProxy } from "./dbus"

const NM_BUS = "org.freedesktop.NetworkManager"
const NM_PATH = "/org/freedesktop/NetworkManager"
const NM_IFACE = "org.freedesktop.NetworkManager"
const DEVICE_IFACE = "org.freedesktop.NetworkManager.Device"
const WIRELESS_IFACE = "org.freedesktop.NetworkManager.Device.Wireless"
const AP_IFACE = "org.freedesktop.NetworkManager.AccessPoint"

// NetworkManager's own enums (NMConnectivityState / NMDeviceType / NMDeviceState).
export const Connectivity = { UNKNOWN: 0, NONE: 1, PORTAL: 2, LIMITED: 3, FULL: 4 }
const DEVICE_TYPE_ETHERNET = 1
const DEVICE_TYPE_WIFI = 2
const DEVICE_STATE_ACTIVATED = 100

Gio._promisify(Gio.DBusProxy.prototype, "call", "call_finish")
Gio._promisify(Gio.DBusConnection.prototype, "call", "call_finish")

function proxy(path: string, iface: string) {
    return openProxy(Gio.BusType.SYSTEM, NM_BUS, path, iface)
}

function readProp(p: Gio.DBusProxy | null, name: string): any {
    return p?.get_cached_property(name)?.deep_unpack() ?? null
}

function decodeSsid(bytes: number[] | null): string {
    if (!bytes || bytes.length === 0) return ""
    try {
        return new TextDecoder().decode(new Uint8Array(bytes))
    } catch {
        return ""
    }
}

function wifiIconForStrength(strength: number): string {
    const level = strength >= 80 ? "excellent" : strength >= 55 ? "good" : strength >= 30 ? "ok" : strength > 0 ? "weak" : "none"
    return `network-wireless-signal-${level}-symbolic`
}

export class AccessPoint {
    path: string
    ssid: string
    bssid: string
    strength: number
    security: number
    iconName: string

    constructor(p: Gio.DBusProxy) {
        this.path = p.get_object_path()
        this.ssid = decodeSsid(readProp(p, "Ssid"))
        this.bssid = readProp(p, "HwAddress") || ""
        this.strength = readProp(p, "Strength") || 0
        this.security = (readProp(p, "WpaFlags") || 0) + (readProp(p, "RsnFlags") || 0)
        this.iconName = wifiIconForStrength(this.strength)
    }
}

class WifiDevice extends GObject.Object {
    static {
        GObject.registerClass(
            {
                GTypeName: "ShiroNetworkWifi",
                Properties: {
                    "access-points": GObject.ParamSpec.jsobject("access-points", "", "", GObject.ParamFlags.READABLE),
                    ssid: GObject.ParamSpec.jsobject("ssid", "", "", GObject.ParamFlags.READABLE),
                    "icon-name": GObject.ParamSpec.jsobject("icon-name", "", "", GObject.ParamFlags.READABLE),
                },
            },
            this,
        )
    }

    private _proxy: Gio.DBusProxy
    private _proxySignal: number
    private _aps = new Map<string, { proxy: Gio.DBusProxy; signal: number }>()
    private _pending = new Set<string>()
    private _closed = false
    private _accessPoints: AccessPoint[] = []
    private _ssid = ""
    private _iconName = "network-wireless-offline-symbolic"

    constructor(device: Gio.DBusProxy) {
        super()
        this._proxy = device
        this._proxySignal = device.connect("g-properties-changed", () => this._syncAccessPoints())
        this._syncAccessPoints()
    }

    disposeDevice() {
        this._closed = true
        this._proxy.disconnect(this._proxySignal)
        for (const entry of this._aps.values()) entry.proxy.disconnect(entry.signal)
        this._aps.clear()
    }

    get access_points() {
        return this._accessPoints
    }

    get ssid() {
        return this._ssid
    }

    get iconName() {
        return this._iconName
    }

    async scan() {
        try {
            await this._proxy.call("RequestScan", new GLib.Variant("(a{sv})", [{}]),
                Gio.DBusCallFlags.NONE, 5000, null)
        } catch (e) {
            logError(e as Error, "network: scan failed")
        }
    }

    private _paths(): string[] {
        const paths: string[] = readProp(this._proxy, "AccessPoints") ?? []
        const active = readProp(this._proxy, "ActiveAccessPoint")
        return active && active !== "/" && !paths.includes(active) ? [...paths, active] : paths
    }

    private _syncAccessPoints() {
        const paths = new Set(this._paths())
        for (const [path, entry] of this._aps) {
            if (paths.has(path)) continue
            entry.proxy.disconnect(entry.signal)
            this._aps.delete(path)
        }

        for (const path of paths) {
            if (this._aps.has(path) || this._pending.has(path)) continue
            this._pending.add(path)
            void proxy(path, AP_IFACE).then(ap => {
                if (this._closed || !this._paths().includes(path)) return
                const signal = ap.connect("g-properties-changed", () => this._refresh())
                this._aps.set(path, { proxy: ap, signal })
                this._refresh()
            }).catch(e => logError(e, `network: could not read access point ${path}`))
                .finally(() => this._pending.delete(path))
        }
        this._refresh()
    }

    private _refresh() {
        const points = [...this._aps.values()].map(entry => new AccessPoint(entry.proxy))
        const activePath = readProp(this._proxy, "ActiveAccessPoint")
        const active = points.find(ap => ap.path === activePath)
        const ssid = active?.ssid ?? ""
        const icon = active?.iconName ?? "network-wireless-offline-symbolic"
        const pointsChanged = JSON.stringify(points) !== JSON.stringify(this._accessPoints)
        const ssidChanged = ssid !== this._ssid
        const iconChanged = icon !== this._iconName

        this._accessPoints = points
        this._ssid = ssid
        this._iconName = icon

        if (pointsChanged) this.notify("access-points")
        if (ssidChanged) this.notify("ssid")
        if (iconChanged) this.notify("icon-name")
    }
}

class Network extends GObject.Object {
    static {
        GObject.registerClass(
            {
                GTypeName: "ShiroNetwork",
                Properties: {
                    primary: GObject.ParamSpec.jsobject("primary", "", "", GObject.ParamFlags.READABLE),
                    wifi: GObject.ParamSpec.jsobject("wifi", "", "", GObject.ParamFlags.READABLE),
                    wired: GObject.ParamSpec.jsobject("wired", "", "", GObject.ParamFlags.READABLE),
                    connectivity: GObject.ParamSpec.jsobject("connectivity", "", "", GObject.ParamFlags.READABLE),
                    "wifi-enabled": GObject.ParamSpec.jsobject("wifi-enabled", "", "", GObject.ParamFlags.READABLE),
                },
            },
            this,
        )
    }

    static Connectivity = Connectivity
    static _instance: InstanceType<typeof Network> | null = null
    static get_default() {
        if (!Network._instance) Network._instance = new Network()
        return Network._instance
    }

    private _nmProxy: Gio.DBusProxy | null = null
    private _devices = new Map<string, { proxy: Gio.DBusProxy; signal: number }>()
    private _deviceProbes = new Set<string>()
    private _wifiPath: string | null = null
    private _wifiSignals: number[] = []
    private _wifiDevice: InstanceType<typeof WifiDevice> | null = null
    private _wiredActive = false
    private _connectivity = Connectivity.UNKNOWN
    private _primaryType: string | null = null
    private _wifiEnabled = true

    constructor() {
        super()
        void this._connect()
    }

    get wifi() {
        return this._wifiDevice && this._wifiDevice.ssid ? this._wifiDevice : null
    }

    // Unlike `wifi` (only set once actively connected to an SSID), this is
    // the wifi device as soon as it exists, so scan results / the AP list
    // are available while the radio is on but not yet connected to anything.
    get wifiDevice() {
        return this._wifiDevice
    }

    get wired() {
        return this._wiredActive
    }

    get connectivity() {
        return this._connectivity
    }

    get wifiEnabled() {
        return this._wifiEnabled
    }

    async setWifiEnabled(enabled: boolean) {
        try {
            const connection = this._nmProxy?.get_connection()
            if (!connection) return
            await connection.call(NM_BUS, NM_PATH, "org.freedesktop.DBus.Properties", "Set",
                new GLib.Variant("(ssv)", [NM_IFACE, "WirelessEnabled", new GLib.Variant("b", enabled)]),
                null, Gio.DBusCallFlags.NONE, 5000, null)
        } catch (e) {
            logError(e as Error, "network: could not toggle wifi radio")
        }
    }

    get primary(): { type: string; wifi: InstanceType<typeof WifiDevice> | null } | null {
        if (!this._primaryType) return null
        return { type: this._primaryType, wifi: this._primaryType === "WIFI" ? this._wifiDevice : null }
    }

    private async _connect() {
        try {
            this._nmProxy = await proxy(NM_PATH, NM_IFACE)
            const sync = () => {
                this._refresh()
                this._discoverDevices()
            }
            this._nmProxy.connect("g-properties-changed", sync)
            this._nmProxy.connect("notify::g-name-owner", sync)
            sync()
        } catch (e) {
            logError(e as Error, "network: could not connect to NetworkManager")
        }
    }

    private _devicePaths(): string[] {
        return readProp(this._nmProxy, "Devices") ?? []
    }

    private _discoverDevices() {
        const paths = new Set(this._devicePaths())
        if (this._wifiPath && !paths.has(this._wifiPath)) this._setWifi(null)
        for (const [path, entry] of this._devices) {
            if (paths.has(path)) continue
            entry.proxy.disconnect(entry.signal)
            this._devices.delete(path)
        }
        this._refreshWired()

        for (const path of paths) {
            if (this._devices.has(path) || this._deviceProbes.has(path)) continue
            this._deviceProbes.add(path)
            void proxy(path, DEVICE_IFACE).then(device => {
                if (!this._devicePaths().includes(path)) return
                const signal = device.connect("g-properties-changed", () => this._refreshWired())
                this._devices.set(path, { proxy: device, signal })
                this._refreshWired()
            }).catch(e => logError(e, `network: could not probe device ${path}`))
                .finally(() => {
                    this._deviceProbes.delete(path)
                    void this._connectWifi()
                })
        }
        void this._connectWifi()
    }

    private _connectingWifi = false

    private async _connectWifi() {
        if (this._wifiDevice || this._connectingWifi) return
        const path = this._devicePaths().find(path =>
            readProp(this._devices.get(path)?.proxy ?? null, "DeviceType") === DEVICE_TYPE_WIFI)
        if (!path) return

        this._connectingWifi = true
        try {
            const device = await proxy(path, WIRELESS_IFACE)
            if (this._devicePaths().includes(path)) this._setWifi(new WifiDevice(device), path)
        } catch (e) {
            logError(e as Error, `network: could not connect Wi-Fi device ${path}`)
        } finally {
            this._connectingWifi = false
            if (!this._devicePaths().includes(path)) void this._connectWifi()
        }
    }

    private _setWifi(device: WifiDevice | null, path: string | null = null) {
        const previous = this._wifiDevice
        if (previous) {
            this._wifiSignals.forEach(id => previous.disconnect(id))
            previous.disposeDevice()
        }

        this._wifiDevice = device
        this._wifiPath = path
        const update = () => {
            this.notify("wifi")
            this.notify("primary")
        }
        this._wifiSignals = device ? [
            device.connect("notify::ssid", update),
            device.connect("notify::icon-name", update),
            device.connect("notify::access-points", () => this.notify("wifi")),
        ] : []
        update()
    }

    private _refreshWired() {
        const active = [...this._devices.values()].some(({ proxy: device }) =>
            readProp(device, "DeviceType") === DEVICE_TYPE_ETHERNET &&
            readProp(device, "State") === DEVICE_STATE_ACTIVATED)
        if (active === this._wiredActive) return
        this._wiredActive = active
        this.notify("wired")
        // Prefer the wired link when it first comes up.
        if (active && this._wifiEnabled) void this.setWifiEnabled(false)
    }

    private _refresh() {
        const type = readProp(this._nmProxy, "PrimaryConnectionType") || ""
        const known: Record<string, string> = { "802-11-wireless": "WIFI", "802-3-ethernet": "WIRED" }
        this._primaryType = type ? known[type] || type.toUpperCase() : null
        this._connectivity = readProp(this._nmProxy, "Connectivity") ?? Connectivity.UNKNOWN

        const wifiEnabled = readProp(this._nmProxy, "WirelessEnabled")
        if (wifiEnabled !== null && wifiEnabled !== this._wifiEnabled) {
            this._wifiEnabled = wifiEnabled
            this.notify("wifi-enabled")
        }

        this.notify("primary")
        this.notify("connectivity")
    }
}

export default Network

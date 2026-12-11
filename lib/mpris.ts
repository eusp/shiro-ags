// Lightweight stand-in for AstalMpris: talks to MPRIS2 players over D-Bus
// directly instead of relying on astal's native binding (only available
// bundled with an old, unrelated astal-libs build that drifts out of sync
// with the system's actual astal version).
import GObject from "gi://GObject"
import GLib from "gi://GLib?version=2.0"
import Gio from "gi://Gio?version=2.0"
import { openProxy } from "./dbus"

const PLAYER_OBJECT_PATH = "/org/mpris/MediaPlayer2"
const PLAYER_IFACE = "org.mpris.MediaPlayer2.Player"
const POLL_MS = 3000
const NAME_PREFIX = "org.mpris.MediaPlayer2."

export const PlaybackStatus = { PLAYING: "Playing", PAUSED: "Paused", STOPPED: "Stopped" }

// GET_INVALIDATED_PROPERTIES: Spotify a veces avisa que Metadata cambió sin
// mandar el valor ("invalidated"), y sin este flag GDBusProxy la borra de la
// caché y no la vuelve a pedir: el título quedaba vacío.
class Player extends GObject.Object {
    static {
        GObject.registerClass(
            {
                GTypeName: "ShiroMprisPlayer",
                Properties: {
                    title: GObject.ParamSpec.jsobject("title", "", "", GObject.ParamFlags.READABLE),
                    artist: GObject.ParamSpec.jsobject("artist", "", "", GObject.ParamFlags.READABLE),
                    "art-url": GObject.ParamSpec.jsobject("art-url", "", "", GObject.ParamFlags.READABLE),
                    "playback-status": GObject.ParamSpec.jsobject("playback-status", "", "", GObject.ParamFlags.READABLE),
                },
            },
            this,
        )
    }

    busName: string
    private _proxy: Gio.DBusProxy
    private _title = ""
    private _artist = ""
    private _artUrl = ""
    private _length = 0 // µs, 0 si el reproductor no lo dice
    private _pollId = 0
    private _proxySignals: number[]
    private _playbackStatus: string = PlaybackStatus.STOPPED

    constructor(busName: string, proxy: Gio.DBusProxy) {
        super()
        this.busName = busName
        this._proxy = proxy
        this._proxySignals = [
            proxy.connect("g-properties-changed", () => this._refresh()),
            proxy.connect("notify::g-name-owner", () => this._refresh()),
        ]
        this._refresh()
        // Red de seguridad: si igual se pierde un aviso (Spotify recién
        // abierto quedaba sin título), se corrige leyendo todo cada POLL_MS.
        this._pollId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, POLL_MS, () => {
            this._poll()
            return GLib.SOURCE_CONTINUE
        })
    }

    // Lo llama Mpris cuando el reproductor se cierra.
    destroy() {
        if (this._pollId) GLib.source_remove(this._pollId)
        this._pollId = 0
        this._proxySignals.forEach(id => this._proxy.disconnect(id))
    }

    private _poll() {
        this._proxy.get_connection().call(
            this.busName,
            PLAYER_OBJECT_PATH,
            "org.freedesktop.DBus.Properties",
            "GetAll",
            new GLib.Variant("(s)", [PLAYER_IFACE]),
            null,
            Gio.DBusCallFlags.NONE,
            1000,
            null,
            (_c: any, res: any) => {
                try {
                    const [props] = this._proxy.get_connection().call_finish(res).recursiveUnpack() as [Record<string, any>]
                    this._apply(props.Metadata ?? {}, props.PlaybackStatus)
                } catch {
                    // El reproductor se cerró o no respondió: lo saca Mpris.
                }
            },
        )
    }

    get title() {
        return this._title
    }

    get artist() {
        return this._artist
    }

    get artUrl() {
        return this._artUrl
    }

    get length() {
        return this._length
    }

    get playbackStatus() {
        return this._playbackStatus
    }

    // Position no llega en PropertiesChanged (cambia todo el tiempo): hay
    // que pedirla. En µs; 0 si el reproductor no la da.
    position(): Promise<number> {
        return new Promise((resolve) => {
            this._proxy.get_connection().call(
                this.busName,
                PLAYER_OBJECT_PATH,
                "org.freedesktop.DBus.Properties",
                "Get",
                new GLib.Variant("(ss)", [PLAYER_IFACE, "Position"]),
                null,
                Gio.DBusCallFlags.NONE,
                1000,
                null,
                (_c: any, res: any) => {
                    try {
                        const [variant] = this._proxy.get_connection().call_finish(res).deep_unpack() as [GLib.Variant]
                        const value = variant.deep_unpack()
                        resolve(Number(value) || 0)
                    } catch {
                        resolve(0)
                    }
                },
            )
        })
    }

    play_pause() {
        this._call("PlayPause")
    }

    next() {
        this._call("Next")
    }

    previous() {
        this._call("Previous")
    }

    private _call(method: string) {
        try {
            this._proxy.call(method, null, Gio.DBusCallFlags.NONE, -1, null, null)
        } catch (e) {
            logError(e as Error, `mpris: ${method} failed`)
        }
    }

    private _refresh() {
        const metadataVariant = this._proxy.get_cached_property("Metadata")
        const statusVariant = this._proxy.get_cached_property("PlaybackStatus")
        const metadata = metadataVariant?.recursiveUnpack() as Record<string, unknown> | undefined
        this._apply(metadata ?? {}, statusVariant?.deep_unpack() as string | undefined)
    }

    // Avisa solo lo que cambió (el sondeo corre cada pocos segundos).
    private _apply(metadata: Record<string, any>, status: string | undefined) {
        const artist = metadata?.["xesam:artist"]
        const next = {
            title: metadata?.["xesam:title"] || "",
            artist: Array.isArray(artist) ? artist.join(", ") : artist || "",
            artUrl: metadata?.["mpris:artUrl"] || "",
            length: Number(metadata?.["mpris:length"]) || 0,
            status: status || PlaybackStatus.STOPPED,
        }
        const changed = (key: string, prev: unknown, value: unknown) => prev !== value && key
        const notify = [
            changed("title", this._title, next.title),
            changed("artist", this._artist, next.artist),
            changed("art-url", this._artUrl, next.artUrl),
            changed("playback-status", this._playbackStatus, next.status),
        ].filter(Boolean) as string[]

        this._title = next.title
        this._artist = next.artist
        this._artUrl = next.artUrl
        this._length = next.length
        this._playbackStatus = next.status
        for (const prop of notify) this.notify(prop)
    }
}

class Mpris extends GObject.Object {
    static {
        GObject.registerClass(
            {
                GTypeName: "ShiroMpris",
                Properties: {
                    players: GObject.ParamSpec.jsobject("players", "", "", GObject.ParamFlags.READABLE),
                },
            },
            this,
        )
    }

    static PlaybackStatus = PlaybackStatus
    static _instance: InstanceType<typeof Mpris> | null = null
    static get_default() {
        if (!Mpris._instance) Mpris._instance = new Mpris()
        return Mpris._instance
    }

    private _players = new Map<string, InstanceType<typeof Player>>()
    private _pendingPlayers = new Map<string, object>()

    constructor() {
        super()
        this._connect()
    }

    get players(): InstanceType<typeof Player>[] {
        return Array.from(this._players.values())
    }

    private async _addPlayer(name: string) {
        if (this._players.has(name) || this._pendingPlayers.has(name)) return
        const request = {}
        this._pendingPlayers.set(name, request)
        try {
            const proxy = await openProxy(Gio.BusType.SESSION, name, PLAYER_OBJECT_PATH, PLAYER_IFACE,
                Gio.DBusProxyFlags.GET_INVALIDATED_PROPERTIES | Gio.DBusProxyFlags.DO_NOT_AUTO_START)
            if (this._pendingPlayers.get(name) !== request || !proxy.get_name_owner()) return
            this._players.set(name, new Player(name, proxy))
            this.notify("players")
        } catch (error) {
            logError(error as Error, `mpris: could not connect to ${name}`)
        } finally {
            if (this._pendingPlayers.get(name) === request) this._pendingPlayers.delete(name)
        }
    }

    private _connect() {
        try {
            // Suscripción directa en la conexión (no un proxy en una variable
            // local): GJS recolectaba ese proxy al rato y NameOwnerChanged
            // dejaba de llegar, así que un Spotify abierto después de AGS
            // no aparecía hasta reiniciar el shell.
            const bus = Gio.DBus.session
            bus.signal_subscribe(
                "org.freedesktop.DBus",
                "org.freedesktop.DBus",
                "NameOwnerChanged",
                "/org/freedesktop/DBus",
                null,
                Gio.DBusSignalFlags.NONE,
                (_c, _sender, _path, _iface, _signal, params) => {
                    const [name, oldOwner, newOwner] = params.deep_unpack() as [string, string, string]
                    if (!name.startsWith(NAME_PREFIX)) return
                    const old = this._players.get(name)
                    if (oldOwner) this._pendingPlayers.delete(name)
                    if (old && oldOwner) {
                        old.destroy()
                        this._players.delete(name)
                        this.notify("players")
                    }
                    if (newOwner) void this._addPlayer(name)
                },
            )

            bus.call("org.freedesktop.DBus", "/org/freedesktop/DBus",
                "org.freedesktop.DBus", "ListNames", null, null,
                Gio.DBusCallFlags.NONE, 5000, null, (_bus, result) => {
                    try {
                        const [names] = bus.call_finish(result).deep_unpack() as [string[]]
                        for (const name of names) {
                            if (name.startsWith(NAME_PREFIX)) void this._addPlayer(name)
                        }
                    } catch (e) {
                        logError(e as Error, "mpris: could not list player names")
                    }
                })
        } catch (e) {
            logError(e as Error, "mpris: could not connect to session bus")
        }
    }
}

export default Mpris

// Lightweight stand-in for AstalWp: controls audio via `wpctl` (WirePlumber's
// own CLI) and watches `pactl subscribe` for change events, instead of
// relying on astal's native binding (only available bundled with an old,
// unrelated astal-libs build that drifts out of sync with the system's
// actual astal version). WirePlumber has no simple D-Bus API to talk to
// directly — this mirrors how most non-astal status bars integrate with it.
import GObject from "gi://GObject"
import GLib from "gi://GLib?version=2.0"
import Gio from "gi://Gio?version=2.0"

Gio._promisify(Gio.Subprocess.prototype, "communicate_utf8_async", "communicate_utf8_finish")

async function run(argv: string[]): Promise<string> {
    const proc = Gio.Subprocess.new(argv, Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE)
    const [stdout, stderr] = await proc.communicate_utf8_async(null, null)
    // WirePlumber can report a missing default endpoint even with exit status 0.
    if (argv[1] === "get-volume" && stderr?.includes("'-1' is not a valid ID")) return ""
    if (!proc.get_successful()) throw new Error(stderr?.trim() || `${argv.join(" ")} failed`)
    return stdout ?? ""
}

function volumeIconFor(volume: number, muted: boolean): string {
    if (muted || volume <= 0) return "audio-volume-muted-symbolic"
    if (volume < 0.34) return "audio-volume-low-symbolic"
    if (volume < 0.67) return "audio-volume-medium-symbolic"
    return "audio-volume-high-symbolic"
}

const VOLUME_RE = /Volume:\s*([\d.]+)/

class Endpoint extends GObject.Object {
    static {
        GObject.registerClass(
            {
                GTypeName: "ShiroWpEndpoint",
                Properties: {
                    volume: GObject.ParamSpec.jsobject("volume", "", "", GObject.ParamFlags.READWRITE),
                    mute: GObject.ParamSpec.jsobject("mute", "", "", GObject.ParamFlags.READWRITE),
                },
            },
            this,
        )
    }

    // 0 means "no default device found" — mirrors AstalWp's `.id !== 0` presence check.
    id = 0
    private _kind: "sink" | "source"
    private _volume = 0
    private _mute = false
    private _writes = new Map<string, string>()
    private _writing = false
    private _revision = 0
    private _refreshTimer = 0
    private _refreshing = false
    private _refreshPending = false

    constructor(kind: "sink" | "source") {
        super()
        this._kind = kind
    }

    get volume() {
        return this._volume
    }

    set volume(v: number) {
        this.set_volume(v)
    }

    get mute() {
        return this._mute
    }

    set mute(v: boolean) {
        this._write("set-mute", v ? "1" : "0")
        this._mute = v
        this.notify("mute")
    }

    get volumeIcon() {
        return volumeIconFor(this._volume, this._mute)
    }

    set_volume(v: number) {
        const clamped = Math.max(0, Math.min(1, v))
        this._write("set-volume", clamped.toFixed(2))
        this._volume = clamped
        this.notify("volume")
    }

    private _write(command: string, value: string) {
        this._revision++
        this._writes.set(command, value)
        if (!this._writing) void this._flushWrites()
    }

    private async _flushWrites() {
        this._writing = true
        // Mientras wpctl trabaja, conserva solo la posición más reciente
        // del deslizador y el último estado de silencio solicitado.
        for (const [command, value] of this._writes) {
            this._writes.delete(command)
            try {
                await run(["wpctl", command, this._target(), value])
            } catch (error) {
                logError(error as Error, `wp: ${command} failed`)
            }
        }
        this._writing = false
        this.scheduleRefresh()
    }

    scheduleRefresh() {
        this._refreshPending = true
        if (this._refreshing || this._refreshTimer || this._writing) return
        this._refreshTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 75, () => {
            this._refreshTimer = 0
            if (!this._writing) void this._refresh()
            return GLib.SOURCE_REMOVE
        })
    }

    private async _refresh() {
        this._refreshing = true
        this._refreshPending = false
        const revision = this._revision
        try {
            const out = await run(["wpctl", "get-volume", this._target()])
            if (revision !== this._revision) return
            const match = out.match(VOLUME_RE)
            const newId = match ? 1 : 0
            const newVolume = match ? parseFloat(match[1]) : 0
            const newMute = out.includes("[MUTED]")
            const presenceChanged = newId !== this.id
            const volumeChanged = newVolume !== this._volume
            const muteChanged = newMute !== this._mute
            this.id = newId
            this._volume = newVolume
            this._mute = newMute

            if (presenceChanged || volumeChanged) this.notify("volume")
            if (presenceChanged || muteChanged) this.notify("mute")
        } catch (error) {
            logError(error as Error, `wp: could not read ${this._kind} volume`)
        } finally {
            this._refreshing = false
            if (this._refreshPending) this.scheduleRefresh()
        }
    }

    private _target() {
        return this._kind === "sink" ? "@DEFAULT_AUDIO_SINK@" : "@DEFAULT_AUDIO_SOURCE@"
    }
}

class Wp extends GObject.Object {
    static {
        GObject.registerClass(
            {
                GTypeName: "ShiroWp",
            },
            this,
        )
    }

    static _instance: InstanceType<typeof Wp> | null = null
    static get_default() {
        if (!Wp._instance) Wp._instance = new Wp()
        return Wp._instance
    }

    defaultSpeaker: InstanceType<typeof Endpoint>
    defaultMicrophone: InstanceType<typeof Endpoint>

    constructor() {
        super()
        this.defaultSpeaker = new Endpoint("sink")
        this.defaultMicrophone = new Endpoint("source")
        this._watch()
    }

    private _listeners = new Set<(facilities: ReadonlySet<string>) => void>()
    private _facilities = new Set<string>()
    private _eventTimer = 0

    watchAudioChanges(listener: (facilities: ReadonlySet<string>) => void) {
        this._listeners.add(listener)
        return () => { this._listeners.delete(listener) }
    }

    private _publish(facility: string) {
        this._facilities.add(facility)
        if (this._eventTimer) return
        this._eventTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 75, () => {
            this._eventTimer = 0
            const facilities = this._facilities
            this._facilities = new Set()
            this._listeners.forEach(listener => listener(facilities))
            return GLib.SOURCE_REMOVE
        })
    }

    // Kept referenced so its stdin pipe stays open (see _watch).
    private _subscriber: Gio.Subprocess | null = null

    private _watch() {
        try {
            // `pactl subscribe` outlives the shell if spawned directly: every
            // restart or crash left one behind (reparented to systemd) until
            // pipewire-pulse hit its client limit and refused every connection
            // ("too many client application connections"), breaking volume,
            // the visualizer and audio routing. The wrapper kills it as soon
            // as our end of its stdin closes, which the kernel does when the
            // shell dies for any reason.
            const proc = Gio.Subprocess.new(
                // (fd 3: sh gives background jobs /dev/null as stdin.)
                ["env", "LC_ALL=C", "sh", "-c", "exec 3<&0; pactl subscribe 3<&- & p=$!; (cat <&3 >/dev/null; kill $p) >/dev/null & wait $p"],
                Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDIN_PIPE,
            )
            this._subscriber = proc
            this._publish("server")
            this.defaultSpeaker.scheduleRefresh()
            this.defaultMicrophone.scheduleRefresh()
            const stream = new Gio.DataInputStream({ base_stream: proc.get_stdout_pipe()! })

            const readLine = () => {
                stream.read_line_async(GLib.PRIORITY_DEFAULT, null, (_src: any, res: any) => {
                    let line: string | null
                    try {
                        ;[line] = stream.read_line_finish_utf8(res)
                    } catch (e) {
                        line = null
                    }
                    if (line === null) {
                        // `pactl subscribe` exited (e.g. PipeWire restarted): let
                        // the watcher go and start a new one.
                        proc.get_stdin_pipe()?.close(null)
                        this._subscriber = null
                        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 3000, () => {
                            this._watch()
                            return GLib.SOURCE_REMOVE
                        })
                        return
                    }

                    const facility = line.match(/ on (sink|source|server|sink-input|source-output|card)(?:\s|$)/)?.[1]
                    if (facility === "sink" || facility === "server") this.defaultSpeaker.scheduleRefresh()
                    if (facility === "source" || facility === "server") this.defaultMicrophone.scheduleRefresh()
                    if (facility) this._publish(facility)
                    readLine()
                })
            }

            readLine()
        } catch (e) {
            logError(e as Error, "wp: could not start pactl subscribe")
        }
    }
}

export default Wp

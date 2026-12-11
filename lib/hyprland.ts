// Lightweight stand-in for AstalHyprland, talking to Hyprland's own IPC
// (hyprctl + the .socket2.sock event stream) directly. AstalHyprland's native
// binding is only available bundled with an old, unrelated astal-libs build
// and drifts out of sync with the system's actual astal/Hyprland versions —
// this avoids that dependency entirely.
import { execAsync } from "ags/process"
import GObject from "gi://GObject"
import GLib from "gi://GLib?version=2.0"
import Gio from "gi://Gio?version=2.0"
import { log } from "./logger"

export interface HyprWorkspace {
    id: number
    name: string
}

async function hyprctlJson(...args: string[]): Promise<any> {
    try {
        return JSON.parse(await execAsync(["hyprctl", "-j", ...args]))
    } catch (e) {
        logError(e as Error, `hyprland: ${args[0]} failed`)
        return null
    }
}

const SNAPSHOT_EVENT = /^(workspace|focusedmon|activewindow|openwindow|closewindow|movewindow|windowtitle|activespecial|createworkspace|destroyworkspace|renameworkspace|moveworkspace|monitoradded|monitorremoved)(v2)?>>/

// Hyprland >= 0.55's `hyprctl dispatch <str>` evaluates <str> as Lua
// (`hl.dispatch(<str>)`) instead of the old flat "dispatcher name + args" CLI
// syntax. Translate the handful of classic dispatcher calls this file makes
// into their hl.dsp.* equivalents so callers below can keep passing the old
// (name, args) shape unchanged.
function luaStr(s: string): string {
    return `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`
}

function luaWorkspace(s: string): string {
    return /^-?\d+$/.test(s) ? s : luaStr(s)
}

function toLuaDispatchExpr(dispatcher: string, args: string): string | null {
    switch (dispatcher) {
        case "workspace":
            return `hl.dsp.focus({ workspace = ${luaWorkspace(args)} })`
        case "focuswindow":
            return `hl.dsp.focus({ window = ${luaStr(args)} })`
        case "togglefloating":
            return args
                ? `hl.dsp.window.float({ action = "toggle", window = ${luaStr(args)} })`
                : `hl.dsp.window.float({ action = "toggle" })`
        case "closewindow":
            return args ? `hl.dsp.window.close({ window = ${luaStr(args)} })` : `hl.dsp.window.close()`
        case "movetoworkspacesilent": {
            const [workspace, window] = args.split(/,(?=address:)/)
            return `hl.dsp.window.move({ workspace = ${luaWorkspace(workspace)}, follow = false, window = ${luaStr(window)} })`
        }
        case "movetoworkspace": {
            const [workspace, window] = args.split(/,(?=address:)/)
            return `hl.dsp.window.move({ workspace = ${luaWorkspace(workspace)}, window = ${luaStr(window)} })`
        }
        default:
            return null
    }
}

function hyprctlDispatch(dispatcher: string, args = "") {
    const expr = toLuaDispatchExpr(dispatcher, args)
    if (!expr) {
        logError(new Error(`unknown dispatcher "${dispatcher}"`), "hyprland: dispatch failed")
        return
    }
    execAsync(["hyprctl", "dispatch", expr])
        .then(output => {
            if (output.trim() !== "ok") throw new Error(output.trim() || "empty response")
        })
        .catch(error => logError(error, `hyprland: ${dispatcher} failed`))
}

export class Client {
    address: string
    class: string
    title: string
    workspace: HyprWorkspace
    focusHistoryID: number  // 0 = la enfocada ahora, 1 = la anterior…

    constructor(data: any) {
        this.address = data?.address || ""
        this.class = data?.class || ""
        this.title = data?.title || ""
        this.workspace = { id: data?.workspace?.id ?? 0, name: data?.workspace?.name ?? "" }
        this.focusHistoryID = data?.focusHistoryID ?? 999
    }

    focus() {
        hyprctlDispatch("focuswindow", `address:${this.address}`)
    }
}

class Hyprland extends GObject.Object {
    static {
        GObject.registerClass(
            {
                GTypeName: "ShiroHyprland",
                Signals: { "keyboard-changed": {}, "displays-changed": {} },
                Properties: {
                    monitors: GObject.ParamSpec.jsobject("monitors", "", "", GObject.ParamFlags.READABLE),
                    clients: GObject.ParamSpec.jsobject("clients", "clients", "clients", GObject.ParamFlags.READABLE),
                    "focused-client": GObject.ParamSpec.jsobject(
                        "focused-client", "focused-client", "focused-client", GObject.ParamFlags.READABLE,
                    ),
                    "focused-workspace": GObject.ParamSpec.jsobject(
                        "focused-workspace", "focused-workspace", "focused-workspace", GObject.ParamFlags.READABLE,
                    ),
                },
            },
            this,
        )
    }

    static _instance: InstanceType<typeof Hyprland> | null = null
    static get_default() {
        if (!Hyprland._instance) Hyprland._instance = new Hyprland()
        return Hyprland._instance
    }

    private _clients: Client[] = []
    private _focusedClient: Client | null = null
    private _focusedWorkspace: HyprWorkspace = { id: 1, name: "1" }
    private _monitorWorkspaces = new Map<string, HyprWorkspace>()
    private _refreshPending = false
    private _refreshing = false
    private _refreshTimer = 0
    private _connection: Gio.SocketConnection | null = null

    constructor() {
        super()
        this._scheduleRefresh()
        this._listen()
    }

    get clients() {
        return this._clients
    }

    get focusedClient() {
        return this._focusedClient
    }

    get focusedWorkspace() {
        return this._focusedWorkspace
    }

    get monitorWorkspaces(): ReadonlyMap<string, HyprWorkspace> {
        return this._monitorWorkspaces
    }

    workspaceFor(connector: string | null): HyprWorkspace {
        return (connector ? this._monitorWorkspaces.get(connector) : null) ?? this._focusedWorkspace
    }

    dispatch(dispatcher: string, args = "") {
        hyprctlDispatch(dispatcher, args)
    }

    async get_cursor_position(): Promise<{ x: number; y: number } | null> {
        const pos = await hyprctlJson("cursorpos")
        return Number.isFinite(pos?.x) && Number.isFinite(pos?.y) ? pos : null
    }

    private async _refresh() {
        this._refreshing = true
        this._refreshPending = false
        try {
            const [rawClients, rawActive, rawMonitors] = await Promise.all([
                hyprctlJson("clients"),
                hyprctlJson("activewindow"),
                hyprctlJson("monitors"),
            ])
            const clients = Array.isArray(rawClients) ? rawClients.map(c => new Client(c)) : this._clients
            const focused = rawActive === null ? this._focusedClient : rawActive.address
                ? clients.find(c => c.address === rawActive.address) ?? new Client(rawActive)
                : null
            const clientsChanged = JSON.stringify(clients) !== JSON.stringify(this._clients)
            const focusChanged = JSON.stringify(focused) !== JSON.stringify(this._focusedClient)
            let monitorChanged = false
            let workspaceChanged = false
            if (Array.isArray(rawMonitors)) {
                const workspaces = new Map<string, HyprWorkspace>()
                let focusedWorkspace = this._focusedWorkspace
                for (const monitor of rawMonitors) {
                    const current = monitor.activeWorkspace
                    // Al abrir un workspace especial, conserva el último normal de esa pantalla.
                    const workspace = current?.id > 0
                        ? { id: current.id, name: current.name }
                        : this._monitorWorkspaces.get(monitor.name)
                    if (!workspace) continue
                    workspaces.set(monitor.name, workspace)
                    if (monitor.focused) focusedWorkspace = workspace
                }
                monitorChanged = workspaces.size !== this._monitorWorkspaces.size ||
                    [...workspaces].some(([name, workspace]) => {
                        const previous = this._monitorWorkspaces.get(name)
                        return previous?.id !== workspace.id || previous?.name !== workspace.name
                    })
                workspaceChanged = focusedWorkspace.id !== this._focusedWorkspace.id ||
                    focusedWorkspace.name !== this._focusedWorkspace.name
                this._monitorWorkspaces = workspaces
                this._focusedWorkspace = focusedWorkspace
            }

            if (clientsChanged) this._clients = clients
            if (focusChanged) this._focusedClient = focused
            if (monitorChanged) this.notify("monitors")
            if (clientsChanged) this.notify("clients")
            if (focusChanged) this.notify("focused-client")
            if (workspaceChanged) this.notify("focused-workspace")
        } finally {
            this._refreshing = false
            if (this._refreshPending) this._scheduleRefresh()
        }
    }

    private _scheduleRefresh() {
        this._refreshPending = true
        if (this._refreshing || this._refreshTimer) return
        this._refreshTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 30, () => {
            this._refreshTimer = 0
            void this._refresh()
            return GLib.SOURCE_REMOVE
        })
    }

    private _listen() {
        const runtime = GLib.getenv("XDG_RUNTIME_DIR")
        const signature = GLib.getenv("HYPRLAND_INSTANCE_SIGNATURE")
        if (!runtime || !signature) return
        const address = Gio.UnixSocketAddress.new(`${runtime}/hypr/${signature}/.socket2.sock`)
        const client = new Gio.SocketClient()
        const decoder = new TextDecoder()

        const retry = () => {
            this._connection?.close_async(GLib.PRIORITY_DEFAULT, null, (connection, result) => {
                try { connection?.close_finish(result) } catch { /* already disconnected */ }
            })
            if (this._connection) log("WARN", "hyprland", "socket de eventos desconectado")
            this._connection = null
            GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 2, () => {
                connect()
                return GLib.SOURCE_REMOVE
            })
        }

        let connectedBefore = false
        const connect = () => client.connect_async(address, null, (_client, result) => {
            try {
                this._connection = client.connect_finish(result)
            } catch (e) {
                logError(e as Error, "hyprland: could not connect to event socket, retrying")
                retry()
                return
            }
            if (connectedBefore) log("INFO", "hyprland", "socket de eventos reconectado")
            connectedBefore = true
            const stream = new Gio.DataInputStream({ base_stream: this._connection.get_input_stream() })
            const readLine = () => stream.read_line_async(GLib.PRIORITY_DEFAULT, null, (_stream, result) => {
                try {
                    const [bytes] = stream.read_line_finish(result)
                    if (bytes) {
                        const line = decoder.decode(bytes)
                        if (SNAPSHOT_EVENT.test(line)) this._scheduleRefresh()
                            if (/^(monitoradded(v2)?|monitorremoved(v2)?|configreloaded)>>/.test(line)) this.emit("displays-changed")
                        if (/^(activelayout|configreloaded)>>/.test(line)) this.emit("keyboard-changed")
                        readLine()
                        return
                    }
                } catch (e) {
                    logError(e as Error, "hyprland: event socket read failed")
                }
                retry()
            })
            this._scheduleRefresh()
            this.emit("keyboard-changed")
            readLine()
        })
        connect()
    }
}

export default Hyprland

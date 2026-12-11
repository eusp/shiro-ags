import GLib from "gi://GLib?version=2.0"
import { execAsync } from "ags/process"
import Wp from "./wp"

export const remoteSink = "send_to_other"

const script = `${GLib.get_user_config_dir()}/ags/scripts/audio-route.sh`
const run = (command: "status" | "heal" | "send" | "local") => execAsync(["bash", script, command])

const listeners = new Set<() => void>()
let sending = false
let available = false
let busy = false
let pendingStatus: Promise<void> | undefined
let pendingHeal: Promise<void> | undefined
let statusTimer = 0
let unwatchAudio: (() => void) | undefined
let healTimer = 0

function notify() {
    for (const listener of listeners) listener()
}

function check() {
    if (busy || pendingStatus) return
    pendingStatus = refresh().finally(() => { pendingStatus = undefined })
}

async function refresh() {
    try {
        const status = (await run("status")).trim()
        const next = status === "send"
        const supported = status === "local" || next
        if (sending !== next || available !== supported) {
            sending = next
            available = supported
            if (!busy) notify()
        }
    } catch (error) {
        logError(error as Error, "audio-route: status")
    }
}

export function watchAudioRoute(listener: () => void) {
    if (listeners.size === 0) {
        unwatchAudio = Wp.get_default().watchAudioChanges(facilities => {
            if (facilities.has("server")) check()
        })
        // Respaldo para cambios del archivo de intención desde fuera del shell.
        statusTimer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 30, () => {
            void check()
            return GLib.SOURCE_CONTINUE
        })
        healTimer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 10, () => {
            if (sending && !busy && !pendingHeal) {
                pendingHeal = run("heal").then(result => {
                    if (result.startsWith("fixed")) print(`audio-route: ${result.trim()}`)
                }).catch(error => {
                    logError(error as Error, "audio-route: heal")
                }).finally(() => {
                    pendingHeal = undefined
                    check()
                })
            }
            return GLib.SOURCE_CONTINUE
        })
        void check()
    }
    listeners.add(listener)
    listener()
    return () => {
        listeners.delete(listener)
        if (listeners.size === 0) {
            unwatchAudio?.()
            GLib.source_remove(statusTimer)
            GLib.source_remove(healTimer)
        }
    }
}

async function change(action: () => Promise<unknown>) {
    if (busy) return
    busy = true
    notify()
    try {
        // Mantén disponible la selección durante el sondeo, pero serializa
        // los cambios de ruta para que heal no restaure una salida anterior.
        await pendingHeal
        await pendingStatus
        await action()
    } catch (error) {
        logError(error as Error, "audio-route: change")
    } finally {
        await refresh()
        busy = false
        notify()
    }
}

export const audioRoute = {
    get sending() { return sending },
    get available() { return available },
    get busy() { return busy },
    toggle: () => {
        if (!available) return
        const command = sending ? "local" : "send"
        return change(() => run(command))
    },
    selectLocal: (sink: string) => change(async () => {
        if (sending) await run("local")
        await execAsync(["pactl", "set-default-sink", sink])
    }),
}

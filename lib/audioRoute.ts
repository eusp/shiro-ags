import GLib from "gi://GLib?version=2.0"
import { execAsync } from "ags/process"

export const remoteSink = "send_to_other"

const script = `${GLib.get_user_config_dir()}/ags/scripts/audio-route.sh`
const run = (command: "status" | "heal" | "send" | "local") => execAsync(["bash", script, command])

const listeners = new Set<() => void>()
let sending = false
let busy = false
let pendingStatus: Promise<void> | undefined
let statusTimer = 0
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
        const next = (await run("status")).trim() === "send"
        if (sending !== next) {
            sending = next
            if (!busy) notify()
        }
    } catch (error) {
        logError(error as Error, "audio-route: status")
    }
}

export function watchAudioRoute(listener: () => void) {
    if (listeners.size === 0) {
        statusTimer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 2, () => {
            void check()
            return GLib.SOURCE_CONTINUE
        })
        healTimer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 10, () => {
            if (sending) void change(async () => {
                if (!sending) return
                const result = await run("heal")
                if (result.startsWith("fixed")) print(`audio-route: ${result.trim()}`)
            })
            return GLib.SOURCE_CONTINUE
        })
        void check()
    }
    listeners.add(listener)
    listener()
    return () => {
        listeners.delete(listener)
        if (listeners.size === 0) {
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
    get busy() { return busy },
    toggle: () => {
        const command = sending ? "local" : "send"
        return change(() => run(command))
    },
    selectLocal: (sink: string) => change(async () => {
        if (sending) await run("local")
        await execAsync(["pactl", "set-default-sink", sink])
    }),
}

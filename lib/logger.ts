import GLib from "gi://GLib"

type Level = "DEBUG" | "INFO" | "WARN" | "ERROR"

export function log(level: Level, component: string, message: string) {
    if (level === "DEBUG" && GLib.getenv("SHIRO_AGS_DEBUG") !== "1") return
    const line = `[${level}] [${component}] ${message}`
    if (level === "WARN" || level === "ERROR") printerr(line)
    else print(line)
}

export function measure<T>(component: string, stage: string, run: () => T): T {
    if (GLib.getenv("SHIRO_AGS_DEBUG") !== "1") return run()
    const start = GLib.get_monotonic_time()
    try {
        return run()
    } finally {
        const elapsed = (GLib.get_monotonic_time() - start) / 1000
        log("DEBUG", component, `${stage}: ${elapsed.toFixed(1)} ms`)
    }
}

export function startWatchdog() {
    const debug = GLib.getenv("SHIRO_AGS_DEBUG") === "1"
    let lastTick = GLib.get_monotonic_time()
    const startupEnd = debug ? lastTick + 2_000_000 : 0
    let startupMax = 0
    let intervalMs = debug ? 20 : 250
    let nextReport = 0
    const tick = (): boolean => {
        const now = GLib.get_monotonic_time()
        const lagMs = (now - lastTick) / 1000 - intervalMs
        lastTick = now
        if (lagMs > 100 && now >= nextReport) {
            log("WARN", "watchdog", `bucle principal retrasado ${Math.round(lagMs)} ms`)
            nextReport = now + 5_000_000
        }
        if (intervalMs === 20) {
            startupMax = Math.max(startupMax, lagMs)
            if (now >= startupEnd) {
                log("DEBUG", "watchdog", `retraso máximo en los primeros 2 s: ${startupMax.toFixed(1)} ms`)
                intervalMs = 250
                id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, intervalMs, tick)
                return GLib.SOURCE_REMOVE
            }
        }
        return GLib.SOURCE_CONTINUE
    }
    let id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, intervalMs, tick)
    return () => GLib.source_remove(id)
}

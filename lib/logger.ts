import GLib from "gi://GLib"

type Level = "DEBUG" | "INFO" | "WARN" | "ERROR"

export function log(level: Level, component: string, message: string) {
    if (level === "DEBUG" && GLib.getenv("SHIRO_AGS_DEBUG") !== "1") return
    const line = `[${level}] [${component}] ${message}`
    if (level === "WARN" || level === "ERROR") printerr(line)
    else print(line)
}

export function startWatchdog(intervalMs = 250, thresholdMs = 100) {
    let lastTick = GLib.get_monotonic_time()
    let nextReport = 0
    const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, intervalMs, () => {
        const now = GLib.get_monotonic_time()
        const lagMs = (now - lastTick) / 1000 - intervalMs
        lastTick = now
        if (lagMs > thresholdMs && now >= nextReport) {
            log("WARN", "watchdog", `bucle principal retrasado ${Math.round(lagMs)} ms`)
            nextReport = now + 5_000_000
        }
        return GLib.SOURCE_CONTINUE
    })
    return () => GLib.source_remove(id)
}

import Gio from "gi://Gio"
import GLib from "gi://GLib"
import GioUnix from "gi://GioUnix"

export function launchApp(app?: GioUnix.DesktopAppInfo | null, fallback?: string) {
    const filename = app?.get_filename()
    const gio = GLib.find_program_in_path("gio")
    const argv = filename && gio ? [gio, "launch", filename] : [fallback || app?.get_executable() || ""]
    if (!argv[0]) return

    try {
        const setsid = GLib.find_program_in_path("setsid")
        if (setsid) argv.unshift(setsid, "--")
        Gio.Subprocess.new(argv, Gio.SubprocessFlags.STDOUT_SILENCE | Gio.SubprocessFlags.STDERR_SILENCE)
    } catch (error) {
        logError(error as Error, `apps: could not launch ${filename || fallback}`)
    }
}

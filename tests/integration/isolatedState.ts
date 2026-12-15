import GLib from "gi://GLib"

const runtime = GLib.getenv("XDG_RUNTIME_DIR")
if (!runtime || runtime !== GLib.get_user_config_dir()) {
    throw new Error("La prueba necesita el entorno temporal de estado")
}

export const configDir = runtime

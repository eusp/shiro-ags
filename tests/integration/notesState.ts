import GLib from "gi://GLib"
import { getNotes, updateNotes } from "../../lib/notesStore"
import { parse, toTree } from "../../widget/Notes/outline"

const runtime = GLib.getenv("XDG_RUNTIME_DIR")
if (!runtime || runtime !== GLib.get_user_config_dir()) {
    throw new Error("La prueba necesita el entorno temporal de estado")
}
const legacy = `${runtime}/ags/notes.json`
const state = `${runtime}/ags/state/notes.json`

function saved() {
    const [, bytes] = GLib.file_get_contents(state)
    return JSON.parse(new TextDecoder().decode(bytes))
}

function check(condition: unknown, message: string): asserts condition {
    if (!condition) throw new Error(message)
}

const old = getNotes()
check(old.text === "Tareas:\n\t- [ ] Una" && old.width === 320, "No se cargó la nota histórica")
check(!GLib.file_test(legacy, GLib.FileTest.EXISTS) && saved().text === old.text,
    "El archivo antiguo no se migró")
const notes = toTree(parse(old.text).roots)
updateNotes({ notes, text: undefined, width: 400 }, 40)
updateNotes({ width: 420, showDone: true }, 40)
check(saved().width === 320, "El guardado diferido se ejecutó antes de tiempo")

const deadline = GLib.get_monotonic_time() + 2_000_000
while (saved().width !== 420) {
    check(GLib.get_monotonic_time() < deadline, "La última edición no llegó al disco")
    await new Promise<void>(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, 20, () => {
        resolve()
        return GLib.SOURCE_REMOVE
    }))
}

const result = saved()
check(result.text === undefined && result.showDone && JSON.stringify(result.notes) === JSON.stringify(notes),
    "La última edición perdió texto o preferencias durante la migración")

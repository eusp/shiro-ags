import { configDir } from "./isolatedState"
import GLib from "gi://GLib"
import { getNotes, updateNotes } from "../../lib/notesStore"
import pins from "../../lib/pins"

const state = `${configDir}/ags/state`

function check(condition: unknown, message: string): asserts condition {
    if (!condition) throw new Error(message)
}

function read(name: string) {
    const [, bytes] = GLib.file_get_contents(`${state}/${name}`)
    return new TextDecoder().decode(bytes)
}

const previous = getNotes()
check(previous.notes.length === 0 && !previous.showDone && previous.width === 260,
    "Notas no recuperó sus valores predeterminados")
check(pins.getMenu().length === 0 && pins.getSidebar().length === 0,
    "Pines no recuperó listas utilizables")
check(read("notes.json") === '{"notes": [' && read("pinned.json") === '{"menu": [',
    "Cargar estado corrupto sobrescribió los archivos antes de una edición")

updateNotes({ notes: [{ text: "Recuperada" }], showDone: true })
pins.toggleMenu("editor.desktop")
pins.toggleSidebar("terminal.desktop")

const notes = JSON.parse(read("notes.json"))
check(notes.notes[0].text === "Recuperada" && notes.showDone && notes.width === previous.width,
    "Notas no guardó el estado recuperado")
const storedPins = JSON.parse(read("pinned.json"))
check(storedPins.menu.join() === "editor.desktop" && storedPins.sidebar.join() === "terminal.desktop",
    "Pines no guardó el estado recuperado")

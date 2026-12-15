import { configDir } from "./isolatedState"
import GLib from "gi://GLib"
import pins from "../../lib/pins"
import { stateFile } from "../../lib/localState"

const legacy = `${configDir}/ags/pinned.json`
const state = `${configDir}/ags/state/pinned.json`

function check(condition: unknown, message: string): asserts condition {
    if (!condition) throw new Error(message)
}

function read(path: string) {
    const [, bytes] = GLib.file_get_contents(path)
    return new TextDecoder().decode(bytes)
}

const initial = JSON.stringify({ menu: ["bravo.desktop", "alfa.desktop"], sidebar: ["terminal.desktop"] })
check(!GLib.file_test(legacy, GLib.FileTest.EXISTS) && read(state) === initial,
    "El archivo antiguo no se trasladó intacto")
check(JSON.stringify({ menu: pins.getMenu(), sidebar: pins.getSidebar() }) === initial,
    "El servicio de pines perdió las entradas u orden histórico")
check(pins.isPinnedMenu("bravo") && pins.isPinnedSidebar("terminal"), "No se reconoció un ID sin sufijo")

pins.moveMenu("alfa.desktop", "bravo.desktop")
pins.toggleSidebar("editor.desktop")
GLib.file_set_contents(legacy, initial)
check(stateFile("pinned.json") === state && read(legacy) === initial,
    "La migración volvió a consumir el archivo antiguo")
const result = JSON.parse(read(state))
check(result.menu.join() === "alfa.desktop,bravo.desktop" && result.sidebar.join() === "terminal.desktop,editor.desktop",
    "El estado actual perdió cambios o se sobrescribió con el archivo antiguo")

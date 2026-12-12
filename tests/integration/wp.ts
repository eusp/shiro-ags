import GLib from "gi://GLib"
import Wp from "../../lib/wp"

const runtime = GLib.getenv("XDG_RUNTIME_DIR")
if (!runtime || ["pactl", "wpctl"].some(name => GLib.find_program_in_path(name) !== `${runtime}/${name}`)) {
    throw new Error("La prueba necesita pactl y wpctl simulados")
}
const trace = "wpctl-queries"
const sink = "@DEFAULT_AUDIO_SINK@"
const source = "@DEFAULT_AUDIO_SOURCE@"

function put(file: string, contents: string) {
    GLib.file_set_contents(`${runtime}/${file}`, contents)
}

function queries() {
    const [, bytes] = GLib.file_get_contents(`${runtime}/${trace}`)
    return new TextDecoder().decode(bytes).trim().split("\n").filter(Boolean)
}

function pause(ms: number) {
    return new Promise<void>(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve()
        return GLib.SOURCE_REMOVE
    }))
}

async function waitFor(predicate: () => boolean, message: string) {
    const deadline = GLib.get_monotonic_time() + 2_000_000
    while (!predicate()) {
        if (GLib.get_monotonic_time() >= deadline) throw new Error(message)
        await pause(20)
    }
}

function requireCheck(condition: unknown, message: string) {
    if (!condition) throw new Error(message)
}

put(trace, "")
const wp = Wp.get_default()
const { defaultSpeaker: speaker, defaultMicrophone: mic } = wp
const batches: ReadonlySet<string>[] = []
const unwatch = wp.watchAudioChanges(facilities => batches.push(facilities))
await waitFor(() => speaker.id === 1 && mic.id === 1 && batches.length === 1,
    "Faltó el estado inicial de los dispositivos")
requireCheck(speaker.volume === 0.6 && mic.volume === 0.25 && mic.mute, "Volumen o silencio inicial incorrecto")

put(trace, "")
put("no-mic", "")
put("events-1", [
    "Event 'change' on server #0",
    "Event 'change' on sink #42",
    "Event 'change' on source #17",
    "Event 'change' on source-output #62",
    "",
].join("\n").repeat(30))
await waitFor(() => mic.id === 0 && batches.length >= 2, "No se actualizó la ausencia del micrófono")
await pause(180)
const burst = queries()
requireCheck(batches.length === 2 && batches[1].size === 4, "La ráfaga no se entregó como un solo grupo")
requireCheck(burst.length === 2 && burst.includes(sink) && burst.includes(source),
    `Se esperaba una consulta por dispositivo durante la ráfaga: ${burst.join(", ")}`)
requireCheck(mic.volume === 0 && !mic.mute && speaker.id === 1, "El estado sin micrófono quedó incoherente")

put(trace, "")
put("events-2", [
    "Event 'change' on sink-input #10",
    "Event 'change' on source-output #11",
    "",
].join("\n").repeat(20))
await waitFor(() => batches.length >= 3, "Los eventos de flujos no llegaron a los suscriptores")
await pause(180)
requireCheck(batches.length === 3 && queries().length === 0, "Los cambios de flujos dispararon consultas de volumen")
unwatch()

import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import test from "node:test"

const project = fileURLToPath(new URL("../..", import.meta.url))

function runFixture(service, fakeCommands = []) {
    const temp = mkdtempSync(join(tmpdir(), "shiro-test-"))
    try {
        const entry = `tests/integration/${service}.ts`
        const bundle = join(temp, `${service}.mjs`)
        execFileSync(process.execPath, ["scripts/build.mjs", entry, bundle], { cwd: project })
        for (const name of fakeCommands) {
            const command = join(temp, name)
            copyFileSync(join(project, "tests/integration/fixtures", name), command)
            chmodSync(command, 0o700)
        }
        if (service === "notesState") {
            const config = join(temp, "ags")
            mkdirSync(config)
            writeFileSync(join(config, "notes.json"), JSON.stringify({ text: "Tareas:\n\t- [ ] Una", width: 320 }))
        }
        const result = spawnSync("dbus-run-session", ["--", "gjs", "-m", bundle], {
            env: {
                ...process.env,
                XDG_CONFIG_HOME: temp,
                XDG_RUNTIME_DIR: temp,
                GIO_USE_VFS: "local",
                ...(fakeCommands.length && { PATH: `${temp}:${process.env.PATH}` }),
                ...(service === "hyprland" && { HYPRLAND_INSTANCE_SIGNATURE: "test" }),
            },
            timeout: 10000,
            encoding: "utf8",
        })
        if (result.error) throw result.error
        assert.equal(result.status, 0, result.stderr || result.stdout)
        if (service === "wp") assert.doesNotMatch(result.stderr, /Translate ID error|wp: could not read/)
        if (result.stdout) process.stdout.write(result.stdout)
        if (result.stderr) process.stderr.write(result.stderr)
    } finally {
        rmSync(temp, { recursive: true, force: true })
    }
}

test("Notifd conserva el historial y emite cierres por D-Bus", () => runFixture("notifd"))
test("Tray conserva el icono de otro nombre D-Bus con el mismo prefijo", () => runFixture("tray"))
test("Hyprland sigue los workspaces tras eventos y reconexiones", () => runFixture("hyprland", ["hyprctl"]))
test("WirePlumber agrupa ráfagas y tolera la ausencia del micrófono", () => runFixture("wp", ["pactl", "wpctl"]))
test("Notas migra el archivo antiguo y persiste la última edición", () => runFixture("notesState"))

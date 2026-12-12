import { execFileSync } from "node:child_process"
import { chmodSync, copyFileSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import test from "node:test"

const project = fileURLToPath(new URL("../..", import.meta.url))

function runFixture(service, fakeHyprctl = false) {
    const temp = mkdtempSync(join(tmpdir(), "shiro-test-"))
    try {
        const entry = `tests/integration/${service}.ts`
        const bundle = join(temp, `${service}.mjs`)
        execFileSync(process.execPath, ["scripts/build.mjs", entry, bundle], { cwd: project })
        if (fakeHyprctl) {
            const command = join(temp, "hyprctl")
            copyFileSync(join(project, "tests/integration/fixtures/hyprctl"), command)
            chmodSync(command, 0o700)
        }
        execFileSync("dbus-run-session", ["--", "gjs", "-m", bundle], {
            env: {
                ...process.env,
                XDG_CONFIG_HOME: temp,
                XDG_RUNTIME_DIR: temp,
                GIO_USE_VFS: "local",
                ...(fakeHyprctl && { PATH: `${temp}:${process.env.PATH}`, HYPRLAND_INSTANCE_SIGNATURE: "test" }),
            },
            timeout: 10000,
            stdio: "inherit",
        })
    } finally {
        rmSync(temp, { recursive: true, force: true })
    }
}

test("Notifd conserva el historial y emite cierres por D-Bus", () => runFixture("notifd"))
test("Tray conserva el icono de otro nombre D-Bus con el mismo prefijo", () => runFixture("tray"))
test("Hyprland sigue los workspaces tras eventos y reconexiones", () => runFixture("hyprland", true))

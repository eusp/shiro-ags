import { execFileSync } from "node:child_process"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import test from "node:test"

const project = fileURLToPath(new URL("../..", import.meta.url))

function runFixture(service) {
    const temp = mkdtempSync(join(tmpdir(), "shiro-test-"))
    try {
        const entry = `tests/integration/${service}.ts`
        const bundle = join(temp, `${service}.mjs`)
        execFileSync(process.execPath, ["scripts/build.mjs", entry, bundle], { cwd: project })
        execFileSync("dbus-run-session", ["--", "gjs", "-m", bundle], {
            env: { ...process.env, XDG_CONFIG_HOME: temp, GIO_USE_VFS: "local" },
            timeout: 10000,
            stdio: "inherit",
        })
    } finally {
        rmSync(temp, { recursive: true, force: true })
    }
}

test("Notifd conserva el historial y emite cierres por D-Bus", () => runFixture("notifd"))
test("Tray conserva el icono de otro nombre D-Bus con el mismo prefijo", () => runFixture("tray"))

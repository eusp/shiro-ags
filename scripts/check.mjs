import { spawnSync } from "node:child_process"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
const tsc = require.resolve("typescript/bin/tsc")
const result = spawnSync(process.execPath, [tsc, "--noEmit", "--pretty", "false"], {
    encoding: "utf8",
})

if (result.error) throw result.error
if (result.stderr) process.stderr.write(result.stderr)
if (result.status !== 0) {
    const diagnostics = result.stdout.split("\n").filter(line => /error TS\d+/.test(line))
    // El AGS instalado aporta declaraciones externas con sus propios avisos.
    const local = diagnostics.filter(line => !line.includes("/share/ags/js/"))
    if (local.length || !diagnostics.length || result.stderr || result.signal) {
        if (local.length) console.error(local.join("\n"))
        else if (result.stdout) process.stderr.write(result.stdout)
        process.exitCode = 1
    }
}

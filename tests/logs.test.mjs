import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"

test("el registro conserva siete fechas y copia su salida", t => {
    const state = mkdtempSync(join(tmpdir(), "shiro-ags-test-"))
    t.after(() => rmSync(state, { recursive: true, force: true }))
    const logs = join(state, "shiro-ags", "logs")
    mkdirSync(logs, { recursive: true })
    const env = { ...process.env, TZ: "UTC", XDG_STATE_HOME: state }
    const day = offset => execFileSync("date", ["-d", `${offset} days ago`, "+%F"], { env, encoding: "utf8" }).trim()
    const expired = join(logs, `ags-${day(7)}.log`)
    const recent = join(logs, `ags-${day(6)}.log`)
    const unrelated = join(logs, "audio-route.log")
    for (const file of [expired, recent, unrelated]) writeFileSync(file, "")

    const output = execFileSync("bash", ["scripts/ags-log"], {
        env,
        input: "primera línea\nlínea sin salto final",
        encoding: "utf8",
    })
    assert.equal(output, "primera línea\nlínea sin salto final\n")
    assert.equal(existsSync(expired), false)
    assert.equal(existsSync(recent), true)
    assert.equal(existsSync(unrelated), true)
    const latest = join(logs, "latest.log")
    assert.match(readlinkSync(latest), /^ags-\d{4}-\d{2}-\d{2}\.log$/)
    const lines = readFileSync(latest, "utf8").trimEnd().split("\n")
    assert.match(lines[0], /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+0000 primera línea$/)
    assert.match(lines[1], / línea sin salto final$/)
})

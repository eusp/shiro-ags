import assert from "node:assert/strict"
import { test } from "node:test"
import { createAnalyzer, HOP, SAMPLE_RATE } from "../widget/SideBar/spectrum.ts"

const tone = (frequency) => Int16Array.from({ length: SAMPLE_RATE }, (_, i) =>
    12_000 * Math.sin(2 * Math.PI * frequency * i / SAMPLE_RATE),
)

test("un tono grave y uno agudo activan zonas distintas del espectro", () => {
    assert.equal(SAMPLE_RATE / HOP, 30)
    const peak = (frequency) => {
        const analyzer = createAnalyzer()
        assert.equal(analyzer.push(tone(frequency)), true)
        return analyzer.levels.indexOf(Math.max(...analyzer.levels))
    }
    assert.ok(Math.abs(peak(440) - peak(4_000)) > 10)
})

test("el analizador deja de pedir redibujados después de caer a silencio", () => {
    const analyzer = createAnalyzer()
    assert.equal(analyzer.push(new Int16Array(HOP)), false)
    assert.equal(analyzer.push(tone(440)), true)
    assert.equal(analyzer.push(new Int16Array(SAMPLE_RATE * 5)), true)
    assert.equal(analyzer.push(new Int16Array(HOP)), false)
    assert.ok(analyzer.levels.every(level => level === 0))
})

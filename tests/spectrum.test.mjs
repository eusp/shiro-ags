import assert from "node:assert/strict"
import { test } from "node:test"
import { createAnalyzer, HOP, SAMPLE_RATE } from "../widget/SideBar/spectrum.ts"

const tone = (frequency, amplitude = 12_000, length = SAMPLE_RATE) => Int16Array.from({ length }, (_, i) =>
    amplitude * Math.sin(2 * Math.PI * frequency * i / SAMPLE_RATE),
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

test("la ganancia automática se recupera gradualmente con audio más bajo", () => {
    const analyzer = createAnalyzer()
    const level = () => Math.max(...analyzer.levels)
    analyzer.push(tone(440))
    assert.ok(level() > 0.95)

    analyzer.push(tone(440, 600))
    const afterDrop = level()
    assert.ok(afterDrop > 0.2 && afterDrop < 0.6, `nivel tras la caída: ${afterDrop}`)

    analyzer.push(tone(440, 600, SAMPLE_RATE * 8))
    assert.ok(level() > afterDrop + 0.5, `nivel tras adaptarse: ${level()}`)

    // Una señal intermedia restablece enseguida la referencia. Si se
    // desactiva el ataque de la ganancia, la señal suave sigue saturada.
    analyzer.push(tone(440, 6_000, HOP * 5))
    analyzer.push(tone(440, 600, HOP * 12))
    assert.ok(level() < 0.7, `nivel tras el pulso: ${level()}`)
})

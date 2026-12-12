import assert from "node:assert/strict"
import test from "node:test"
import { mdToRich, richToMd } from "../widget/Notes/markdown.ts"
import { isDoneNode, isSubnoteNode, nodeTitle, parse, toText, toTree } from "../widget/Notes/outline.ts"

test("el formato combinado y los caracteres Unicode sobreviven a la conversión", () => {
    const markdown = "## - [x] 🌙 **_revisión_** y `a_b`"
    const rich = mdToRich(markdown)
    assert.equal(rich.kind, "checked")
    assert.equal(rich.heading, 2)
    assert.equal(rich.content, "🌙 revisión y a_b")
    assert.deepEqual(rich.spans.map(({ from, to, style }) => [rich.content.slice(from, to), style]), [
        ["revisión", "bold"],
        ["revisión", "italic"],
        ["a_b", "code"],
    ])
    const segments = [
        { text: "🌙 ", styles: new Set() },
        { text: "revisión", styles: new Set(["bold", "italic"]) },
        { text: " y ", styles: new Set() },
        { text: "a_b", styles: new Set(["code"]) },
    ]
    assert.equal(richToMd({ ...rich, segments, subnote: false }), markdown)
})

test("las marcas quedan fuera de los espacios al guardar una cita", () => {
    const markdown = richToMd({
        kind: "bullet",
        heading: 0,
        quote: true,
        subnote: false,
        segments: [
            { text: " tachado ", styles: new Set(["strike"]) },
            { text: "resto", styles: new Set() },
        ],
    })
    assert.equal(markdown, "> -  ~~tachado~~ resto")
    assert.deepEqual(mdToRich(markdown), {
        kind: "bullet", heading: 0, quote: true, content: "tachado resto",
        spans: [{ from: 0, to: 7, style: "strike" }],
    })
})

test("las notas con CRLF conservan subnotas, líneas en blanco y casillas", () => {
    const text = "- **Tareas**:\r\n\t- [x] Una\r\n\r\n\t- Pendientes:\r\n        - [ ] Dos\r\nFuera"
    const { roots, lines } = parse(text)
    const tree = toTree(roots)
    assert.deepEqual(tree, [
        {
            text: "- **Tareas**:",
            children: [
                { text: "- [x] Una" },
                { text: "" },
                { text: "- Pendientes:", children: [{ text: "- [ ] Dos" }] },
            ],
        },
        { text: "Fuera" },
    ])
    assert.equal(roots[0].end, 4)
    assert.equal(lines[2].parent, roots[0])
    assert.equal(lines[4].parent, lines[3])
    assert.ok(isSubnoteNode(tree[0]))
    assert.equal(nodeTitle(tree[0]), "Tareas")
    assert.ok(isDoneNode(tree[0].children[0]))
    assert.ok(!isDoneNode(tree[0].children[2].children[0]))
    assert.deepEqual(toTree(parse(toText(tree)).roots), tree)
})

import assert from "node:assert/strict"
import { test } from "node:test"
import { describeClipboardEntry } from "../widget/TopBar/clipboardEntry.ts"

const describe = (text) => describeClipboardEntry(text, "/home/prueba")

test("el historial compacta el texto y limita el tamaño de la vista previa", () => {
    assert.deepEqual(describe("  Hola\t mundo\n "), {
        icon: "format-justify-left-symbolic", label: "Hola mundo", sub: "",
    })
    assert.equal(describe("x".repeat(100)).label, "x".repeat(80))
})

test("el historial identifica enlaces y rutas locales", () => {
    assert.deepEqual(describe("https://www.example.org/a?q=test"), {
        icon: "web-browser-symbolic", label: "example.org/a?q=test", sub: "",
    })
    for (const path of ["/home/prueba/Docs/notas.txt", "file:///home/prueba/Docs/notas.txt", "~/Docs/notas.txt"]) {
        assert.deepEqual(describe(path), {
            icon: "text-x-generic-symbolic", label: "notas.txt", sub: "~/Docs/",
        })
    }
    assert.equal(describe("/home/prueba-compartida/notas.txt").sub, "/home/prueba-compartida/")
})

test("el historial distingue imágenes y otros datos binarios de cliphist", () => {
    assert.deepEqual(describe("[[ binary data 13.4 KiB png 1280x720 ]]"), {
        icon: "image-x-generic-symbolic", label: "Imagen PNG", sub: "1280 × 720 · 13.4 KiB",
    })
    assert.deepEqual(describe("[[ binary data 4 KiB ]]"), {
        icon: "application-x-executable-symbolic", label: "Datos binarios", sub: "4 KiB",
    })
})

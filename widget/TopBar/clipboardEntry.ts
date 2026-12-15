// Cómo mostrar cada entrada de cliphist: imagen, archivo o texto.
export function describeClipboardEntry(text: string, homeDir: string): { icon: string; label: string; sub: string } {
    const image = text.match(/^\[\[ binary data ([\d.]+ \w+) (\w+) (\d+x\d+) \]\]$/)
    if (image) {
        const [, size, format, dimensions] = image
        return {
            icon: "image-x-generic-symbolic",
            label: `Imagen ${format.toUpperCase()}`,
            sub: `${dimensions.replace("x", " × ")} · ${size}`,
        }
    }
    if (text.startsWith("[[ binary data")) {
        return {
            icon: "application-x-executable-symbolic",
            label: "Datos binarios",
            sub: text.replace(/^\[\[ binary data |\]\]$/g, "").trim(),
        }
    }

    const trimmed = text.trim()
    if (/^(\/|~\/|file:\/\/)\S+$/.test(trimmed)) {
        const path = trimmed.replace(/^file:\/\//, "")
        const name = path.split("/").filter(Boolean).pop() || path
        const parent = path.slice(0, path.length - name.length)
        const dir = parent.startsWith(`${homeDir}/`) ? `~${parent.slice(homeDir.length)}` : parent
        return { icon: "text-x-generic-symbolic", label: name, sub: dir }
    }
    if (/^https?:\/\//.test(trimmed)) {
        return { icon: "web-browser-symbolic", label: trimmed.replace(/^https?:\/\/(www\.)?/, ""), sub: "" }
    }
    return { icon: "format-justify-left-symbolic", label: trimmed.replace(/\s+/g, " ").substring(0, 80), sub: "" }
}

import { onUnroot } from "../Shared/onUnroot"
import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import Gio from "gi://Gio"
import { execAsync } from "ags/process"
import Wp from "../../lib/wp"
import Bluetooth, { btLog } from "../../lib/bluetooth"
import { MenuPopover } from "../Shared/MenuPopover"
import { stateFile } from "../../lib/localState"

const DEVICES_FILE = stateFile("bt-devices.json")

interface SavedDevice {
    name: string
    address: string
    icon: string
}

const devicesFile = Gio.File.new_for_path(DEVICES_FILE)
const readDevices = (): SavedDevice[] => {
    try {
        const [, contents] = devicesFile.load_contents(null)
        const data = JSON.parse(new TextDecoder().decode(contents))
        return Array.isArray(data) ? data.filter(device =>
            typeof device?.address === "string" && typeof device.name === "string" && typeof device.icon === "string") : []
    } catch {
        return []
    }
}

let savedDevices = readDevices()
let pendingSave: SavedDevice[] | null = null
let saving = false
const loadDevices = () => savedDevices

const flushDevices = () => {
    if (saving || pendingSave === null) return
    const contents = new TextEncoder().encode(JSON.stringify(pendingSave, null, 2))
    pendingSave = null
    saving = true
    devicesFile.replace_contents_async(contents, null, false, Gio.FileCreateFlags.REPLACE_DESTINATION,
        null, (_file, result) => {
            try {
                devicesFile.replace_contents_finish(result)
            } catch (error) {
                logError(error as Error, "bluetooth: no se pudo guardar el historial")
            } finally {
                saving = false
                flushDevices()
            }
        })
}

const writeDevices = (devices: SavedDevice[]) => {
    savedDevices = devices
    pendingSave = devices
    flushDevices()
}

// Guarda al frente (más reciente primero) para que "Anteriores" quede ordenado por uso.
const saveDevice = (device: SavedDevice) => {
    const first = savedDevices[0]
    if (first?.address === device.address && first.name === device.name && first.icon === device.icon) return
    writeDevices([device, ...savedDevices.filter(saved => saved.address !== device.address)])
}

const forgetDevice = (address: string) => {
    const remaining = savedDevices.filter(device => device.address !== address)
    if (remaining.length !== savedDevices.length) writeDevices(remaining)
}

let widgetCount = 0

// "[TV] Samsung AU8000" → "Samsung AU8000"
const cleanName = (n: string) => n.replace(/^\[[^\]]*\]\s*/, "")

export default function BluetoothIndicator() {
    const bt = Bluetooth.get_default()
    if (!bt) return new Gtk.Box()

    // Hay un widget por barra: el número dice de cuál viene cada línea
    const widgetId = ++widgetCount
    const log = (msg: string) => btLog(`#${widgetId} ${msg}`)
    log(`widget creado (AGS pid ${Gio.Credentials.new().get_unix_pid()})`)

    const icon = new Gtk.Image()
    // "HFP" en naranja cuando los auriculares están en manos libres (mono,
    // 16 kHz): así se sabe al instante por qué suena mal.
    const hfpLabel = new Gtk.Label({ label: "HFP", cssClasses: ["bt-hfp-label"], visible: false })
    const iconBox = new Gtk.Box({ spacing: 3 })
    iconBox.append(icon)
    iconBox.append(hfpLabel)
    const menubutton = new Gtk.MenuButton({ child: iconBox })

    let isScanning = false
    let currentDiscovered: Map<string, SavedDevice> = new Map()

    // Mismo esquema que Network.tsx: una fila de estado + una fila de
    // control arriba (tamaño estable, nunca cambian de alto), y todo lo
    // que puede aparecer/desaparecer (mensajes, dispositivos) vive dentro
    // del scrolled de abajo, que tiene alto fijo. El popover vive en una
    // superficie de layer-shell: si el contenido cambia de tamaño total
    // después de abierto, Hyprland lo descarta en vez de redimensionarlo,
    // así que todo lo dinámico tiene que quedar contenido ahí adentro.
    const statusIcon = new Gtk.Image({ iconName: "bluetooth-disabled-symbolic", pixelSize: 18 })
    const statusIconBox = new Gtk.Box({ cssClasses: ["conn-card-icon"], valign: Gtk.Align.CENTER, halign: Gtk.Align.CENTER })
    statusIconBox.append(statusIcon)
    // Ícono centrado en el círculo; hexpand fijo en false para que no se propague
    statusIcon.set_hexpand(true)
    statusIcon.set_halign(Gtk.Align.CENTER)
    statusIconBox.set_hexpand(false)
    const statusLine = new Gtk.Label({ label: "", xalign: 0, ellipsize: 3, maxWidthChars: 20, cssClasses: ["conn-card-title"] })
    const statusSub = new Gtk.Label({ label: "", xalign: 0, cssClasses: ["conn-card-sub"] })
    const statusTexts = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, valign: Gtk.Align.CENTER, hexpand: true })
    statusTexts.append(statusLine)
    statusTexts.append(statusSub)
    const statusInner = new Gtk.Box({ spacing: 10 })
    statusInner.append(statusIconBox)
    statusInner.append(statusTexts)
    // Con un dispositivo conectado, la tarjeta lo desconecta al hacer clic
    // Botones de la tarjeta: micrófono de los auriculares y desconectar.
    // Aparecen solo si aplican; el círculo del ícono fija el alto de la
    // tarjeta, así que mostrarlos u ocultarlos no la hace crecer.
    const micBtn = new Gtk.Button({
        cssClasses: ["popover-icon-btn", "conn-card-btn"],
        iconName: "audio-input-microphone-symbolic",
        valign: Gtk.Align.CENTER,
        tooltipText: "Micrófono de los auriculares (el sonido pasa a mono, de baja calidad)",
    })
    const disconnectBtn = new Gtk.Button({
        cssClasses: ["popover-icon-btn", "conn-card-btn", "dangerous"],
        iconName: "window-close-symbolic",
        valign: Gtk.Align.CENTER,
        tooltipText: "Desconectar",
    })
    statusInner.append(micBtn)
    statusInner.append(disconnectBtn)
    const statusRow = new Gtk.Box({ cssClasses: ["conn-card"] })
    statusRow.append(statusInner)
    statusInner.hexpand = true

    const powerSwitch = new Gtk.Switch({
        valign: Gtk.Align.CENTER,
        halign: Gtk.Align.END,
        cssClasses: ["compact-switch"],
        tooltipText: "Encender o apagar Bluetooth",
    })

    const scanSpinner = new Gtk.Spinner({ visible: false })
    const scanIcon = new Gtk.Image({ iconName: "system-search-symbolic" })
    const scanBtn = new Gtk.Button({
        cssClasses: ["popover-icon-btn"],
        tooltipText: "Buscar dispositivos",
        valign: Gtk.Align.CENTER,
        child: (() => {
            const b = new Gtk.Box({ spacing: 4 })
            b.append(scanIcon)
            b.append(scanSpinner)
            return b
        })()
    })

    // "Dispositivos" con el botón de buscar a la derecha
    const devicesTitle = new Gtk.Label({ label: "Dispositivos", xalign: 0, hexpand: true, cssClasses: ["popover-section-title"] })
    const devicesHeader = new Gtk.Box({ spacing: 4, cssClasses: ["popover-section-row"] })
    devicesHeader.append(devicesTitle)
    devicesHeader.append(scanBtn)

    // ─── Modo de los auriculares: música (A2DP) ↔ micrófono (manos libres) ──
    // El cambio automático de WirePlumber está desactivado (se colgaba al
    // cambiar con varias apps sonando), así que el micrófono se activa aquí.
    // La fila está siempre (solo se desactiva) para que el popover no cambie
    // de alto: Hyprland lo descarta si crece después de abierto.
    const modeSwitch = new Gtk.Switch({
        valign: Gtk.Align.CENTER,
        halign: Gtk.Align.END,
        hexpand: true,
        cssClasses: ["compact-switch"],
        sensitive: false,
    })
    micBtn.connect("clicked", () => modeSwitch.set_active(!modeSwitch.active))

    type BtCard = { name: string; active: string; a2dp: string | null; headset: string | null }
    let card: BtCard | null = null
    let syncingMode = false

    const readCard = async (addresses: string[]): Promise<BtCard | null> => {
        let out = ""
        try { out = await execAsync(["pactl", "list", "cards"]) } catch { return null }
        const cardNames = new Set(addresses.map(address => `bluez_card.${address.replace(/:/g, "_").toUpperCase()}`))
        for (const block of out.split(/^Card #/m)) {
            const name = block.match(/^\s*Name: (bluez_card\.\S+)/m)?.[1]
            if (!name || !cardNames.has(name)) continue
            const active = block.match(/^\s*Active Profile: (\S+)/m)?.[1] ?? ""
            // El de mayor prioridad de cada tipo (AAC > SBC-XQ > SBC; mSBC > CVSD)
            const best = (prefix: string) => {
                let top: string | null = null, topPrio = -1
                for (const m of block.matchAll(/^\s+([\w-]+): .*priority: (\d+), available: yes/gm)) {
                    if (m[1].startsWith(prefix) && +m[2] > topPrio) { top = m[1]; topPrio = +m[2] }
                }
                return top
            }
            return { name, active, a2dp: best("a2dp-sink"), headset: best("headset-head-unit") }
        }
        return null
    }

    const connectedAddresses = () => bt.isPowered
        ? bt.devices.filter(device => device.connected).map(device => device.address).sort()
        : []
    let readingCard = false
    let readAgain = false
    let destroyed = false
    const syncMode = async () => {
        if (destroyed) return
        if (readingCard) {
            readAgain = true
            return
        }
        readingCard = true
        const addresses = connectedAddresses()
        const nextCard = addresses.length ? await readCard(addresses) : null
        readingCard = false
        if (destroyed) return
        if (readAgain || connectedAddresses().join() !== addresses.join()) {
            readAgain = false
            void syncMode()
            return
        }
        card = nextCard
        const hfp = !!card?.active.startsWith("headset")
        hfpLabel.visible = hfp
        if (hfp) iconBox.add_css_class("bt-hfp")
        else iconBox.remove_css_class("bt-hfp")
        menubutton.tooltipText = hfp
            ? "Auriculares en manos libres: micrófono activo, sonido mono de baja calidad"
            : ""
        syncingMode = true
        modeSwitch.sensitive = !!(card?.a2dp && card?.headset)
        modeSwitch.set_active(hfp)
        micBtn.visible = modeSwitch.sensitive
        hfp ? micBtn.add_css_class("on") : micBtn.remove_css_class("on")
        syncingMode = false
    }

    modeSwitch.connect("notify::active", () => {
        if (syncingMode || !card) return
        const target = modeSwitch.active ? card.headset : card.a2dp
        if (!target) return
        log(`modo de auriculares → ${target}`)
        execAsync(["pactl", "set-card-profile", card.name, target])
            .catch((e) => showError(`No se pudo cambiar el modo: ${e}`))
            .finally(() => syncMode())
    })

    const unwatchAudio = Wp.get_default().watchAudioChanges(facilities => {
        if (facilities.has("card") || facilities.has("server")) void syncMode()
    })

    // Aviso breve de error (falla al conectar/emparejar), se oculta solo.
    // Vive dentro del scrolled de alto fijo, así que mostrarlo/ocultarlo
    // no cambia el tamaño total del popover.
    const statusLabel = new Gtk.Label({
        label: "",
        cssClasses: ["bt-status-error"],
        wrap: true,
        xalign: 0,
        visible: false,
    })
    let statusHideId = 0
    const showError = (msg: string) => {
        log(`aviso en el widget: ${msg}`)
        if (statusHideId) GLib.source_remove(statusHideId)
        statusLabel.label = msg
        statusLabel.visible = true
        statusHideId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 4000, () => {
            statusLabel.visible = false
            statusHideId = 0
            return GLib.SOURCE_REMOVE
        })
    }

    // Un solo listener de por vida: lee el dispositivo conectado al momento
    // del clic en vez de cerrar sobre un valor capturado en update().
    disconnectBtn.connect("clicked", () => {
        const connected = (bt.devices || []).find((d: any) => d.connected)
        log(`botón [conectado] → desconectar ${connected ? `${connected.name} (${connected.address})` : "(no hay ninguno conectado)"}`)
        if (connected) connected.disconnect_device(null)
    })

    // Slots para anteriormente conectados (del JSON)
    const savedSectionLabel = new Gtk.Label({
        label: "Anteriores",
        xalign: 0,
        cssClasses: ["popover-section-title"],
        visible: false,
    })
    const makeSlot = () => {
        const slotIcon = new Gtk.Image({ iconName: "bluetooth-symbolic" })
        const slotName = new Gtk.Label({ label: "", halign: Gtk.Align.START, hexpand: true, ellipsize: 3 })
        const connectInner = new Gtk.Box({ spacing: 8 })
        connectInner.append(slotIcon)
        connectInner.append(slotName)
        // Solo este botón lleva el hover de "popover-item" — antes la fila
        // entera también lo tenía, y se veían dos hovers superpuestos al
        // pasar el mouse (el de la fila y el nativo del botón "flat").
        const connectBtn = new Gtk.Button({ child: connectInner, cssClasses: ["popover-item"], hexpand: true })
        const forgetBtn = new Gtk.Button({ iconName: "edit-delete-symbolic", cssClasses: ["popover-icon-btn", "dangerous", "bt-forget"], tooltipText: "Olvidar", valign: Gtk.Align.CENTER })
        const row = new Gtk.Box({ spacing: 4, visible: false })
        row.append(connectBtn)
        row.append(forgetBtn)

        const slot = { row, slotIcon, slotName, connectBtn, forgetBtn, address: "" }

        connectBtn.connect("clicked", async () => {
            // Se leen antes de esperar: updateSavedSlots puede reasignar la fila mientras tanto
            const { address } = slot
            const name = slot.slotName.label
            if (!address) return
            log(`botón [Anteriores] → conectar ${name} (${address})`)
            connectBtn.sensitive = false
            const ok = await connectSaved(address)
            connectBtn.sensitive = true
            log(`botón [Anteriores] ${name}: ${ok ? "conectado" : "no se pudo conectar"}`)
            if (!ok) showError(`No se pudo conectar a ${name}`)
        })
        forgetBtn.connect("clicked", async () => {
            const { address } = slot
            const name = slot.slotName.label
            if (!address) return
            // Olvidar también borra el emparejamiento en BlueZ, no solo la fila de Anteriores
            const dev = findDevice(address)
            log(`botón [Anteriores] → olvidar ${name} (${address}): ${dev ? "se borra de BlueZ y de bt-devices.json" : "BlueZ no lo tiene, solo se borra de bt-devices.json"}`)
            if (dev && bt.adapter) {
                forgetBtn.sensitive = false
                const error = await bt.adapter.remove_device(dev.path)
                forgetBtn.sensitive = true
                if (error) showError(`No se pudo borrar ${name} de BlueZ`)
            }
            forgetDevice(address)
            updateSavedSlots()
        })

        return slot
    }
    const savedSlots = Array.from({ length: 10 }, makeSlot)
    const devicesEmpty = new Gtk.Label({ label: "", cssClasses: ["popover-empty"], vexpand: true, valign: Gtk.Align.CENTER, heightRequest: 120 })

    // Slots para dispositivos del scan
    const scanSectionLabel = new Gtk.Label({
        label: "Disponibles",
        xalign: 0,
        cssClasses: ["popover-section-title"],
        visible: false,
    })
    const makeScanSlot = () => {
        const slotIcon = new Gtk.Image({ iconName: "bluetooth-symbolic" })
        const slotName = new Gtk.Label({ label: "", halign: Gtk.Align.START, hexpand: true, ellipsize: 3 })
        const inner = new Gtk.Box({ spacing: 8 })
        inner.append(slotIcon)
        inner.append(slotName)
        const connectBtn = new Gtk.Button({ child: inner, cssClasses: ["popover-item"], hexpand: true })
        // "+" en la misma columna que el basurero de los guardados y la lupa
        const addBtn = new Gtk.Button({ iconName: "list-add-symbolic", cssClasses: ["popover-icon-btn", "bt-add"], tooltipText: "Emparejar y conectar", valign: Gtk.Align.CENTER })
        const row = new Gtk.Box({ spacing: 4, visible: false })
        row.append(connectBtn)
        row.append(addBtn)
        addBtn.connect("clicked", () => connectBtn.emit("clicked"))

        const slot = { row, slotIcon, slotName, connectBtn, address: "" }

        connectBtn.connect("clicked", async () => {
            // Se leen antes de esperar: mientras empareja, BlueZ marca el
            // dispositivo como conectado, updateScanSlots lo saca de la lista y
            // vacía la dirección de esta fila (el connect salía sin dirección).
            const { address } = slot
            const name = slot.slotName.label
            const dev = currentDiscovered.get(address)
            if (!address) return
            log(`botón [Disponibles] → emparejar y conectar ${name} (${address})`)
            connectBtn.sensitive = false
            await pairDevice(address)
            const connected = await connectDevice(address)
            connectBtn.sensitive = true
            log(`botón [Disponibles] ${name}: ${connected ? "conectado, se guarda en Anteriores" : "no se pudo conectar"}`)
            if (!connected) {
                showError(`No se pudo conectar a ${name}`)
                return
            }
            if (dev) saveDevice(dev)
            updateSavedSlots()
            updateScanSlots()
        })

        return slot
    }
    const scanSlots = Array.from({ length: 5 }, makeScanSlot)

    const getConnectedAddress = () =>
        (bt.devices || []).find((d: any) => d.connected)?.address

    // Si BlueZ tiene el dispositivo registrado (emparejado o recién descubierto)
    const isKnown = (address: string) =>
        (bt.devices || []).some((d: any) => d.address === address)

    const findDevice = (address: string) =>
        (bt.devices || []).find((d: any) => d.address === address)

    // Emparejar puede fallar solo porque ya estaba emparejado antes;
    // lo que de verdad importa es si después conecta.
    // Con el adaptador en Pairable=false, BlueZ empareja sin guardar la clave
    // (el kernel queda sin "bondable") y los M100 rechazan después cualquier
    // perfil (pruebas 3 y 4). Se enciende solo mientras dura el emparejamiento,
    // como hacen los paneles de Bluetooth de GNOME o KDE.
    const pairDevice = async (address: string) => {
        const dev = findDevice(address)
        if (!dev) return log(`emparejar ${address}: BlueZ no lo tiene`)
        const adapter = bt.adapter
        const wasPairable = adapter?.pairable ?? false
        log(`emparejar ${dev.name}: adaptador Pairable=${wasPairable}${wasPairable ? "" : ", se enciende mientras empareja"}`)
        if (adapter && !wasPairable) await adapter.set_pairable(true)
        await dev.pair()
        if (adapter && !wasPairable) await adapter.set_pairable(false)
    }

    // Audio primero: con los M100, Connect espera ~21 s al perfil Hands-Free,
    // que no responde, y al vencer BlueZ corta todo el enlace antes de llegar
    // a A2DP (prueba 3). Si A2DP falla (o el dispositivo no es de audio), se
    // intenta Connect con todos los perfiles.
    const connectDevice = async (address: string) => {
        const dev = findDevice(address)
        if (!dev) {
            log(`conectar ${address}: BlueZ no lo tiene`)
            return false
        }
        if (!await dev.connectAudio()) return true
        log(`conectar ${dev.name}: A2DP falló, se intenta Connect con todos los perfiles`)
        return !await dev.connectAll()
    }

    const updateConnected = () => {
        const connected = (bt.devices || []).find((d: any) => d.connected)
        if (connected) {
            saveDevice({
                name: connected.name || connected.address,
                address: connected.address,
                icon: connected.icon || "bluetooth-symbolic"
            })
        }
    }

    const updateSavedSlots = () => {
        const saved = loadDevices()
        const connectedAddress = getConnectedAddress()
        const filtered = saved.filter(d => d.address !== connectedAddress)

        savedSectionLabel.visible = filtered.length > 0

        savedSlots.forEach((slot, i) => {
            const dev = filtered[i]
            if (dev) {
                slot.slotIcon.iconName = dev.icon || "bluetooth-symbolic"
                slot.slotName.label = cleanName(dev.name || dev.address)
                slot.address = dev.address
                slot.row.visible = true
            } else {
                slot.address = ""
                slot.row.visible = false
            }
        })
    }

    const updateScanSlots = () => {
        const savedAddresses = new Set(loadDevices().map(d => d.address))
        const connectedAddress = getConnectedAddress()
        const available = [...currentDiscovered.values()].filter(
            d => !savedAddresses.has(d.address) && d.address !== connectedAddress
        )

        scanSectionLabel.visible = available.length > 0
        GLib.idle_add(GLib.PRIORITY_DEFAULT, () => { updateDevicesEmpty(); return GLib.SOURCE_REMOVE })

        scanSlots.forEach((slot, i) => {
            const dev = available[i]
            if (dev) {
                slot.slotIcon.iconName = dev.icon || "bluetooth-symbolic"
                slot.slotName.label = cleanName(dev.name || dev.address)
                slot.address = dev.address
                slot.row.visible = true
            } else {
                slot.address = ""
                slot.row.visible = false
            }
        })
    }

    // Duración fija de la búsqueda: bluez la sigue haciendo indefinidamente
    // si nadie le manda StopDiscovery, así que sin este límite el ícono de
    // carga (y el escaneo real) quedan corriendo para siempre.
    const SCAN_DURATION_MS = 12000
    let scanHandlerId = 0
    let scanPollId = 0
    let scanStopId = 0

    const stopScan = () => {
        if (!isScanning) return
        log(`búsqueda: fin (${currentDiscovered.size} dispositivos vistos)`)
        isScanning = false
        scanSpinner.visible = false
        scanSpinner.spinning = false
        scanIcon.visible = true
        bt.adapter?.stop_discovery()
        updateDevicesEmpty()
        if (scanHandlerId) { bt.disconnect(scanHandlerId); scanHandlerId = 0 }
        if (scanPollId) { GLib.source_remove(scanPollId); scanPollId = 0 }
        if (scanStopId) { GLib.source_remove(scanStopId); scanStopId = 0 }
    }

    const startScan = (reason: string) => {
        if (isScanning) return log(`búsqueda (${reason}): ya hay una en curso`)
        if (!bt.isPowered) return log(`búsqueda (${reason}): adaptador apagado, no se busca`)
        const adapter = bt.adapter
        if (!adapter) return log(`búsqueda (${reason}): no hay adaptador`)

        log(`búsqueda (${reason}): inicio, ${SCAN_DURATION_MS / 1000} s`)
        isScanning = true
        scanSpinner.visible = true
        scanSpinner.spinning = true
        scanIcon.visible = false
        currentDiscovered = new Map()
        updateDevicesEmpty()

        adapter.start_discovery()

        const collect = () => {
            let changed = false
            for (const dev of bt.devices || []) {
                if (!currentDiscovered.has(dev.address)) {
                    changed = true
                    log(`búsqueda: visto ${dev.name || dev.address} (${dev.address}) conectado=${dev.connected}`)
                }
                currentDiscovered.set(dev.address, {
                    name: dev.name || dev.address,
                    address: dev.address,
                    icon: dev.icon || "bluetooth-symbolic"
                })
            }
            if (changed) updateScanSlots()
        }

        scanHandlerId = bt.connect("notify::devices", collect)
        scanPollId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1000, () => {
            collect()
            return GLib.SOURCE_CONTINUE
        })

        scanStopId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, SCAN_DURATION_MS, () => {
            scanStopId = 0
            stopScan()
            return GLib.SOURCE_REMOVE
        })
    }

    scanBtn.connect("clicked", () => {
        log("botón [buscar]")
        startScan("botón buscar")
    })

    // Espera a que BlueZ vea el dispositivo; false si se acaba el tiempo.
    const waitForDevice = (address: string, ms: number) => new Promise<boolean>(resolve => {
        if (isKnown(address)) return resolve(true)
        const deadline = GLib.get_monotonic_time() + ms * 1000
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 500, () => {
            const found = isKnown(address)
            if (!found && GLib.get_monotonic_time() < deadline) return GLib.SOURCE_CONTINUE
            resolve(found)
            return GLib.SOURCE_REMOVE
        })
    })

    // "Anteriores" sale de state/bt-devices.json, pero BlueZ puede haber
    // olvidado el dispositivo (a los audífonos les pasa al apagar el
    // adaptador, porque BlueZ no conserva su emparejamiento). Un connect
    // directo entonces falla, así que primero lo busca y lo empareja.
    const connectSaved = async (address: string) => {
        if (!isKnown(address)) {
            if (!bt.isPowered) {
                log(`conectar ${address}: BlueZ no lo conoce y el adaptador está apagado`)
                return false
            }
            log(`conectar ${address}: BlueZ no lo conoce, se busca hasta ${SCAN_DURATION_MS / 1000} s`)
            startScan("Anteriores")
            const t0 = GLib.get_monotonic_time()
            const found = await waitForDevice(address, SCAN_DURATION_MS)
            log(`conectar ${address}: ${found ? "apareció" : "no apareció"} tras ${Math.round((GLib.get_monotonic_time() - t0) / 1000)} ms`)
            if (!found) return false
            await pairDevice(address)
        } else {
            log(`conectar ${address}: BlueZ ya lo conoce, se conecta directo`)
        }
        return connectDevice(address)
    }

    let syncingSwitch = false
    powerSwitch.connect("notify::active", () => {
        if (syncingSwitch) return
        log(`botón [interruptor] → ${powerSwitch.active ? "encender" : "apagar"} Bluetooth (ahora está ${bt.isPowered ? "encendido" : "apagado"})`)
        bt.adapter?.set_powered(powerSwitch.active)
    })

    const listBox = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 2 })
    listBox.append(statusLabel)
    listBox.append(devicesEmpty)
    savedSlots.forEach(s => listBox.append(s.row))
    scanSlots.forEach(s => listBox.append(s.row))

    // El alto lo da .topbar-menu.tall: la lista se estira y lo dinámico
    // queda adentro (si el popover cambiara de tamaño, Hyprland lo cerraría)
    const scrolled = new Gtk.ScrolledWindow({
        heightRequest: 100,
        vexpand: true,
        hscrollbarPolicy: Gtk.PolicyType.NEVER,
        child: listBox,
    })

    const topSection = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 4 })
    topSection.append(statusRow)

    const devicesSection = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 2, vexpand: true })
    devicesSection.append(devicesHeader)
    devicesSection.append(scrolled)

    const popover = MenuPopover(menubutton, [
        { title: "Bluetooth", titleIcon: "bluetooth-active-symbolic", titleExtra: powerSwitch, customChild: topSection },
        { customChild: devicesSection }
    ])

    menubutton.set_popover(popover)

    let lastPowered: boolean | null = null
    let lastConnected: string | null = null
    let lastAddresses = ""
    const update = () => {
        const connected = (bt.devices || []).find((d: any) => d.connected)
        if (bt.isPowered !== lastPowered) {
            log(`estado: Bluetooth ${bt.isPowered ? "encendido" : "apagado"}`)
            lastPowered = bt.isPowered
        }
        const connectedDesc = bt.isPowered && connected ? `${connected.name} (${connected.address})` : null
        if (connectedDesc !== lastConnected) {
            log(`estado: conectado → ${connectedDesc ?? "ninguno"}`)
            lastConnected = connectedDesc
        }
        const addresses = connectedAddresses().join()
        if (addresses !== lastAddresses) {
            lastAddresses = addresses
            card = null
            micBtn.visible = false
            void syncMode()
        }
        const iconName = connected
            ? (connected.icon || "bluetooth-symbolic")
            : bt.isPowered ? "bluetooth-active-symbolic" : "bluetooth-disabled-symbolic"

        icon.iconName = bt.isPowered ? "bluetooth-active-symbolic" : "bluetooth-disabled-symbolic"
        statusIcon.iconName = iconName
        statusLine.label = connected
            ? cleanName(connected.name || connected.address)
            : bt.isPowered ? "Ningún dispositivo" : "Bluetooth apagado"
        statusSub.label = "Conectado"
        statusSub.visible = !!connected
        disconnectBtn.visible = !!connected
        if (!connected) micBtn.visible = false
        connected ? statusIconBox.add_css_class("on") : statusIconBox.remove_css_class("on")

        syncingSwitch = true
        powerSwitch.set_active(bt.isPowered)
        syncingSwitch = false
        scanBtn.sensitive = bt.isPowered

        if (!bt.isPowered) {
            // Apagar el adaptador a mitad de una búsqueda no la corta sola:
            // bluez sigue reportando "discovering" hasta que alguien manda
            // StopDiscovery explícitamente.
            stopScan()
        }
        updateConnected()
        updateSavedSlots()
        updateScanSlots()
        updateDevicesEmpty()
    }

    // Mensaje en el hueco de la lista cuando no hay dispositivos
    function updateDevicesEmpty() {
        const any = savedSlots.some(s => s.row.visible) || scanSlots.some(s => s.row.visible)
        devicesEmpty.visible = !any
        devicesEmpty.label = !bt.isPowered ? "Bluetooth apagado" : isScanning ? "Buscando…" : "Pulsa la lupa para buscar"
    }

    const btSignals = ["is-powered", "devices"].map(property => bt.connect(`notify::${property}`, update))
    onUnroot(menubutton, () => {
        destroyed = true
        unwatchAudio()
        btSignals.forEach(id => bt.disconnect(id))
        stopScan()
    })

    update()
    popover.add_css_class("topbar-menu")  // mismo ancho que los demás menús de la barra
    popover.add_css_class("tall")  // mismo alto que el portapapeles
    return menubutton
}

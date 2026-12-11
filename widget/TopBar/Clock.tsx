import { setNotificationIcon } from "../Shared/notificationIcon"
import { onUnroot } from "../Shared/onUnroot"
import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib?version=2.0"
import Gdk from "gi://Gdk?version=4.0"
import Notifd from "../../lib/notifd"
import CalendarView from "./CalendarView"

const notifd = Notifd.get_default()

function getWidgetExactCoords(widget: Gtk.Widget) {
    const root = widget.get_root()
    if (!root) return { x: 0, y: 0, width: 0, height: 0 }
    const [success, x, y] = widget.translate_coordinates(root, 0, 0)
    return {
        x: success ? x : 0,
        y: success ? y : 0,
        width: widget.get_width(),
        height: widget.get_height(),
    }
}

// ═══════════════════════════════════════
// UTILIDADES DE NOTIFICACIONES
// ═══════════════════════════════════════
export const hasNotifications = () => notifd.get_notifications().length > 0
export const notifCount = () => notifd.get_notifications().length

// "ahora", "hace 5 min", "14:02" (hoy) o "21/11"; vacío si no se sabe la hora
function notifTime(unix: number): string {
    if (!unix) return ""
    const diff = Math.floor(Date.now() / 1000) - unix
    if (diff < 60) return "ahora"
    if (diff < 3600) return `hace ${Math.floor(diff / 60)} min`
    const t = GLib.DateTime.new_from_unix_local(unix)
    const today = GLib.DateTime.new_now_local()
    const sameDay = t.get_year() === today.get_year() && t.get_day_of_year() === today.get_day_of_year()
    return (sameDay ? t.format("%H:%M") : t.format("%d/%m")) ?? ""
}

export default function Clock() {
    // ═══════════════════════════════════════
    // CLOCKS
    // ═══════════════════════════════════════
    const barLabel = <label cssClasses={["clock"]} /> as Gtk.Label

    const notifBadge = new Gtk.Label({
        cssClasses: ["clock-notif-badge"],
        visible: false,
        valign: Gtk.Align.CENTER,
        halign: Gtk.Align.CENTER,
        label: "",
    })

    const buttonContent = new Gtk.Box({
        spacing: 6,
        cssClasses: ["clock-button-content"],
        valign: Gtk.Align.CENTER,
    })
    buttonContent.append(barLabel)
    buttonContent.append(notifBadge)

    const popoverTimeLabel = <label cssClasses={["popover-digital-time"]} /> as Gtk.Label
    const popoverDateLabel = <label cssClasses={["popover-digital-date"]} /> as Gtk.Label

    const updateClocks = () => {
        const time = GLib.DateTime.new_now_local()
        barLabel.label = time.format("%H:%M  •  %a %d %b") || ""
        popoverTimeLabel.label = time.format("%H:%M:%S") || ""
        popoverDateLabel.label = time.format("%A, %d de %B de %Y") || ""
    }

    const timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1000, () => {
        updateClocks()
        return GLib.SOURCE_CONTINUE
    })
    updateClocks()

    // ═══════════════════════════════════════
    // NOTIFICATIONS (Reutilización de widgets)
    // ═══════════════════════════════════════
    const notifList = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 4 })
    const notifRows: Gtk.Box[] = []

    const notifEmpty = new Gtk.Box({
        orientation: Gtk.Orientation.VERTICAL,
        spacing: 6,
        cssClasses: ["popover-notif-empty"],
        vexpand: true,
        valign: Gtk.Align.CENTER,
    })
    notifEmpty.append(new Gtk.Image({ iconName: "notifications-disabled-symbolic", pixelSize: 28 }))
    notifEmpty.append(new Gtk.Label({ label: "Sin notificaciones", cssClasses: ["popover-notif-empty-title"] }))
    notifEmpty.append(new Gtk.Label({ label: "Todo al día", cssClasses: ["popover-notif-empty-sub"] }))
    notifList.append(notifEmpty)

    for (let i = 0; i < Notifd.MAX_HISTORY; i++) {
        const item = new Gtk.Box({ spacing: 8, cssClasses: ["popover-notif-item"], visible: false })
        const icon = new Gtk.Image({ valign: Gtk.Align.CENTER })
        const textBox = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, hexpand: true })
        const summary = new Gtk.Label({ halign: Gtk.Align.START, hexpand: true, cssClasses: ["popover-notif-summary"], ellipsize: 3, xalign: 0 })
        const timeLabel = new Gtk.Label({ cssClasses: ["popover-notif-time"], valign: Gtk.Align.START })
        const summaryRow = new Gtk.Box({ spacing: 6 })
        summaryRow.append(summary)
        summaryRow.append(timeLabel)
        const body = new Gtk.Label({ halign: Gtk.Align.START, cssClasses: ["popover-notif-body"], ellipsize: 3, xalign: 0 })
        const dismissBtn = new Gtk.Button({
            cssClasses: ["popover-notif-dismiss"],
            valign: Gtk.Align.CENTER,
            child: new Gtk.Image({ iconName: "window-close-symbolic" }),
        })

        dismissBtn.connect("clicked", () => {
            const ns = notifd.get_notifications()
            const n = ns[i]
            if (n) n.dismiss()
        })

        textBox.append(summaryRow)
        textBox.append(body)
        item.append(icon)
        item.append(textBox)
        item.append(dismissBtn)
        notifList.append(item)
        notifRows.push(item)
    }

    const updateNotifications = () => {
        const ns = notifd.get_notifications()
        const count = ns.length

        // Badge con contador inline (a la derecha del reloj)
        notifBadge.label = count > 9 ? "9+" : String(count)
        notifBadge.visible = count > 0
        notifEmpty.visible = count === 0

        notifRows.forEach((row, i) => {
            const n = ns[i]
            if (n) {
                const icon = row.get_first_child() as Gtk.Image
                const textBox = icon.get_next_sibling() as Gtk.Box
                const summaryRow = textBox.get_first_child() as Gtk.Box
                const summary = summaryRow.get_first_child() as Gtk.Label
                const timeLabel = summary.get_next_sibling() as Gtk.Label
                const body = summaryRow.get_next_sibling() as Gtk.Label
                timeLabel.label = notifTime(n.time)
                setNotificationIcon(icon, n.app_icon)
                summary.label = n.summary || ""
                body.label = n.body || ""
                row.visible = true
            } else {
                row.visible = false
            }
        })
    }

    const notifSignals = [
        notifd.connect("notified", updateNotifications),
        notifd.connect("resolved", updateNotifications),
        notifd.connect("history-cleared", updateNotifications),
    ]
    updateNotifications()

    // ═══════════════════════════════════════
    // POPUP UI
    // ═══════════════════════════════════════
    const calendar = CalendarView()
    const popover = new Gtk.Popover({ cssClasses: ["clock-popover", "shared-popover"], hasArrow: false })

    popover.set_child(
        <box spacing={16} cssClasses={["clock-popover-content"]}>
            {calendar.widget}
            <box cssClasses={["popover-vertical-separator"]} />
            <box orientation={Gtk.Orientation.VERTICAL} spacing={12} cssClasses={["popover-clock-right"]}>
                <box orientation={Gtk.Orientation.VERTICAL} cssClasses={["popover-clock-zone"]}>
                    {popoverTimeLabel}
                    {popoverDateLabel}
                </box>
                <box orientation={Gtk.Orientation.VERTICAL} spacing={6} cssClasses={["popover-notifs-zone"]} vexpand={true}>
                    <box spacing={8} cssClasses={["popover-notifs-header"]}>
                        <label label="Notificaciones" cssClasses={["popover-notifs-title"]} hexpand halign={Gtk.Align.START} />
                        <button
                            cssClasses={["popover-notifs-clear"]}
                            label="Limpiar todo"
                            onClicked={() => notifd.dismissAll()}
                        />
                    </box>
                    <scrolledwindow
                        vexpand={true}
                        heightRequest={180}
                        widthRequest={300}
                        cssClasses={["popover-notifs-scrolled"]}
                        child={notifList}
                    />
                </box>
            </box>
        </box> as Gtk.Box
    )

    const menuButton = new Gtk.MenuButton({ child: buttonContent, popover: popover })

    popover.connect("notify::visible", () => {
        if (!popover.visible) return

        calendar.reset()
        updateNotifications()

        // Edge detection
        popover.remove_css_class("edge-top")
        popover.remove_css_class("edge-left")
        popover.remove_css_class("edge-right")

        const coords = getWidgetExactCoords(menuButton)
        const rect = new Gdk.Rectangle({ x: 0, y: 0, width: menuButton.get_width(), height: menuButton.get_height() })

        if (coords.y <= 45) { popover.add_css_class("edge-top"); rect.y = 30 - coords.y; rect.height = 1 }
        if (coords.x <= 45) { popover.add_css_class("edge-left"); rect.x = 30 - coords.x; rect.width = 1 }
        if (coords.x >= 1500) popover.add_css_class("edge-right")

        popover.set_pointing_to(rect)
    })

    onUnroot(menuButton, () => {
        GLib.source_remove(timer)
        notifSignals.forEach(id => notifd.disconnect(id))
    })
    return menuButton
}
import app from "ags/gtk4/app"
import { Astal, Gtk, Gdk } from "ags/gtk4"

import { MediaControls } from "./SideBar/MediaControls"
import { MediaVisualizer } from "./SideBar/MediaVisualizer"
import AppList from "./SideBar/AppList"

export default function SideBar(gdkmonitor: Gdk.Monitor, name = "sidebar") {
    const { TOP, BOTTOM, LEFT } = Astal.WindowAnchor

    return (
        <Astal.Window
            name={name}
            cssClasses={["SideBar"]}
            visible
            gdkmonitor={gdkmonitor}
            exclusivity={Astal.Exclusivity.EXCLUSIVE}
            anchor={TOP | BOTTOM | LEFT}
            application={app}
            layer={Astal.Layer.TOP}
        >
            <box
                orientation={Gtk.Orientation.VERTICAL}
                cssClasses={["sidebar-container"]}
                spacing={10}
            >
                {/* TOP - App Shortcuts */}
                <AppList monitor={gdkmonitor} />

                {/* CENTER - Media Visualizer */}
                <MediaVisualizer />

                {/* BOTTOM - Media Controls */}
                <MediaControls />
            </box>
        </Astal.Window>
    ) as Astal.Window
}

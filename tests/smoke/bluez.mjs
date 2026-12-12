import Gio from "gi://Gio"
import GLib from "gi://GLib"

const bus = Gio.DBus.session
const objects = Gio.DBusExportedObject.wrapJSObject(`
<node>
  <interface name="org.freedesktop.DBus.ObjectManager">
    <method name="GetManagedObjects">
      <arg type="a{oa{sa{sv}}}" direction="out"/>
    </method>
  </interface>
</node>`, { GetManagedObjects: () => ({}) })
objects.export(bus, "/")

const agents = Gio.DBusExportedObject.wrapJSObject(`
<node>
  <interface name="org.bluez.AgentManager1">
    <method name="RegisterAgent"><arg type="o" direction="in"/><arg type="s" direction="in"/></method>
    <method name="RequestDefaultAgent"><arg type="o" direction="in"/></method>
  </interface>
</node>`, { RegisterAgent() {}, RequestDefaultAgent() {} })
agents.export(bus, "/org/bluez")

const loop = new GLib.MainLoop(null, false)
Gio.bus_own_name_on_connection(bus, "org.bluez", Gio.BusNameOwnerFlags.NONE, null, () => loop.quit())
loop.run()

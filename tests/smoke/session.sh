#!/usr/bin/env bash
set -euo pipefail
project=$1
work=$2
parent_display=$3
ags="$project/scripts/ags"
if [[ ${DBUS_SESSION_BUS_ADDRESS%%,*} != "unix:path=$work/bus" ]]; then
    echo "La prueba necesita su bus D-Bus privado." >&2
    exit 2
fi

# No usar buses, sockets de sonido ni estado del escritorio anfitrión.
export XDG_RUNTIME_DIR="$work/run" XDG_CONFIG_HOME="$work/config"
export XDG_STATE_HOME="$work/state" XDG_DATA_HOME="$work/data"
export DBUS_SYSTEM_BUS_ADDRESS=${DBUS_SESSION_BUS_ADDRESS:?}
export PULSE_SERVER="unix:$XDG_RUNTIME_DIR/no-pulse"
export PATH="$work/bin:$PATH"
export SHIRO_AGS_DEBUG=1 GIO_USE_VFS=local GTK_USE_PORTAL=0 GTK_A11Y=none
unset HYPRLAND_INSTANCE_SIGNATURE DISPLAY
mkdir -m 700 "$XDG_RUNTIME_DIR"
mkdir -p "$work/bin" "$XDG_CONFIG_HOME/ags/scripts"
cp "$project/tests/integration/fixtures/wpctl" "$work/bin/wpctl"
cp "$project/scripts/audio-route.sh" "$XDG_CONFIG_HOME/ags/scripts/"
cat > "$work/bin/pactl" <<'MOCK'
#!/usr/bin/env bash
case "$*" in
    subscribe) exec sleep infinity ;;
    get-default-sink) echo smoke-sink ;;
    'list sink-inputs'|'list short sinks') ;;
    *) exit 1 ;;
esac
MOCK
chmod u+x "$work/bin/"{pactl,wpctl}

nested=
service=
shell_pid=
cleanup() {
    for pid in "$shell_pid" "$nested" "$service"; do
        if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; fi
    done
    wait || true
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

wait_for() {
    local pid=$1 description=$2 condition=$3
    for _ in {1..100}; do
        if "$condition"; then return 0; fi
        if ! kill -0 "$pid" 2>/dev/null; then break; fi
        sleep .15
    done
    echo "No se pudo verificar: $description" >&2
    tail -n 30 "$work/"*.log >&2 || true
    return 1
}

bluez_ready() {
    busctl --address="$DBUS_SESSION_BUS_ADDRESS" call org.bluez / org.freedesktop.DBus.ObjectManager GetManagedObjects >/dev/null 2>&1
}

nested_instance() {
    hyprctl instances -j | jq -er --argjson pid "$nested" '.[] | select(.pid == $pid)'
}

wayland_ready() {
    test -S "$XDG_RUNTIME_DIR/wayland-1" && nested_instance >/dev/null 2>&1
}

gjs -m "$project/tests/smoke/bluez.mjs" > "$work/bluez.log" 2>&1 &
service=$!
wait_for "$service" BlueZ bluez_ready
env WAYLAND_DISPLAY="$parent_display" HYPRLAND_NO_SD_NOTIFY=1 \
    Hyprland --config "$project/tests/smoke/hyprland.lua" > "$work/hyprland.log" 2>&1 &
nested=$!
wait_for "$nested" Wayland wayland_ready
instance=$(nested_instance)
export HYPRLAND_INSTANCE_SIGNATURE=$(jq -er '.instance' <<<"$instance")
export WAYLAND_DISPLAY=$(jq -er '.wl_socket' <<<"$instance")
export GDK_BACKEND=wayland

bars_ready() {
    hyprctl -j monitors | jq -e 'any(.[]; .reserved[0] > 0 and .reserved[1] > 0)' >/dev/null
}

overlay_count() {
    hyprctl -j layers | jq -er '[.[] | .levels["3"][]? | select(.namespace == "gtk4-layer-shell")] | length'
}

overlays_closed() { [[ $(overlay_count) -eq $before ]]; }
notes_ready() { [[ $(overlay_count) -eq $((before + 1)) ]]; }
battery_ready() { [[ $(overlay_count) -eq $((before + 2)) ]]; }

# El módulo de prueba observa los widgets GTK de la misma instancia.
ln -s "$project/tsconfig.json" "$work/tsconfig.json"
ln -s "$project/node_modules" "$work/node_modules"
node --input-type=module - "$project" > "$work/entry.ts" <<'JS'
const project = process.argv[2]
console.log(`import ${JSON.stringify(project + "/tests/smoke/panels.mjs")}`)
console.log(`import ${JSON.stringify(project + "/app.ts")}`)
JS
"$ags" run "$work/entry.ts" > "$work/ags.log" 2>&1 &
shell_pid=$!
wait_for "$shell_pid" "barra superior y lateral" bars_ready
notes_on_desktop() {
    hyprctl -j layers | jq -e 'any(.[]; any(.levels["1"][]?; .namespace == "gtk4-layer-shell"))' >/dev/null
}
wait_for "$shell_pid" "Notas en el escritorio" notes_on_desktop
# Termina de medir el arranque antes de enviar peticiones a AGS.
startup_sample_ready() { rg -q '\[DEBUG\] \[watchdog\] retraso máximo' "$work/ags.log"; }
wait_for "$shell_pid" "muestra de arranque del watchdog" startup_sample_ready
before=$(overlay_count)
[[ $("$ags" request notes) == ok ]]
wait_for "$shell_pid" "Notas en primer plano" notes_ready
[[ $("$ags" request battery-alert 20) == 'ok: low 20%' ]]
wait_for "$shell_pid" "aviso de batería visible" battery_ready
[[ $("$ags" request notes) == ok ]]
"$ags" toggle battery-alert-overlay
wait_for "$shell_pid" "cierre de los paneles" overlays_closed

# Mide gjs durante cinco segundos después de cerrar los paneles.
sleep .5
ticks() { awk '{print $14 + $15}' "/proc/$shell_pid/stat"; }
first_ticks=$(ticks)
first_time=$(date +%s%N)
sleep 5
last_ticks=$(ticks)
last_time=$(date +%s%N)
awk -v ticks="$((last_ticks - first_ticks))" -v ns="$((last_time - first_time))" -v hz="$(getconf CLK_TCK)" \
    'BEGIN {printf "CPU de AGS en reposo (5 s): %.2f %% de un núcleo\n", 100e9 * ticks / hz / ns}'

touch "$XDG_RUNTIME_DIR/test-panels"
panels_ready() { rg -q '^Workspace y popover verificados\.$' "$work/ags.log"; }
wait_for "$shell_pid" "cambio de workspace y popover del calendario" panels_ready

if rg -n 'JS ERROR|Unhandled promise rejection|CRITICAL|CSS Error|Gtk-WARNING.*(CSS|Theme parser)' "$work/ags.log"; then
    echo "Se encontraron errores al iniciar o usar AGS." >&2
    exit 1
fi
rg '\[DEBUG\] \[watchdog\] retraso máximo' "$work/ags.log"
if ! rg '\[WARN\] \[watchdog\]' "$work/ags.log"; then
    echo "Watchdog: sin avisos por retrasos mayores de 100 ms."
fi
"$ags" quit
wait "$shell_pid"
shell_pid=
echo "Arranque, barras, workspace, calendario, Notas y aviso de batería verificados."

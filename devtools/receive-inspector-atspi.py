"""Read the test window's accessibility objects on an isolated AT-SPI bus."""

import json
import signal
import sys
import time
from collections import deque

from gi.repository import Gio, GLib


def call(bus, service, path, interface, method, args=None):
    """Return the unpacked values of a bounded D-Bus call."""
    return bus.call_sync(
        service, path, interface, method, args, None, Gio.DBusCallFlags.NONE, 500, None
    ).unpack()


def accessibility_bus():
    session = Gio.bus_get_sync(Gio.BusType.SESSION, None)
    (address,) = call(session, "org.a11y.Bus", "/org/a11y/bus", "org.a11y.Bus", "GetAddress")
    return Gio.DBusConnection.new_for_address_sync(
        address,
        Gio.DBusConnectionFlags.AUTHENTICATION_CLIENT
        | Gio.DBusConnectionFlags.MESSAGE_BUS_CONNECTION,
        None,
        None,
    )


def observations(bus, group, picker, selection):
    accessible = "org.a11y.atspi.Accessible"
    text_interface = "org.a11y.atspi.Text"
    pending = deque([("org.a11y.atspi.Registry", "/org/a11y/atspi/accessible/root")])
    seen = set()
    results = {}
    selection_texts = set()
    while pending and len(seen) < 650:
        location = pending.popleft()
        if location in seen or not location[0] or location[1].endswith("/null"):
            continue
        seen.add(location)
        try:
            (name,) = call(
                bus,
                *location,
                "org.freedesktop.DBus.Properties",
                "Get",
                GLib.Variant("(ss)", (accessible, "Name")),
            )
            normalized = " ".join(name.split())
            if not normalized:
                (interfaces,) = call(bus, *location, accessible, "GetInterfaces")
                if text_interface in interfaces:
                    (text,) = call(
                        bus, *location, text_interface, "GetText", GLib.Variant("(ii)", (0, -1))
                    )
                    normalized = " ".join(text.split())
            if "selected " in normalized.lower() or normalized == "No selection.":
                if len(selection_texts) < 12 and len(normalized) < 500:
                    selection_texts.add(normalized)
            if normalized in {group, picker, selection}:
                (role,) = call(bus, *location, accessible, "GetRoleName")
                results.setdefault(normalized, set()).add(role)
            (children,) = call(bus, *location, accessible, "GetChildren")
            pending.extend(children)
        except GLib.Error:
            # Toolkit objects may disappear during a frame update.
            continue
    return results, len(seen), sorted(selection_texts)


def main():
    group, picker, selection = (" ".join(text.split()) for text in sys.argv[1:4])
    host = sys.argv[4] if len(sys.argv) > 4 else "chromium"
    picker_roles = {"list", "list box"}
    selection_roles = {"statusbar"}
    if host == "qt":
        # Qt 6.10 exposes the list as a combo box and the status text as a label.
        picker_roles.add("combo box")
        selection_roles.add("label")
    bus = accessibility_bus()
    deadline = time.monotonic() + 6
    while True:
        results, visited, selection_texts = observations(bus, group, picker, selection)
        matched = (
            bool(results.get(group, set()) & {"panel", "grouping", "section", "form"})
            and bool(results.get(picker, set()) & picker_roles)
            and bool(results.get(selection, set()) & selection_roles)
        )
        if matched or time.monotonic() >= deadline:
            print(
                json.dumps(
                    {
                        "matched": matched,
                        "namedRoles": {label: sorted(roles) for label, roles in results.items()},
                        "objectsVisited": visited,
                        "selectionTexts": selection_texts,
                    }
                )
            )
            return
        time.sleep(0.15)


def announcements():
    """Record bounded selection announcements during an isolated test session."""
    import gi

    gi.require_version("Atspi", "2.0")
    from gi.repository import Atspi

    count = 0

    def receive(event):
        nonlocal count
        text = event.any_data
        if isinstance(text, str) and (text.startswith("Selected ") or text == "No selection."):
            print(json.dumps({"text": text, "priority": event.detail1}), flush=True)
            count += 1
            if count >= 128:
                loop.quit()

    Atspi.init()
    loop = GLib.MainLoop()
    listener = Atspi.EventListener.new(receive)
    if not listener.register("object:announcement"):
        raise RuntimeError("Cannot register the native announcement observer.")

    def stop():
        loop.quit()
        return GLib.SOURCE_REMOVE

    GLib.timeout_add_seconds(90, stop)
    GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, signal.SIGTERM, stop)
    print("READY", flush=True)
    loop.run()
    listener.deregister("object:announcement")


if __name__ == "__main__":
    if sys.argv[1:] == ["--announcements"]:
        announcements()
    else:
        main()

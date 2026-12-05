"""Phone-free self test: drives the virtual devices exactly like the phone would.

Run:  python selftest.py
Watch the devices in joy.cpl (Win+R -> joy.cpl) and click into an empty Notepad
window when asked, to see the keyboard keys arrive.
"""
from __future__ import annotations

import logging
import math
import time

from config import ConfigError, load_config
from server import build_mapper

log = logging.getLogger("selftest")


def sweep(mapper, seconds: float, fn) -> None:
    start = time.monotonic()
    while (t := time.monotonic() - start) < seconds:
        mapper.handle({"t": "axes", **fn(t)})
        time.sleep(1 / 60)


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    try:
        cfg = load_config()
    except ConfigError as e:
        raise SystemExit(f"config error: {e}")
    pad, mapper = build_mapper(cfg)

    log.info("")
    log.info("Open joy.cpl (Win+R) -> select the device -> Properties and keep that window visible.")
    log.info("Also open an empty Notepad and click inside it. Starting in 8 seconds...")
    time.sleep(8)

    log.info("1/4 steering sweeps left <-> right for 6 s (joy.cpl: X axis moves)")
    sweep(mapper, 6, lambda t: {"steer": math.sin(t * 2), "gas": 0, "brake": 0})

    log.info("2/4 gas ramps up and down for 4 s (joy.cpl: slider / RT / Notepad shows w)")
    sweep(mapper, 4, lambda t: {"steer": 0, "gas": (math.sin(t * 2) + 1) / 2, "brake": 0})

    log.info("3/4 brake ramps up and down for 4 s (joy.cpl: slider 2 / LT / Notepad shows s)")
    sweep(mapper, 4, lambda t: {"steer": 0, "gas": 0, "brake": (math.sin(t * 2) + 1) / 2})

    log.info("4/4 buttons: horn (h), lights (l), left signal ([), gear up (gamepad RB), 0.4 s each")
    for button in ("horn", "lights", "blinkerLeft", "gearUp"):
        mapper.handle({"t": "btn", "id": button, "down": True})
        time.sleep(0.4)
        mapper.handle({"t": "btn", "id": button, "down": False})
        time.sleep(0.3)

    mapper.neutral()
    log.info("")
    log.info("Done. Tell me which of the 4 steps moved something in joy.cpl / Notepad, and which did not.")


if __name__ == "__main__":
    main()

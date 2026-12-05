"""Phone-free self test: drives the virtual devices exactly like the phone would.

Run:  python selftest.py
Watch the devices in joy.cpl (Win+R -> joy.cpl) and click into an empty Notepad
window when asked, to see the keyboard keys arrive.
"""
from __future__ import annotations

import ctypes
import logging
import math
import sys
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

    try:
        admin = bool(ctypes.windll.shell32.IsUserAnAdmin())
    except Exception:  # not Windows
        admin = False
    log.info("")
    log.info("== environment report ==")
    log.info("python: %s-bit %s", 64 if sys.maxsize > 2**32 else 32, sys.version.split()[0])
    log.info("running as administrator: %s", admin)
    log.info("virtual Xbox pad created: %s", pad is not None)
    log.info("vJoy active (steering / analog pedals): %s / %s", mapper.wheel is not None, mapper.analog_pedals)
    log.info("keyboard injection: %s", "on" if mapper.keyboard is not None else "off")
    log.info("keys in use: %s", ", ".join(sorted(f"{k}={v}" for k, v in mapper.keys.items())) or "none")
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

    log.info("4/4 buttons: horn (h), engine (e), lights (l), left signal ([), gear up (gamepad RB), 0.4 s each")
    for button in ("horn", "engine", "lights", "blinkerLeft", "gearUp"):
        mapper.handle({"t": "btn", "id": button, "down": True})
        time.sleep(0.4)
        mapper.handle({"t": "btn", "id": button, "down": False})
        time.sleep(0.3)

    mapper.neutral()
    log.info("")
    log.info("== result counters ==")
    kb = mapper.keyboard
    if kb is not None:
        log.info("keyboard: %d failed SendInput calls (last Windows error: %s)", getattr(kb, "failures", 0), getattr(kb, "last_error", 0))
    if mapper.wheel is not None:
        log.info("vJoy: %d rejected axis writes", getattr(mapper.wheel, "failures", 0))
    log.info("")
    log.info("Done. Copy EVERYTHING above (from the very first line) and tell me what moved in joy.cpl / Notepad.")


if __name__ == "__main__":
    main()

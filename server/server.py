"""ETS2 phone-wheel bridge: WebSocket in, virtual pad / vJoy / keyboard out (Windows).

Settings live in config.toml next to this file; just run: python server.py
"""
from __future__ import annotations

import asyncio
import json
import logging
import socket
import time
from typing import Any

import websockets

from config import Config, ConfigError, load_config
from keyboard import Keyboard
from mapper import DEFAULT_BUTTON_NAMES, DEFAULT_KEYS, Mapper

log = logging.getLogger("ets2wheel")
WATCHDOG_TIMEOUT = 0.5  # seconds without axes before the pad is centered


def local_ips() -> list[str]:
    ips: set[str] = set()
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ips.add(info[4][0])
    except OSError:
        pass
    try:  # the address used for the default route
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("10.255.255.255", 1))
            ips.add(s.getsockname()[0])
    except OSError:
        pass
    return sorted(ip for ip in ips if not ip.startswith("127."))


class Bridge:
    def __init__(self, mapper: Mapper, pin: str | None, debug: bool = False) -> None:
        self.mapper = mapper
        self.pin = pin
        self.debug = debug
        self._last_log = 0.0
        self.clients: set[Any] = set()
        self.last_axes = 0.0
        self.loop: asyncio.AbstractEventLoop | None = None

    async def handler(self, ws: Any) -> None:
        authed = self.pin is None
        try:
            async for raw in ws:
                try:
                    msg = json.loads(raw)
                except (TypeError, ValueError):
                    continue
                if not isinstance(msg, dict):
                    continue
                if not authed:
                    if msg.get("t") == "hello" and msg.get("pin") == self.pin:
                        authed = True
                    else:
                        await ws.send(json.dumps({"t": "error", "msg": "bad pin"}))
                        await ws.close(code=4001, reason="bad pin")
                        return
                if msg.get("t") == "hello":
                    self.clients.add(ws)
                    log.info("phone connected: %s", ws.remote_address)
                    await ws.send(json.dumps({"t": "ready"}))
                    continue
                if msg.get("t") == "axes":
                    self.last_axes = time.monotonic()
                self.mapper.handle(msg)
                if self.debug:
                    self._debug_log(msg)
        except websockets.ConnectionClosed:
            pass
        finally:
            self.clients.discard(ws)
            self.mapper.neutral()
            log.info("phone disconnected")

    def _debug_log(self, msg: dict[str, Any]) -> None:
        now = time.monotonic()
        if msg.get("t") == "btn":
            log.info("BUTTON %s %s", msg.get("id"), "DOWN" if msg.get("down") else "up")
        elif msg.get("t") == "axes" and now - self._last_log > 0.5:
            self._last_log = now  # axes arrive at 60 Hz, so print twice a second
            log.info("AXES steer=%.2f gas=%.2f brake=%.2f", msg.get("steer", 0), msg.get("gas", 0), msg.get("brake", 0))

    async def watchdog(self) -> None:
        while True:
            await asyncio.sleep(WATCHDOG_TIMEOUT / 2)
            if self.clients and time.monotonic() - self.last_axes > WATCHDOG_TIMEOUT:
                self.mapper.neutral()
                self.last_axes = time.monotonic()

    def on_rumble(self, large: int, small: int) -> None:
        """Called from vgamepad's notification thread."""
        if self.loop is None or not self.clients:
            return
        payload = json.dumps({"t": "rumble", "large": large, "small": small})
        for ws in list(self.clients):
            asyncio.run_coroutine_threadsafe(ws.send(payload), self.loop)


async def main(cfg: Config) -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")

    import vgamepad as vg  # Windows only; needs the ViGEmBus driver installed

    pad = vg.VX360Gamepad()
    buttons = {k: getattr(vg.XUSB_BUTTON, v) for k, v in DEFAULT_BUTTON_NAMES.items()}
    keyboard = Keyboard() if cfg.keyboard else None

    wheel = None
    if cfg.steering != "gamepad":
        try:
            from vjoy import VJoyWheel

            wheel = VJoyWheel(cfg.vjoy_device, cfg.vjoy_dll or None)
            log.info("steering: vJoy device %d, X axis (absolute)", cfg.vjoy_device)
        except Exception as e:  # VJoyError, ImportError, OSError
            if cfg.steering == "vjoy":
                raise SystemExit(f"vJoy unavailable: {e}")
            log.warning("vJoy unavailable (%s); falling back to gamepad steering", e)
    if wheel is None:
        log.info("steering: virtual gamepad left stick")
    log.info("pedals/buttons: %s", "keyboard keys" if keyboard else "gamepad only")

    pedals = cfg.pedals
    if pedals == "auto":
        pedals = "vjoy" if wheel is not None else "keys"
    if pedals == "vjoy" and wheel is None:
        raise SystemExit("pedals = \"vjoy\" needs vJoy (set steering to \"auto\" or \"vjoy\" and install it)")
    if pedals == "keys" and keyboard is None:
        raise SystemExit("pedals = \"keys\" needs keyboard = true")
    keys = dict(DEFAULT_KEYS)
    if pedals != "keys":  # not keyboard pedals: leave W/S unused
        keys.pop("gas", None)
        keys.pop("brake", None)
    log.info("gas/brake: %s", {"vjoy": "vJoy Y/Z axes (analog)", "keys": "keyboard W/S (on/off)", "gamepad": "gamepad triggers (analog)"}[pedals])
    mapper = Mapper(pad, buttons, keyboard, keys, wheel, analog_pedals=pedals == "vjoy")
    bridge = Bridge(mapper, cfg.pin or None, cfg.debug)
    bridge.loop = asyncio.get_running_loop()

    def notification(client, target, large_motor, small_motor, led_number, user_data):
        bridge.on_rumble(large_motor, small_motor)

    pad.register_notification(callback_function=notification)

    async with websockets.serve(bridge.handler, "0.0.0.0", cfg.port):
        log.info("virtual Xbox 360 pad created")
        for ip in local_ips():
            log.info("enter this address on the phone:  %s:%d", ip, cfg.port)
        await bridge.watchdog()


if __name__ == "__main__":
    try:
        config = load_config()
    except ConfigError as e:
        raise SystemExit(f"config error: {e}")
    try:
        asyncio.run(main(config))
    except KeyboardInterrupt:
        pass

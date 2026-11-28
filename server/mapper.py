"""Translate phone messages into virtual Xbox 360 gamepad state.

The mapper only talks to an object exposing the vgamepad API subset used
below, so it can be unit-tested with a fake pad on any OS.
"""
from __future__ import annotations

from typing import Any, Protocol


class Pad(Protocol):
    def left_joystick_float(self, x_value_float: float, y_value_float: float) -> None: ...
    def left_trigger_float(self, value_float: float) -> None: ...
    def right_trigger_float(self, value_float: float) -> None: ...
    def press_button(self, button: Any) -> None: ...
    def release_button(self, button: Any) -> None: ...
    def update(self) -> None: ...
    def reset(self) -> None: ...


# Phone button id -> name of the vgamepad XUSB_BUTTON member.
# ETS2 lets you bind any gamepad button in Options > Controls, so this is
# only a default layout; change it here and re-bind in the game.
DEFAULT_BUTTON_NAMES: dict[str, str] = {
    "horn": "XUSB_GAMEPAD_X",
    "lights": "XUSB_GAMEPAD_DPAD_UP",
    "highBeam": "XUSB_GAMEPAD_Y",
    "blinkerLeft": "XUSB_GAMEPAD_DPAD_LEFT",
    "blinkerRight": "XUSB_GAMEPAD_DPAD_RIGHT",
    "hazard": "XUSB_GAMEPAD_DPAD_DOWN",
    "wipers": "XUSB_GAMEPAD_B",
    "parkBrake": "XUSB_GAMEPAD_A",
    "engine": "XUSB_GAMEPAD_START",
    "gearUp": "XUSB_GAMEPAD_RIGHT_SHOULDER",
    "gearDown": "XUSB_GAMEPAD_LEFT_SHOULDER",
}


def _clamp(value: Any, lo: float, hi: float) -> float:
    try:
        v = float(value)
    except (TypeError, ValueError):
        return 0.0
    if v != v:  # NaN
        return 0.0
    return max(lo, min(hi, v))


class Mapper:
    def __init__(self, pad: Pad, buttons: dict[str, Any]) -> None:
        self.pad = pad
        self.buttons = buttons
        self._held: set[str] = set()

    def handle(self, msg: dict[str, Any]) -> None:
        kind = msg.get("t")
        if kind == "axes":
            self.pad.left_joystick_float(_clamp(msg.get("steer"), -1.0, 1.0), 0.0)
            self.pad.right_trigger_float(_clamp(msg.get("gas"), 0.0, 1.0))
            self.pad.left_trigger_float(_clamp(msg.get("brake"), 0.0, 1.0))
            self.pad.update()
        elif kind == "btn":
            button_id = msg.get("id")
            button = self.buttons.get(button_id) if isinstance(button_id, str) else None
            if button is None:
                return
            if msg.get("down"):
                self._held.add(button_id)
                self.pad.press_button(button)
            else:
                self._held.discard(button_id)
                self.pad.release_button(button)
            self.pad.update()

    def neutral(self) -> None:
        """Release everything (disconnect / watchdog timeout)."""
        self._held.clear()
        self.pad.reset()
        self.pad.update()

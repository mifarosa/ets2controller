"""Translate phone messages into virtual Xbox 360 gamepad state.

The mapper only talks to an object exposing the vgamepad API subset used
below, so it can be unit-tested with a fake pad on any OS.
"""
from __future__ import annotations

import time
from typing import Any, Callable, Protocol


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


# Phone control id -> ETS2 default keyboard key. 'gas' and 'brake' are the
# pedals (digital here). Anything listed is sent as a keyboard key INSTEAD of
# a gamepad button, so no in-game binding is needed (exceptions noted below).
DEFAULT_KEYS: dict[str, str] = {
    "gas": "w",
    "brake": "s",
    "horn": "h",
    "engine": "e",
    "parkBrake": "space",
    "lights": "l",
    "highBeam": "k",
    "wipers": "p",
    "blinkerLeft": "[",
    "blinkerRight": "]",
    "hazard": "f",
    "airHorn": "n",
    "lightFlash": "j",
    "cruise": "c",
    "trailer": "t",
    "beacon": "o",
    "dashDisplay": "i",
    "gearUp": "shift",
    "gearDown": "ctrl",
    "engineBrake": "b",
    "retarderUp": ";",
    "retarderDown": "'",
    "diffLock": "v",
    "liftAxle": "u",
    "lookLeft": "num/",
    "lookRight": "num*",
    "mirrors": "f2",
    "map": "m",
    # ETS2 seems to have no default key for these two: bind them once in the game.
    "cruiseUp": "=",
    "cruiseDown": "-",
    "cbRadio": "x",  # voice chat in Convoy; least certain key of the list
    "cam1": "1", "cam2": "2", "cam3": "3", "cam4": "4", "cam5": "5", "cam6": "6",
    "cam7": "7", "cam8": "8",
}

MIN_KEY_HOLD = 0.08  # seconds a button key stays down even for the quickest tap
PEDAL_ON = 0.10   # pedal value that presses the key
PEDAL_OFF = 0.05  # pedal value that releases it (hysteresis)


class WheelLike(Protocol):
    def set_steer(self, value: float) -> None: ...
    def set_pedals(self, gas: float, brake: float) -> None: ...
    def reset(self) -> None: ...


class KeyboardLike(Protocol):
    def press(self, key: str) -> None: ...
    def release(self, key: str) -> None: ...


def _clamp(value: Any, lo: float, hi: float) -> float:
    try:
        v = float(value)
    except (TypeError, ValueError):
        return 0.0
    if v != v:  # NaN
        return 0.0
    return max(lo, min(hi, v))


class Mapper:
    def __init__(
        self,
        pad: Pad,
        buttons: dict[str, Any],
        keyboard: KeyboardLike | None = None,
        keys: dict[str, str] | None = None,
        wheel: WheelLike | None = None,
        analog_pedals: bool = False,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._clock = clock
        self._pressed_at: dict[str, float] = {}
        self._deferred: set[str] = set()  # keys whose release waits for MIN_KEY_HOLD
        self.wheel = wheel
        # True: gas/brake go to the wheel's analog axes (vJoy) instead of keys/triggers.
        self.analog_pedals = analog_pedals and wheel is not None
        self.pad = pad
        self.buttons = buttons
        self.keyboard = keyboard
        self.keys = keys if keyboard is not None and keys else {}
        self._held: set[str] = set()
        self._keys_down: set[str] = set()

    def _set_key(self, control: str, down: bool, min_hold: bool = False) -> None:
        key = self.keys[control]
        if down:
            self._deferred.discard(control)  # pressed again before the delayed release: stay held
            if control not in self._keys_down:
                self._keys_down.add(control)
                self._pressed_at[control] = self._clock()
                self.keyboard.press(key)
        elif control in self._keys_down:
            if min_hold and self._clock() - self._pressed_at[control] < MIN_KEY_HOLD:
                self._deferred.add(control)  # released later by flush()
            else:
                self._release_key(control)

    def _release_key(self, control: str) -> None:
        self._deferred.discard(control)
        self._keys_down.discard(control)
        self.keyboard.release(self.keys[control])

    def flush(self) -> None:
        """Release button keys whose minimum hold time has passed."""
        now = self._clock()
        for control in list(self._deferred):
            if now - self._pressed_at[control] >= MIN_KEY_HOLD:
                self._release_key(control)

    def handle(self, msg: dict[str, Any]) -> None:
        self.flush()
        kind = msg.get("t")
        if kind == "axes":
            steer = _clamp(msg.get("steer"), -1.0, 1.0)
            if self.wheel is not None:
                self.wheel.set_steer(steer)  # absolute joystick axis (vJoy)
                self.pad.left_joystick_float(0.0, 0.0)
            else:
                self.pad.left_joystick_float(steer, 0.0)
            gas = _clamp(msg.get("gas"), 0.0, 1.0)
            brake = _clamp(msg.get("brake"), 0.0, 1.0)
            for control, value in (("gas", gas), ("brake", brake)):
                if control in self.keys:
                    held = control in self._keys_down
                    self._set_key(control, value > (PEDAL_OFF if held else PEDAL_ON))
            if self.analog_pedals:
                self.wheel.set_pedals(gas, brake)
                self.pad.right_trigger_float(0.0)
                self.pad.left_trigger_float(0.0)
            else:
                # Pedals handled by keys must not also drive the triggers.
                self.pad.right_trigger_float(0.0 if "gas" in self.keys else gas)
                self.pad.left_trigger_float(0.0 if "brake" in self.keys else brake)
            self.pad.update()
        elif kind == "btn":
            button_id = msg.get("id")
            if isinstance(button_id, str) and button_id in self.keys:
                self._set_key(button_id, bool(msg.get("down")), min_hold=True)
                return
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
        for control in list(self._keys_down):
            self._release_key(control)
        self.pad.reset()
        self.pad.update()
        if self.wheel is not None:
            self.wheel.reset()

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from mapper import Mapper  # noqa: E402


class FakePad:
    def __init__(self):
        self.stick = (0.0, 0.0)
        self.lt = 0.0
        self.rt = 0.0
        self.pressed = set()
        self.updates = 0

    def left_joystick_float(self, x_value_float, y_value_float):
        self.stick = (x_value_float, y_value_float)

    def left_trigger_float(self, value_float):
        self.lt = value_float

    def right_trigger_float(self, value_float):
        self.rt = value_float

    def press_button(self, button):
        self.pressed.add(button)

    def release_button(self, button):
        self.pressed.discard(button)

    def update(self):
        self.updates += 1

    def reset(self):
        self.stick, self.lt, self.rt = (0.0, 0.0), 0.0, 0.0
        self.pressed.clear()


class MapperTest(unittest.TestCase):
    def setUp(self):
        self.pad = FakePad()
        self.m = Mapper(self.pad, {"horn": "X", "gearUp": "RB"})

    def test_axes(self):
        self.m.handle({"t": "axes", "steer": -0.5, "gas": 0.75, "brake": 0.25})
        self.assertEqual(self.pad.stick, (-0.5, 0.0))
        self.assertEqual(self.pad.rt, 0.75)
        self.assertEqual(self.pad.lt, 0.25)

    def test_axes_clamped_and_garbage(self):
        self.m.handle({"t": "axes", "steer": 5, "gas": -1, "brake": "nope"})
        self.assertEqual(self.pad.stick, (1.0, 0.0))
        self.assertEqual(self.pad.rt, 0.0)
        self.assertEqual(self.pad.lt, 0.0)
        self.m.handle({"t": "axes", "steer": float("nan"), "gas": None, "brake": None})
        self.assertEqual(self.pad.stick, (0.0, 0.0))

    def test_buttons(self):
        self.m.handle({"t": "btn", "id": "horn", "down": True})
        self.assertEqual(self.pad.pressed, {"X"})
        self.m.handle({"t": "btn", "id": "horn", "down": False})
        self.assertEqual(self.pad.pressed, set())

    def test_unknown_button_ignored(self):
        self.m.handle({"t": "btn", "id": "nuke", "down": True})
        self.m.handle({"t": "btn", "id": 5, "down": True})
        self.assertEqual(self.pad.pressed, set())

    def test_neutral_releases_everything(self):
        self.m.handle({"t": "axes", "steer": 1, "gas": 1, "brake": 1})
        self.m.handle({"t": "btn", "id": "gearUp", "down": True})
        self.m.neutral()
        self.assertEqual(self.pad.stick, (0.0, 0.0))
        self.assertEqual((self.pad.rt, self.pad.lt), (0.0, 0.0))
        self.assertEqual(self.pad.pressed, set())


if __name__ == "__main__":
    unittest.main()


class FakeKeyboard:
    def __init__(self):
        self.down = set()
        self.log = []

    def press(self, key):
        self.down.add(key)
        self.log.append(("down", key))

    def release(self, key):
        self.down.discard(key)
        self.log.append(("up", key))


class KeyboardTest(unittest.TestCase):
    def setUp(self):
        self.pad, self.kb = FakePad(), FakeKeyboard()
        self.m = Mapper(self.pad, {"gearUp": "RB", "horn": "X"}, self.kb,
                        {"gas": "w", "brake": "s", "horn": "h"})

    def test_gas_and_brake_become_keys_with_hysteresis(self):
        self.m.handle({"t": "axes", "steer": 0, "gas": 0.5, "brake": 0})
        self.assertEqual(self.kb.down, {"w"})
        self.assertEqual(self.pad.rt, 0.0)  # trigger not used when key mapped
        self.m.handle({"t": "axes", "steer": 0, "gas": 0.07, "brake": 0})
        self.assertEqual(self.kb.down, {"w"})  # still held (above release level)
        self.m.handle({"t": "axes", "steer": 0, "gas": 0.0, "brake": 0.9})
        self.assertEqual(self.kb.down, {"s"})
        self.assertEqual(self.kb.log.count(("down", "w")), 1)  # no key repeat spam

    def test_button_uses_key_not_gamepad(self):
        self.m.handle({"t": "btn", "id": "horn", "down": True})
        self.assertEqual(self.kb.down, {"h"})
        self.assertEqual(self.pad.pressed, set())
        self.m.handle({"t": "btn", "id": "gearUp", "down": True})  # no key -> gamepad
        self.assertEqual(self.pad.pressed, {"RB"})

    def test_neutral_releases_keys(self):
        self.m.handle({"t": "axes", "steer": 0, "gas": 1, "brake": 0})
        self.m.handle({"t": "btn", "id": "horn", "down": True})
        self.m.neutral()
        self.assertEqual(self.kb.down, set())


class FakeWheel:
    def __init__(self):
        self.value = None
        self.resets = 0

    def set_steer(self, value):
        self.value = value

    def set_pedals(self, gas, brake):
        self.pedals = (gas, brake)

    def reset(self):
        self.value = 0.0
        self.pedals = (0.0, 0.0)
        self.resets += 1


class WheelTest(unittest.TestCase):
    def test_steer_goes_to_wheel_not_stick(self):
        pad, wheel = FakePad(), FakeWheel()
        m = Mapper(pad, {}, wheel=wheel)
        m.handle({"t": "axes", "steer": -0.6, "gas": 0, "brake": 0})
        self.assertEqual(wheel.value, -0.6)
        self.assertEqual(pad.stick, (0.0, 0.0))
        m.handle({"t": "axes", "steer": 9, "gas": 0, "brake": 0})
        self.assertEqual(wheel.value, 1.0)  # clamped
        m.neutral()
        self.assertEqual(wheel.value, 0.0)


class KeysTest(unittest.TestCase):
    def test_parse_chord_and_table(self):
        from keyboard import SCANCODES, parse_chord
        self.assertEqual(parse_chord("ctrl+e"), ["ctrl", "e"])
        self.assertEqual(parse_chord("["), ["["])
        with self.assertRaises(ValueError):
            parse_chord("ctrl+banana")
        self.assertEqual(SCANCODES["w"], (0x11, False))
        self.assertEqual(SCANCODES["s"], (0x1F, False))
        self.assertEqual(SCANCODES["z"], (0x2C, False))
        self.assertEqual(SCANCODES["1"], (0x02, False))
        self.assertEqual(SCANCODES["0"], (0x0B, False))
        self.assertEqual(SCANCODES["f1"], (0x3B, False))
        self.assertTrue(SCANCODES["left"][1])

    def test_default_keys_are_all_valid_and_unique(self):
        from keyboard import parse_chord
        from mapper import DEFAULT_KEYS
        for spec in DEFAULT_KEYS.values():
            parse_chord(spec)
        self.assertEqual(len(set(DEFAULT_KEYS.values())), len(DEFAULT_KEYS))

    def test_every_phone_button_has_a_key(self):
        """The button ids live in the app and the keys here; catch one drifting from the other."""
        import re
        from mapper import DEFAULT_KEYS
        layout = (Path(__file__).resolve().parents[2] / "app/src/layout.ts").read_text(encoding="utf-8")
        ids = set(re.findall(r"\bb\('(\w+)'", layout))
        quick = re.search(r"const QUICK[^{]*\{(.*?)\};", layout, re.S).group(1)
        ids |= set(re.findall(r"^\s*(\w+):", quick, re.M))
        self.assertGreater(len(ids), 30)
        self.assertEqual(ids - set(DEFAULT_KEYS), set())


class AnalogPedalsTest(unittest.TestCase):
    def test_pedals_are_proportional_on_the_wheel_axes(self):
        pad, wheel = FakePad(), FakeWheel()
        m = Mapper(pad, {}, wheel=wheel, analog_pedals=True)
        m.handle({"t": "axes", "steer": 0.2, "gas": 0.37, "brake": 0.81})
        self.assertEqual(wheel.pedals, (0.37, 0.81))
        self.assertEqual((pad.rt, pad.lt), (0.0, 0.0))
        m.handle({"t": "axes", "steer": 0, "gas": 7, "brake": -1})
        self.assertEqual(wheel.pedals, (1.0, 0.0))  # clamped
        m.neutral()
        self.assertEqual(wheel.pedals, (0.0, 0.0))

    def test_analog_flag_ignored_without_wheel(self):
        pad = FakePad()
        m = Mapper(pad, {}, analog_pedals=True)
        m.handle({"t": "axes", "steer": 0, "gas": 0.5, "brake": 0.25})
        self.assertEqual((pad.rt, pad.lt), (0.5, 0.25))  # falls back to triggers


class MinHoldTest(unittest.TestCase):
    def test_quick_tap_keeps_the_key_down_for_the_minimum_time(self):
        now = [0.0]
        pad, kb = FakePad(), FakeKeyboard()
        m = Mapper(pad, {}, kb, {"engine": "e"}, clock=lambda: now[0])
        m.handle({"t": "btn", "id": "engine", "down": True})
        now[0] = 0.02  # finger lifts after 20 ms
        m.handle({"t": "btn", "id": "engine", "down": False})
        self.assertEqual(kb.down, {"e"})  # release is deferred
        now[0] = 0.05
        m.handle({"t": "axes", "steer": 0, "gas": 0, "brake": 0})
        self.assertEqual(kb.down, {"e"})
        now[0] = 0.10  # next phone message after the minimum has passed
        m.handle({"t": "axes", "steer": 0, "gas": 0, "brake": 0})
        self.assertEqual(kb.down, set())
        self.assertEqual(kb.log, [("down", "e"), ("up", "e")])

    def test_long_press_releases_immediately_and_repress_stays_held(self):
        now = [0.0]
        kb = FakeKeyboard()
        m = Mapper(FakePad(), {}, kb, {"engine": "e"}, clock=lambda: now[0])
        m.handle({"t": "btn", "id": "engine", "down": True})
        now[0] = 0.5
        m.handle({"t": "btn", "id": "engine", "down": False})
        self.assertEqual(kb.down, set())
        now[0] = 1.0
        m.handle({"t": "btn", "id": "engine", "down": True})
        now[0] = 1.01
        m.handle({"t": "btn", "id": "engine", "down": False})
        m.handle({"t": "btn", "id": "engine", "down": True})  # tapped again quickly
        now[0] = 2.0
        m.handle({"t": "axes", "steer": 0, "gas": 0, "brake": 0})
        self.assertEqual(kb.down, {"e"})  # still held, no stray release

    def test_neutral_releases_deferred_keys(self):
        now = [0.0]
        kb = FakeKeyboard()
        m = Mapper(FakePad(), {}, kb, {"engine": "e"}, clock=lambda: now[0])
        m.handle({"t": "btn", "id": "engine", "down": True})
        m.handle({"t": "btn", "id": "engine", "down": False})
        m.neutral()
        self.assertEqual(kb.down, set())

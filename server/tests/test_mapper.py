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

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import vjoy  # noqa: E402


class FakeDll:
    """Records SetAxis(value, device, usage) calls."""

    def __init__(self):
        self.axes = {}

    def SetAxis(self, value, device, usage):
        self.axes[usage] = value
        return True


def make_wheel(centered=(0x31, 0x32, 0x33, 0x34, 0x35)):
    w = object.__new__(vjoy.VJoyWheel)  # skip the Windows-only constructor
    w.device_id = 1
    w._dll = FakeDll()
    w._max = {u: 1000 for u in (0x30, 0x36, 0x37, *centered)}
    w._centered = list(centered)
    return w


class VJoyAxesTest(unittest.TestCase):
    def test_reset_centers_unused_axes_and_zeroes_pedals(self):
        w = make_wheel()
        w.reset()
        a = w._dll.axes
        for usage in (0x30, 0x31, 0x32, 0x33, 0x34, 0x35):
            self.assertEqual(a[usage], 500, hex(usage))  # nothing rests at an extreme
        self.assertEqual((a[0x36], a[0x37]), (0, 0))

    def test_pedals_use_sliders_not_stick_axes(self):
        w = make_wheel()
        w.set_pedals(0.25, 1.0)
        self.assertEqual(w._dll.axes, {0x36: 250, 0x37: 1000})
        w.set_steer(-1)
        self.assertEqual(w._dll.axes[0x30], 0)
        w.set_steer(1)
        self.assertEqual(w._dll.axes[0x30], 1000)


if __name__ == "__main__":
    unittest.main()

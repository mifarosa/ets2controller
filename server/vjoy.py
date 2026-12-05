"""Steering as a real joystick axis through the vJoy driver (Windows).

Talks to vJoyInterface.dll with ctypes, so no extra Python package is needed.
ETS2 treats a joystick axis as an absolute wheel position (unlike a gamepad
stick, which it smooths), so the in-game wheel follows the phone 1:1.
"""
from __future__ import annotations

import ctypes
import os
import sys

HID_USAGE_X = 0x30  # steering
HID_USAGE_Y = 0x31  # gas
HID_USAGE_Z = 0x32  # brake
VJD_STAT_OWN, VJD_STAT_FREE, VJD_STAT_BUSY, VJD_STAT_MISS = 0, 1, 2, 3

DLL_CANDIDATES = [
    r"C:\Program Files\vJoy\x64\vJoyInterface.dll",
    r"C:\Program Files (x86)\vJoy\x64\vJoyInterface.dll",
    r"C:\Program Files\vJoy\vJoyInterface.dll",
    "vJoyInterface.dll",
]


class VJoyError(RuntimeError):
    pass


class VJoyWheel:
    def __init__(self, device_id: int = 1, dll_path: str | None = None) -> None:
        if sys.platform != "win32":
            raise VJoyError("vJoy only works on Windows")
        self.device_id = device_id
        self._dll = self._load(dll_path)
        d = self._dll
        d.vJoyEnabled.restype = ctypes.c_bool
        d.GetVJDStatus.argtypes = [ctypes.c_uint]
        d.GetVJDStatus.restype = ctypes.c_int
        d.AcquireVJD.argtypes = [ctypes.c_uint]
        d.AcquireVJD.restype = ctypes.c_bool
        d.RelinquishVJD.argtypes = [ctypes.c_uint]
        d.SetAxis.argtypes = [ctypes.c_long, ctypes.c_uint, ctypes.c_uint]
        d.SetAxis.restype = ctypes.c_bool
        d.GetVJDAxisExist.argtypes = [ctypes.c_uint, ctypes.c_uint]
        d.GetVJDAxisExist.restype = ctypes.c_bool
        d.GetVJDAxisMax.argtypes = [ctypes.c_uint, ctypes.c_uint, ctypes.POINTER(ctypes.c_long)]
        d.GetVJDAxisMax.restype = ctypes.c_bool

        if not d.vJoyEnabled():
            raise VJoyError("vJoy driver is not installed or not enabled")
        status = d.GetVJDStatus(device_id)
        if status == VJD_STAT_MISS:
            raise VJoyError(f"vJoy device {device_id} does not exist (configure it in 'Configure vJoy')")
        if status == VJD_STAT_BUSY:
            raise VJoyError(f"vJoy device {device_id} is used by another program")
        if status != VJD_STAT_OWN and not d.AcquireVJD(device_id):
            raise VJoyError(f"could not acquire vJoy device {device_id}")
        self._max: dict[int, int] = {}
        for usage, name in ((HID_USAGE_X, "X"), (HID_USAGE_Y, "Y"), (HID_USAGE_Z, "Z")):
            if not d.GetVJDAxisExist(device_id, usage):
                raise VJoyError(f"vJoy device has no {name} axis enabled (enable X, Y and Z in 'Configure vJoy')")
            axis_max = ctypes.c_long(0)
            if not d.GetVJDAxisMax(device_id, usage, ctypes.byref(axis_max)) or axis_max.value <= 0:
                raise VJoyError(f"could not read the vJoy {name} axis range")
            self._max[usage] = axis_max.value
        self.reset()

    @staticmethod
    def _load(dll_path: str | None) -> ctypes.WinDLL:
        candidates = [dll_path] if dll_path else DLL_CANDIDATES
        problems: list[str] = []
        for path in candidates:
            if not path:
                continue
            if os.path.isabs(path) and not os.path.exists(path):
                problems.append(f"{path}: file does not exist")
                continue
            try:
                return ctypes.WinDLL(path)
            except OSError as e:  # e.g. 32-bit Python loading a 64-bit DLL
                problems.append(f"{path}: {e}")
        bits = "64" if sys.maxsize > 2**32 else "32"
        raise VJoyError(
            f"vJoyInterface.dll could not be loaded (this is {bits}-bit Python). Tried: "
            + "; ".join(problems)
            + ". Install vJoy, use 64-bit Python, or set vjoy_dll in config.toml."
        )

    def _set(self, usage: int, fraction: float) -> None:
        fraction = max(0.0, min(1.0, fraction))
        self._dll.SetAxis(int(fraction * self._max[usage]), self.device_id, usage)

    def set_steer(self, value: float) -> None:
        """value in [-1, 1] -> full X axis range, 0 = center."""
        self._set(HID_USAGE_X, (max(-1.0, min(1.0, value)) + 1.0) / 2.0)

    def set_pedals(self, gas: float, brake: float) -> None:
        """Analog pedals: 0 (released) .. 1 (floored) on the Y (gas) and Z (brake) axes."""
        self._set(HID_USAGE_Y, gas)
        self._set(HID_USAGE_Z, brake)

    def reset(self) -> None:
        self.set_steer(0.0)
        self.set_pedals(0.0, 0.0)

    def close(self) -> None:
        self._dll.RelinquishVJD(self.device_id)

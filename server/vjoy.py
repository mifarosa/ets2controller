"""Steering as a real joystick axis through the vJoy driver (Windows).

Talks to vJoyInterface.dll with ctypes, so no extra Python package is needed.
ETS2 treats a joystick axis as an absolute wheel position (unlike a gamepad
stick, which it smooths), so the in-game wheel follows the phone 1:1.
"""
from __future__ import annotations

import ctypes
import os
import sys

HID_USAGE_X = 0x30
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
        if not d.GetVJDAxisExist(device_id, HID_USAGE_X):
            raise VJoyError("vJoy device has no X axis enabled (enable it in 'Configure vJoy')")
        axis_max = ctypes.c_long(0)
        if not d.GetVJDAxisMax(device_id, HID_USAGE_X, ctypes.byref(axis_max)) or axis_max.value <= 0:
            raise VJoyError("could not read the vJoy X axis range")
        self._max = axis_max.value
        self.reset()

    @staticmethod
    def _load(dll_path: str | None) -> ctypes.WinDLL:
        candidates = [dll_path] if dll_path else DLL_CANDIDATES
        for path in candidates:
            if path and (os.path.isabs(path) is False or os.path.exists(path)):
                try:
                    return ctypes.WinDLL(path)
                except OSError:
                    continue
        raise VJoyError("vJoyInterface.dll not found; install vJoy or pass --vjoy-dll")

    def set_steer(self, value: float) -> None:
        """value in [-1, 1] -> full axis range, 0 = center."""
        value = max(-1.0, min(1.0, value))
        self._dll.SetAxis(int((value + 1.0) / 2.0 * self._max), self.device_id, HID_USAGE_X)

    def reset(self) -> None:
        self.set_steer(0.0)

    def close(self) -> None:
        self._dll.RelinquishVJD(self.device_id)

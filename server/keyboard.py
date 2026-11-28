"""Minimal Windows keyboard injection using scancodes (works in DirectInput games)."""
from __future__ import annotations

import ctypes
import sys
from ctypes import wintypes

# Set-1 scancodes for ETS2's default keyboard layout.
SCANCODES: dict[str, int] = {
    "w": 0x11, "s": 0x1F, "h": 0x23, "e": 0x12, "l": 0x26, "k": 0x25,
    "p": 0x19, "f": 0x21, "space": 0x39, "[": 0x1A, "]": 0x1B,
}

KEYEVENTF_KEYUP = 0x0002
KEYEVENTF_SCANCODE = 0x0008
INPUT_KEYBOARD = 1


class Keyboard:
    """press()/release() a key by name. No-op outside Windows."""

    def __init__(self) -> None:
        self.enabled = sys.platform == "win32"
        if not self.enabled:
            return

        class KEYBDINPUT(ctypes.Structure):
            _fields_ = [("wVk", wintypes.WORD), ("wScan", wintypes.WORD),
                        ("dwFlags", wintypes.DWORD), ("time", wintypes.DWORD),
                        ("dwExtraInfo", ctypes.c_size_t)]

        class MOUSEINPUT(ctypes.Structure):  # only here to give the union its real size
            _fields_ = [("dx", wintypes.LONG), ("dy", wintypes.LONG),
                        ("mouseData", wintypes.DWORD), ("dwFlags", wintypes.DWORD),
                        ("time", wintypes.DWORD), ("dwExtraInfo", ctypes.c_size_t)]

        class _U(ctypes.Union):
            _fields_ = [("ki", KEYBDINPUT), ("mi", MOUSEINPUT)]

        class INPUT(ctypes.Structure):
            _fields_ = [("type", wintypes.DWORD), ("u", _U)]

        self._KEYBDINPUT, self._INPUT = KEYBDINPUT, INPUT
        self._send = ctypes.windll.user32.SendInput

    def _send_key(self, key: str, flags: int) -> None:
        if not self.enabled or key not in SCANCODES:
            return
        inp = self._INPUT(type=INPUT_KEYBOARD)
        inp.u.ki = self._KEYBDINPUT(0, SCANCODES[key], KEYEVENTF_SCANCODE | flags, 0, 0)
        self._send(1, ctypes.byref(inp), ctypes.sizeof(inp))

    def press(self, key: str) -> None:
        self._send_key(key, 0)

    def release(self, key: str) -> None:
        self._send_key(key, KEYEVENTF_KEYUP)

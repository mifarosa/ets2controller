"""Minimal Windows keyboard injection using scancodes (works in DirectInput games)."""
from __future__ import annotations

import ctypes
import sys
from ctypes import wintypes

# Set-1 scancodes: name -> (scancode, is_extended_key).
SCANCODES: dict[str, tuple[int, bool]] = {}
for _i, _c in enumerate("qwertyuiop"):
    SCANCODES[_c] = (0x10 + _i, False)
for _i, _c in enumerate("asdfghjkl"):
    SCANCODES[_c] = (0x1E + _i, False)
for _i, _c in enumerate("zxcvbnm"):
    SCANCODES[_c] = (0x2C + _i, False)
for _i, _c in enumerate("1234567890"):
    SCANCODES[_c] = (0x02 + _i, False)
for _i in range(10):
    SCANCODES[f"f{_i + 1}"] = (0x3B + _i, False)
SCANCODES.update({
    "f11": (0x57, False), "f12": (0x58, False),
    "[": (0x1A, False), "]": (0x1B, False), ";": (0x27, False), "'": (0x28, False),
    "`": (0x29, False), "\\": (0x2B, False), ",": (0x33, False), ".": (0x34, False),
    "/": (0x35, False), "-": (0x0C, False), "=": (0x0D, False),
    "space": (0x39, False), "tab": (0x0F, False), "enter": (0x1C, False), "esc": (0x01, False),
    "shift": (0x2A, False), "ctrl": (0x1D, False), "alt": (0x38, False),
    "up": (0x48, True), "left": (0x4B, True), "right": (0x4D, True), "down": (0x50, True),
    "pageup": (0x49, True), "pagedown": (0x51, True), "home": (0x47, True), "end": (0x4F, True),
    "insert": (0x52, True), "delete": (0x53, True),
    "num/": (0x35, True), "num*": (0x37, False),
})


def parse_chord(spec: str) -> list[str]:
    """'ctrl+e' -> ['ctrl', 'e']. Raises ValueError for unknown key names."""
    parts = [p.strip().lower() for p in spec.split("+")] if spec != "+" else ["+"]
    for part in parts:
        if part not in SCANCODES:
            raise ValueError(f"unknown key {part!r} in {spec!r}")
    return parts


KEYEVENTF_EXTENDEDKEY = 0x0001
KEYEVENTF_KEYUP = 0x0002
KEYEVENTF_SCANCODE = 0x0008
INPUT_KEYBOARD = 1


class Keyboard:
    """press()/release() a key by name. No-op outside Windows."""

    def __init__(self) -> None:
        self.failures = 0  # SendInput calls that injected nothing
        self.last_error = 0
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
        self._send = ctypes.WinDLL("user32", use_last_error=True).SendInput
        self._send.argtypes = [wintypes.UINT, ctypes.c_void_p, ctypes.c_int]
        self._send.restype = wintypes.UINT

    def _send_key(self, key: str, flags: int) -> None:
        if not self.enabled or key not in SCANCODES:
            return
        scan, extended = SCANCODES[key]
        if extended:
            flags |= KEYEVENTF_EXTENDEDKEY
        inp = self._INPUT(type=INPUT_KEYBOARD)
        inp.u.ki = self._KEYBDINPUT(0, scan, KEYEVENTF_SCANCODE | flags, 0, 0)
        if self._send(1, ctypes.byref(inp), ctypes.sizeof(inp)) != 1:
            self.failures += 1
            self.last_error = ctypes.get_last_error()

    def press(self, spec: str) -> None:
        """Press a key or chord such as 'ctrl+e' (modifiers go down first)."""
        for key in parse_chord(spec):
            self._send_key(key, 0)

    def release(self, spec: str) -> None:
        for key in reversed(parse_chord(spec)):
            self._send_key(key, KEYEVENTF_KEYUP)

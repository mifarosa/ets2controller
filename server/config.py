"""Server settings loaded from config.toml (Python 3.11+)."""
from __future__ import annotations

import tomllib
from dataclasses import dataclass, fields
from pathlib import Path

DEFAULT_PATH = Path(__file__).with_name("config.toml")
STEERING_CHOICES = ("auto", "vjoy", "gamepad")
PEDALS_CHOICES = ("auto", "vjoy", "keys", "gamepad")


class ConfigError(ValueError):
    pass


@dataclass
class Config:
    port: int = 8765
    pin: str = ""
    steering: str = "auto"
    pedals: str = "auto"
    keyboard: bool = True
    vjoy_device: int = 1
    vjoy_dll: str = ""
    debug: bool = False


def load_config(path: Path | str | None = None) -> Config:
    path = Path(path) if path else DEFAULT_PATH
    if not path.exists():
        return Config()  # no file: defaults
    try:
        raw = tomllib.loads(path.read_text(encoding="utf-8"))
    except tomllib.TOMLDecodeError as e:
        raise ConfigError(f"{path.name}: invalid TOML ({e})") from e

    known = {f.name: f for f in fields(Config)}
    cfg = Config()
    for key, value in raw.items():
        if key not in known:
            raise ConfigError(f"{path.name}: unknown setting '{key}' (valid: {', '.join(known)})")
        expected = type(getattr(cfg, key))
        # bool is a subclass of int, so check it explicitly
        if type(value) is not expected:
            raise ConfigError(f"{path.name}: '{key}' must be {expected.__name__}, got {value!r}")
        setattr(cfg, key, value)

    if not 1 <= cfg.port <= 65535:
        raise ConfigError(f"{path.name}: 'port' must be 1-65535")
    if cfg.steering not in STEERING_CHOICES:
        raise ConfigError(f"{path.name}: 'steering' must be one of {', '.join(STEERING_CHOICES)}")
    if cfg.pedals not in PEDALS_CHOICES:
        raise ConfigError(f"{path.name}: 'pedals' must be one of {', '.join(PEDALS_CHOICES)}")
    if not 1 <= cfg.vjoy_device <= 16:
        raise ConfigError(f"{path.name}: 'vjoy_device' must be 1-16")
    return cfg

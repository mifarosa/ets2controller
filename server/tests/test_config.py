import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from config import DEFAULT_PATH, Config, ConfigError, load_config  # noqa: E402


def write(text: str) -> Path:
    f = tempfile.NamedTemporaryFile("w", suffix=".toml", delete=False, encoding="utf-8")
    f.write(text)
    f.close()
    return Path(f.name)


class ConfigTest(unittest.TestCase):
    def test_shipped_config_is_valid(self):
        cfg = load_config(DEFAULT_PATH)
        self.assertEqual(cfg.port, 8765)
        self.assertEqual(cfg.steering, "auto")
        self.assertEqual(cfg.pedals, "auto")
        self.assertTrue(cfg.keyboard)

    def test_missing_file_gives_defaults(self):
        self.assertEqual(load_config("/nonexistent/config.toml"), Config())

    def test_overrides(self):
        cfg = load_config(write('port = 9000\npin = "42"\nsteering = "vjoy"\nkeyboard = false\ndebug = true\n'))
        self.assertEqual((cfg.port, cfg.pin, cfg.steering, cfg.keyboard, cfg.debug), (9000, "42", "vjoy", False, True))

    def test_errors(self):
        for text in ['port = "x"', "keyboard = 1", 'steering = "boat"', "port = 0", "typo = 1", "port = ", "vjoy_device = 99", 'pedals = "feet"']:
            with self.assertRaises(ConfigError, msg=text):
                load_config(write(text))


if __name__ == "__main__":
    unittest.main()

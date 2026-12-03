import asyncio
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import websockets  # noqa: E402

from mapper import Mapper  # noqa: E402
from server import Bridge  # noqa: E402
from test_mapper import FakePad  # noqa: E402


class BridgeTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.pad = FakePad()
        self.bridge = Bridge(Mapper(self.pad, {"horn": "X"}), pin="1234")
        self.bridge.loop = asyncio.get_running_loop()
        self.srv = await websockets.serve(self.bridge.handler, "127.0.0.1", 0)
        self.port = self.srv.sockets[0].getsockname()[1]

    async def asyncTearDown(self):
        self.srv.close()
        await self.srv.wait_closed()

    async def test_good_pin_and_input(self):
        async with websockets.connect(f"ws://127.0.0.1:{self.port}") as ws:
            await ws.send(json.dumps({"t": "hello", "pin": "1234"}))
            self.assertEqual(json.loads(await ws.recv())["t"], "ready")
            await ws.send(json.dumps({"t": "axes", "steer": 0.4, "gas": 1, "brake": 0}))
            await ws.send(json.dumps({"t": "btn", "id": "horn", "down": True}))
            await asyncio.sleep(0.1)
            self.assertEqual(self.pad.stick, (0.4, 0.0))
            self.assertEqual(self.pad.pressed, {"X"})
            self.bridge.on_rumble(200, 50)
            msg = json.loads(await asyncio.wait_for(ws.recv(), 1))
            self.assertEqual(msg, {"t": "rumble", "large": 200, "small": 50})
        await asyncio.sleep(0.1)
        self.assertEqual(self.pad.pressed, set())  # released on disconnect

    async def test_bad_pin_rejected(self):
        async with websockets.connect(f"ws://127.0.0.1:{self.port}") as ws:
            await ws.send(json.dumps({"t": "hello", "pin": "0000"}))
            await ws.send(json.dumps({"t": "axes", "steer": 1, "gas": 1, "brake": 0}))
            with self.assertRaises(websockets.ConnectionClosed):
                while True:
                    await asyncio.wait_for(ws.recv(), 1)
        self.assertEqual(self.pad.stick, (0.0, 0.0))

    async def _try(self, pin):
        async with websockets.connect(f"ws://127.0.0.1:{self.port}") as ws:
            await ws.send(json.dumps({"t": "hello", "pin": pin}))
            try:
                return json.loads(await asyncio.wait_for(ws.recv(), 1))
            except websockets.ConnectionClosed:
                return None

    async def test_repeated_wrong_pins_lock_the_address_out(self):
        for _ in range(5):
            self.assertEqual((await self._try("0000"))["msg"], "bad pin")
        # Even the right PIN is refused for a while now.
        self.assertIn("too many", (await self._try("1234"))["msg"])
        # After the lockout the right PIN works again.
        ip = next(iter(self.bridge._failures))
        self.bridge._failures[ip] = (0, 0.0)
        self.assertEqual((await self._try("1234"))["t"], "ready")

    async def test_non_string_pin_is_rejected(self):
        self.assertEqual((await self._try(1234))["msg"], "bad pin")


if __name__ == "__main__":
    unittest.main()

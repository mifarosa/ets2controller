# ETS2 Controller

Turn your iPhone into a steering wheel for **Euro Truck Simulator 2** (or any PC game that reads a gamepad).

```
iPhone (Expo app)  --Wi-Fi / WebSocket-->  PC (server/server.py)  -->  virtual Xbox 360 pad (ViGEm)  -->  ETS2
        tilt = steering, pedals, buttons                                       <-- rumble -> haptics --
```

- **Steering:** tilt the phone like a wheel (accelerometer, 60 Hz).
- **Pedals:** two analog pedals; the higher your finger, the more you press.
- **Buttons:** blinkers, hazard, horn, lights, wipers, engine, park brake, gear +/-, retarder, engine brake,
  cruise control, lift axle, diff lock, trailer, look left/right, cameras and more.
- **Multi-touch:** gas + gear shifting + steering at the same time.
- **Haptics:** game rumble is forwarded to the phone.

## Steering modes (switch in-game with the **mode** tab)

| Mode | How it works |
|---|---|
| **Tilt** | Turn the phone like a wheel. Rotation is absolute: with the default 270° total (±135°), turning the phone 135° gives full lock. Tap **Center** to recalibrate. |
| **Wheel** | Drag the on-screen wheel in a circle; it can turn more than a half-turn and springs back to center when you let go. |
| **Arrows** | Hold the big left/right buttons; steering ramps up while held and returns to center on release. |

The tabs **1 / 2 / 3** switch button pages (drive, truck, cameras).

## Settings (on the connect screen, or the **Settings** tab while driving)

While driving, the top row shows how the current wheel angle turns into steering, so you can tune it live.

| Setting | What it does |
|---|---|
| Phone / wheel rotation | Rotation needed for full lock. Higher = slower steering. Tilt: 90°–360° in total, on-screen wheel: 180°–1080°. |
| Center softness | 0% = linear. Higher = calmer around straight ahead; full lock stays reachable. |
| Dead zone | Tilt only: small turns that are ignored. |
| Return to center | On-screen wheel and arrows: how fast steering straightens itself. 0% = it stays where you leave it. |
| Brake strength / softness | Braking with the pedal fully pressed / how gentle light presses are. |
| Invert steering, Vibration | Tilt direction; button taps and game rumble. |

**Steering too fast?** Raise the rotation first, then Center softness.

## 1. PC side (Windows)

1. Install the **ViGEmBus** driver: https://github.com/nefarius/ViGEmBus/releases
2. Install Python 3.11+, edit `server/config.toml` (PIN, steering mode, keyboard on/off, ...) and run:

```bash
cd server
pip install -r requirements.txt
python server.py
```

It prints the address(es) to type on the phone. Setting a `pin` in `config.toml` is recommended
(anyone on your Wi-Fi could otherwise drive your virtual gamepad). Allow Python through
the Windows firewall for private networks (port 8765).

## 2. iPhone app

```bash
cd app
npm install
npx eas-cli@latest login
npx eas-cli@latest build --profile development --platform ios   # or --profile preview
```

Installing on a physical iPhone needs an Apple Developer account for EAS to sign the build
(`eas device:create` registers your phone for internal distribution).
For a dev build, then run `npx expo start --dev-client` and open the app.

On first launch enter the PC address and the PIN, hold the phone in landscape like a wheel
and tap **Connect**. Tap **Center** any time to recalibrate the straight-ahead position.
If steering goes the wrong way, flip **Invert steering** in the settings.

## 2b. Steering as a real wheel axis (vJoy, recommended)

A gamepad stick makes ETS2 smooth and rate-limit steering, so the in-game wheel does not
follow your tilt 1:1. With **vJoy** the phone becomes a joystick X axis that ETS2 applies as an
absolute wheel position.

1. Install the vJoy driver (e.g. the signed 2.1.9.x build from https://github.com/jshafer817/vJoy/releases) and reboot.
2. Open **Configure vJoy**, device 1: tick **X**, **Slider** and **Dial/Slider2** (the other axes may stay on; the server keeps them centered), then Apply.
3. In `server/config.toml` set `steering = "auto"` (default: vJoy when present, else gamepad stick),
   `"vjoy"` (fail loudly if vJoy is missing) or `"gamepad"`. On start the server prints
   `steering: vJoy device 1, X axis (absolute)`.
4. In ETS2: Options > Controls > **Steering**, click the row and turn the phone: it binds to the
   vJoy X axis. Do the same for **Acceleration** (press the gas pedal on the phone: vJoy slider) and
   **Brake** (vJoy slider 2). Pedals are then analog: the higher your finger on the pedal, the more you press. Remove/unbind the left-stick steering if it is still assigned. Set steering
   non-linearity to 0 (the app has its own curve). If the in-game wheel still turns too far for your
   movement, lower the in-game steering sensitivity.

If a control does not respond in the game:

- Start `server.py` **before** ETS2; the game may only look for controllers when it starts.
- In Options > Controls, vJoy must be selected as an input device next to the keyboard.
- Pedals rest at the end of their axis, not in the middle: if ETS2 offers an axis mode, pick the full-range one.
  If a pedal reads 100% while you are not touching it, switch on **Invert** for it in the game.

## 3. ETS2 setup

By default the bridge sends every phone button as ETS2's default keyboard key, so buttons need no in-game
binding (keep the ETS2 window focused). Set `keyboard = false` in `config.toml` for gamepad only; the
gamepad has just the 11 buttons listed below.
With `pedals = "keys"` (or no vJoy) gas and brake are only on/off; the default `pedals = "auto"` uses the analog vJoy axes whenever vJoy is available.

| Phone | Key | Phone | Key | Phone | Key |
|---|---|---|---|---|---|
| Horn / Air horn | H / N | Gear + / − | Shift / Ctrl | Cruise | C |
| Lights / High beam / Flash | L / K / J | Retarder + / − | ; / ' | **Cruise + / −** | **= / −** (bind once) |
| Signals / Hazard | [ ] / F | Engine brake | B | Look left / right | Num / and Num * |
| Engine / Park | E / Space | Diff lock / Lift axle | V / U | Cam 1–8 | 1–8 |
| Wipers / Beacon | P / O | Trailer | T | Mirrors / Map | F2 / M |
| Dash (display) | I | CB talk | X | | |

- **Cruise + / −** seem to have no default key in ETS2. Bind them once: Options > Controls, click the row for
  increasing (or decreasing) the cruise control speed, then tap the button on the phone.
- The keys come from community key lists and a published `controls.sii`, not from testing in the game. CB talk
  (X, Convoy voice chat) is the least certain. If a button does nothing, compare its row in
  Options > Controls and change the key there or in `DEFAULT_KEYS` in `server/mapper.py`.
- Shifting up quickly presses Shift several times, which can open the Windows **Sticky Keys** prompt. Turn off
  its keyboard shortcut in Windows Settings > Accessibility > Keyboard.

### Gamepad mapping (keyboard = false)

In-game: *Options → Controls →* choose **Gamepad** and bind. Default mapping sent by the bridge:

| Phone | Virtual Xbox pad |
|---|---|
| Steering | Left stick X |
| Gas / Brake | Right trigger / Left trigger |
| Gear + / − | RB / LB |
| Left / Right blinker | D-pad left / right |
| Lights / Hazard | D-pad up / down |
| High beam / Horn | Y / X |
| Wipers / Park brake | B / A |
| Engine | Start |

Bind these in ETS2's controls menu to whatever actions you like; change the layout in
`server/mapper.py` (`DEFAULT_BUTTON_NAMES`) and `app/src/layout.ts`.

## Tests

```bash
cd server && python -m unittest discover -s tests
cd app && npm test && npm run typecheck
```

## Protocol

Phone → PC: `{"t":"hello","pin":"…"}`, `{"t":"axes","steer":-1..1,"gas":0..1,"brake":0..1}`, `{"t":"btn","id":"horn","down":true}`
PC → phone: `{"t":"ready"}`, `{"t":"rumble","large":0-255,"small":0-255}`, `{"t":"error","msg":"…"}`
If the phone stops sending for 0.5 s the pad is centered and all buttons are released.

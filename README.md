# ETS2 Controller

Turn your iPhone into a steering wheel for **Euro Truck Simulator 2** (or any PC game that reads a gamepad).

```
iPhone (Expo app)  --Wi-Fi / WebSocket-->  PC (server/server.py)  -->  virtual Xbox 360 pad (ViGEm)  -->  ETS2
        tilt = steering, pedals, buttons                                       <-- rumble -> haptics --
```

- **Steering:** tilt the phone like a wheel (accelerometer, 60 Hz).
- **Pedals:** two analog pedals; the higher your finger, the more you press.
- **Buttons:** blinkers, hazard, horn, lights, high beam, wipers, engine, park brake, gear +/-.
- **Multi-touch:** gas + gear shifting + steering at the same time.
- **Haptics:** game rumble is forwarded to the phone.

## Steering modes (switch in-game with the **mode** tab)

| Mode | How it works |
|---|---|
| **Tilt** | Turn the phone like a wheel. Rotation is absolute: with the default 270° total (±135°), turning the phone 135° gives full lock. Tap **Center** to recalibrate. |
| **Wheel** | Drag the on-screen wheel in a circle; it can turn more than a half-turn and springs back to center when you let go. |
| **Arrows** | Hold the big left/right buttons; steering ramps up while held and returns to center on release. |

Total wheel rotation (90°–360°) is set on the connect screen. The tabs **1 / 2 / 3** switch button pages
(drive, truck, cameras).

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
If steering goes the wrong way, flip **Invert** on the connect screen.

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
   sensitivity to the maximum and non-linearity to the minimum.

## 3. ETS2 setup

By default the bridge sends **gas (W), brake (S), horn (H), engine (E), park brake (Space),
lights (L), high beam (K), wipers (P), blinkers ([ and ]) and hazard (F)** as ETS2's default
keyboard keys, so those need no in-game binding (keep the ETS2 window focused). Steering and
gear +/- still go through the virtual gamepad. Set `keyboard = false` in `config.toml` for gamepad only.
With `pedals = "keys"` (or no vJoy) gas and brake are only on/off; the default `pedals = "auto"` uses the analog vJoy axes whenever vJoy is available.
The key for every phone button is listed in `server/mapper.py` (`DEFAULT_KEYS`). They are my best
recollection of ETS2's default keys and are **not verified** in-game, especially hazard (F), trailer (T),
beacon (O), cab light (I) and the camera digits: check Options > Controls, and if a key differs either
rebind it in the game or change it in `DEFAULT_KEYS`.

### Gamepad mapping (steering, gear, and with keyboard = false everything)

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
Tip: set ETS2 steering sensitivity/non-linearity to taste, and the range (±90° default) on the app.

## Tests

```bash
cd server && python -m unittest discover -s tests
cd app && npm test && npm run typecheck
```

## Protocol

Phone → PC: `{"t":"hello","pin":"…"}`, `{"t":"axes","steer":-1..1,"gas":0..1,"brake":0..1}`, `{"t":"btn","id":"horn","down":true}`
PC → phone: `{"t":"ready"}`, `{"t":"rumble","large":0-255,"small":0-255}`, `{"t":"error","msg":"…"}`
If the phone stops sending for 0.5 s the pad is centered and all buttons are released.

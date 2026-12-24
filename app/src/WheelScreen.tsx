import { useKeepAwake } from 'expo-keep-awake';
import { Accelerometer } from 'expo-sensors';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState } from 'react';
import { GestureResponderEvent, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Connection, Status } from './connection';
import { isQuick, layoutZones, MODES, PAGE_COUNT, type Rect, type Zone } from './layout';
import { SettingsPanel } from './SettingsPanel';
import type { Settings } from './settingsModel';
import {
  angleAround,
  brakeOutput,
  rampSteer,
  rollDeg,
  smooth,
  soften,
  springRate,
  steerFrom,
  touchWheelStep,
  type TouchWheelState,
} from './steering';
import { useTheme, type Theme } from './theme';
import { TouchRouter, type TouchPoint } from './touchRouter';

interface Props {
  settings: Settings;
  connection: Connection;
  status: Status;
  rumbleRef: React.MutableRefObject<(large: number, small: number) => void>;
  onChange: (s: Settings) => void;
  onExit: () => void;
}

const SEND_HZ = 60;

export function WheelScreen({ settings, connection, status, rumbleRef, onChange, onExit }: Props) {
  useKeepAwake();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const mode = settings.steerMode;
  const [showSettings, setShowSettings] = useState(false);
  const settingsOpen = useRef(false); // same as showSettings, but current before the next render
  const [page, setPage] = useState(0);
  const layout = useMemo(() => layoutZones(width, height, { mode, page, insets }), [width, height, mode, page, insets]);
  const router = useRef(new TouchRouter(layout.zones));
  useEffect(() => router.current.setZones(layout.zones), [layout]);

  // Live values read by the send loop (refs: no re-render per sample).
  const pedals = useRef({ gas: 0, brake: 0 });
  const held = useRef(new Set<string>());
  const hold = useRef(new Set<string>());
  const wheelTouch = useRef<{ x: number; y: number } | null>(null);
  const wheelRect = useRef<Rect>(layout.wheel);
  const touchWheel = useRef<TouchWheelState>({ angle: 0, lastTouch: null });
  const steer = useRef(0);
  const angle = useRef<number | null>(null);
  const calib = useRef<{ center: number; sign: 1 | -1 } | null>(null);
  const needCalib = useRef(true);
  const cfg = useRef(settings);
  cfg.current = settings;

  // Touch mode: the wheel center is the center of the steering area.
  const wheelZone = layout.zones.find((z) => z.id === 'wheel');
  wheelRect.current = wheelZone ? wheelZone.rect : layout.wheel;

  const [ui, setUi] = useState({ gas: 0, brake: 0, down: new Set<string>(), hold: new Set<string>(), angle: 0, output: 0 });

  /** Straighten the wheel; in tilt mode the current phone angle becomes the center. */
  const recenter = () => {
    steer.current = 0;
    touchWheel.current = { angle: 0, lastTouch: null };
    needCalib.current = true;
  };
  useEffect(recenter, [mode]);

  // Accelerometer -> roll angle (used in tilt mode).
  useEffect(() => {
    Accelerometer.setUpdateInterval(1000 / SEND_HZ);
    const sub = Accelerometer.addListener(({ x, y }) => {
      if (needCalib.current) {
        const sign: 1 | -1 = x >= 0 ? 1 : -1;
        calib.current = { sign, center: rollDeg(x, y, sign) };
        needCalib.current = false;
      }
      if (calib.current) angle.current = rollDeg(x, y, calib.current.sign);
    });
    return () => sub.remove();
  }, []);

  // Send loop + visual refresh.
  useEffect(() => {
    let tick = 0;
    let last = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const c = cfg.current;
      const returnRate = springRate(c.spring); // full locks per second
      let visual = 0;

      if (c.steerMode === 'tilt') {
        if (angle.current != null && calib.current) {
          const target = steerFrom(angle.current, calib.current.center, {
            rangeDeg: c.rangeDeg,
            deadzoneDeg: c.deadzoneDeg,
            invert: c.invert,
          });
          steer.current = smooth(steer.current, target, 0.5);
        }
        visual = steer.current * c.rangeDeg;
      } else if (c.steerMode === 'touch') {
        const r = wheelRect.current;
        const t = wheelTouch.current;
        const a = t ? angleAround(r.x + r.w / 2, r.y + r.h / 2, t.x, t.y) : null;
        touchWheel.current = touchWheelStep(touchWheel.current, a, c.wheelRangeDeg, dt, returnRate * c.wheelRangeDeg);
        steer.current = touchWheel.current.angle / c.wheelRangeDeg;
        visual = touchWheel.current.angle;
      } else {
        const dir = (hold.current.has('steerRight') ? 1 : 0) - (hold.current.has('steerLeft') ? 1 : 0);
        steer.current = rampSteer(steer.current, dir as -1 | 0 | 1, dt, undefined, returnRate);
        visual = steer.current * c.rangeDeg;
      }

      const output = soften(steer.current, c.steerSoftness);
      connection.send({
        t: 'axes',
        steer: output,
        gas: pedals.current.gas,
        brake: brakeOutput(pedals.current.brake, c.brakeStrength, c.brakeSoftness),
      });
      if (++tick % 3 === 0) setUi((u) => ({ ...u, angle: visual, output }));
    }, 1000 / SEND_HZ);
    return () => clearInterval(id);
  }, [connection]);

  // Rumble from the game -> haptics (throttled).
  useEffect(() => {
    let last = 0;
    rumbleRef.current = (large, small) => {
      if (!cfg.current.haptics) return;
      const now = Date.now();
      const strength = Math.max(large, small);
      if (strength < 20 || now - last < 90) return;
      last = now;
      const style =
        strength > 160
          ? Haptics.ImpactFeedbackStyle.Heavy
          : strength > 70
            ? Haptics.ImpactFeedbackStyle.Medium
            : Haptics.ImpactFeedbackStyle.Light;
      Haptics.impactAsync(style);
    };
    return () => {
      rumbleRef.current = () => {};
    };
  }, [rumbleRef]);

  // Release everything when leaving the screen.
  useEffect(
    () => () => {
      for (const id of held.current) connection.send({ t: 'btn', id, down: false });
      held.current.clear();
    },
    [connection],
  );

  const onTouches = (e: GestureResponderEvent) => {
    // `touches` also lists fingers on the settings panel; never route those to the controls.
    if (!settingsOpen.current) applyTouches(e.nativeEvent.touches as unknown as TouchPoint[]);
  };

  const applyTouches = (touches: TouchPoint[]) => {
    const s = router.current.update(touches);
    pedals.current = { gas: s.gas, brake: s.brake };
    hold.current = s.hold;
    wheelTouch.current = s.wheelTouch;

    for (const id of s.down) {
      if (!held.current.has(id)) {
        connection.send({ t: 'btn', id, down: true });
        if (cfg.current.haptics) Haptics.selectionAsync();
      }
    }
    for (const id of held.current) {
      if (!s.down.has(id)) connection.send({ t: 'btn', id, down: false });
    }
    held.current = s.down;

    for (const id of s.uiPressed) {
      if (id === 'center') recenter();
      else if (id === 'exit') onExit();
      else if (id === 'settings') return openSettings();
      else if (id === 'mode') {
        const next = MODES[(MODES.indexOf(cfg.current.steerMode) + 1) % MODES.length];
        onChange({ ...cfg.current, steerMode: next });
        if (cfg.current.haptics) Haptics.selectionAsync();
      } else if (id.startsWith('page')) {
        setPage(Math.min(PAGE_COUNT - 1, Number(id.slice(4)) || 0));
      }
    }
    setUi((u) => ({ ...u, gas: s.gas, brake: s.brake, down: s.down, hold: s.hold }));
  };

  const openSettings = () => {
    settingsOpen.current = true;
    applyTouches([]); // let go of the pedals and buttons
    setShowSettings(true);
  };

  const statusText =
    status === 'connected' ? '● Connected' : status === 'connecting' ? '● Connecting…' : '● Offline';
  const statusColor = status === 'connected' ? theme.good : status === 'connecting' ? theme.warn : theme.bad;

  // The panel is a sibling, not a child: its touches must not bubble into onTouches.
  return (
    <>
      <View
        style={styles.root}
        onStartShouldSetResponder={() => true}
        onTouchStart={onTouches}
        onTouchMove={onTouches}
        onTouchEnd={onTouches}
        onTouchCancel={onTouches}>
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Text style={[styles.status, rectStyle(layout.status), { color: statusColor }]}>
            {statusText}  {Math.round(ui.angle)}°
          </Text>
          {mode === 'touch' && wheelZone && <View style={[rectStyle(wheelZone.rect), styles.touchArea]} />}
          <WheelVisual rect={layout.wheel} angle={ui.angle} styles={styles} />
          {layout.zones.map((z) => (
            <ZoneView key={z.id} zone={z} ui={ui} page={page} styles={styles} theme={theme} />
          ))}
        </View>
      </View>
      {showSettings && (
        <SettingsPanel
          settings={settings}
          onChange={onChange}
          onClose={() => {
            settingsOpen.current = false;
            setShowSettings(false);
          }}
          live={{ angle: ui.angle, output: ui.output }}
        />
      )}
    </>
  );
}

function rectStyle(r: Rect) {
  return { position: 'absolute' as const, left: r.x, top: r.y, width: r.w, height: r.h };
}

function WheelVisual({ rect, angle, styles }: { rect: Rect; angle: number; styles: Styles }) {
  const border = Math.max(5, rect.w * 0.05);
  return (
    <View
      style={[
        rectStyle(rect),
        styles.wheel,
        { borderRadius: rect.w / 2, borderWidth: border, transform: [{ rotate: `${angle}deg` }] },
      ]}>
      <View style={[styles.wheelMark, { top: -border }]} />
      <View style={styles.spokeH} />
      <View style={styles.spokeV} />
    </View>
  );
}

function ZoneView({
  zone,
  ui,
  page,
  styles,
  theme,
}: {
  zone: Zone;
  ui: { gas: number; brake: number; down: Set<string>; hold: Set<string> };
  page: number;
  styles: Styles;
  theme: Theme;
}) {
  const r = zone.rect;
  if (zone.kind === 'wheel') return null;
  if (zone.kind === 'pedal') {
    const v = zone.id === 'gas' ? ui.gas : ui.brake;
    const color = zone.id === 'gas' ? theme.good : theme.bad;
    return (
      <View
        style={[rectStyle(r), styles.pedal]}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={zone.id === 'gas' ? 'Gas pedal' : 'Brake pedal'}
        accessibilityValue={{ text: `${Math.round(v * 100)} percent` }}>
        <View
          style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: `${v * 100}%`, backgroundColor: color, opacity: 0.85 }}
        />
        <Text style={styles.pedalLabel}>{zone.label}</Text>
      </View>
    );
  }
  const active =
    (zone.kind === 'btn' && ui.down.has(zone.id)) ||
    (zone.kind === 'hold' && ui.hold.has(zone.id)) ||
    zone.id === `page${page}`;
  return (
    <View
      accessible
      accessibilityRole="button"
      accessibilityLabel={zone.kind === 'hold' ? (zone.id === 'steerLeft' ? 'Steer left' : 'Steer right') : zone.label}
      accessibilityState={{ selected: active }}
      style={[rectStyle(r), styles.button, zone.kind === 'hold' && styles.holdButton, isQuick(zone.id) && styles.quickButton, active && styles.buttonActive]}>
      <Text style={[styles.buttonText, zone.kind === 'hold' && { fontSize: 36 }]}>{zone.label}</Text>
    </View>
  );
}

type Styles = ReturnType<typeof makeStyles>;

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: t.bg },
    status: { fontSize: 14, fontWeight: '600', textAlignVertical: 'center', lineHeight: 44 },
    touchArea: { borderRadius: 24, backgroundColor: t.surfaceAlt, borderWidth: 1, borderColor: t.border },
    wheel: { borderColor: t.wheel, alignItems: 'center', justifyContent: 'center' },
    wheelMark: { position: 'absolute', width: 10, height: 18, backgroundColor: t.mark, borderRadius: 3 },
    spokeH: { position: 'absolute', width: '80%', height: 6, backgroundColor: t.wheel },
    spokeV: { position: 'absolute', height: '40%', width: 6, backgroundColor: t.wheel, bottom: 0 },
    pedal: { backgroundColor: t.surface, borderRadius: 16, overflow: 'hidden', justifyContent: 'flex-end', alignItems: 'center', borderWidth: 1, borderColor: t.border },
    pedalLabel: { color: t.text, fontWeight: '700', letterSpacing: 2, marginBottom: 14 },
    button: { backgroundColor: t.surface, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: t.border },
    // Signals/horn next to the pedals: tinted so they read as their own cluster.
    quickButton: { backgroundColor: t.surfaceAlt, borderColor: t.accent, borderWidth: 1.5 },
    holdButton: { backgroundColor: t.surfaceAlt, borderRadius: 24 },
    // Pressed: filled with the accent color and slightly shrunk, so a press is
    // visible even under a thumb.
    buttonActive: { backgroundColor: t.accent, borderColor: t.accent, transform: [{ scale: 0.95 }] },
    buttonText: { color: t.text, fontSize: 14, fontWeight: '600', textAlign: 'center', paddingHorizontal: 6 },
  });

import { useKeepAwake } from 'expo-keep-awake';
import { Accelerometer } from 'expo-sensors';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState } from 'react';
import { GestureResponderEvent, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import type { Connection, Status } from './connection';
import { layoutZones, MODES, PAGE_COUNT, type Rect, type Zone } from './layout';
import type { Settings } from './settings';
import {
  angleAround,
  rampSteer,
  rollDeg,
  smooth,
  steerFrom,
  touchWheelStep,
  type SteerMode,
  type TouchWheelState,
} from './steering';
import { TouchRouter, type TouchPoint } from './touchRouter';

interface Props {
  settings: Settings;
  connection: Connection;
  status: Status;
  rumbleRef: React.MutableRefObject<(large: number, small: number) => void>;
  onModeChange: (mode: SteerMode) => void;
  onExit: () => void;
}

const SEND_HZ = 60;

export function WheelScreen({ settings, connection, status, rumbleRef, onModeChange, onExit }: Props) {
  useKeepAwake();
  const { width, height } = useWindowDimensions();
  const [mode, setMode] = useState<SteerMode>(settings.steerMode);
  const [page, setPage] = useState(0);
  const layout = useMemo(() => layoutZones(width, height, { mode, page }), [width, height, mode, page]);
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
  const modeRef = useRef(mode);
  const cfg = useRef(settings);
  cfg.current = settings;
  modeRef.current = mode;

  // Touch mode: the wheel center is the center of the steering area.
  const wheelZone = layout.zones.find((z) => z.id === 'wheel');
  wheelRect.current = wheelZone ? wheelZone.rect : layout.wheel;

  const [ui, setUi] = useState({ gas: 0, brake: 0, down: new Set<string>(), hold: new Set<string>(), angle: 0 });

  useEffect(() => {
    // Re-center and recalibrate whenever the mode changes.
    steer.current = 0;
    touchWheel.current = { angle: 0, lastTouch: null };
    needCalib.current = true;
  }, [mode]);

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
      const range = cfg.current.rangeDeg;
      let visual = 0;

      if (modeRef.current === 'tilt') {
        if (angle.current != null && calib.current) {
          const target = steerFrom(angle.current, calib.current.center, {
            rangeDeg: range,
            deadzoneDeg: 3,
            invert: cfg.current.invert,
          });
          steer.current = smooth(steer.current, target, 0.5);
        }
        visual = steer.current * range;
      } else if (modeRef.current === 'touch') {
        const r = wheelRect.current;
        const t = wheelTouch.current;
        const a = t ? angleAround(r.x + r.w / 2, r.y + r.h / 2, t.x, t.y) : null;
        touchWheel.current = touchWheelStep(touchWheel.current, a, range, dt);
        steer.current = touchWheel.current.angle / range;
        visual = touchWheel.current.angle;
      } else {
        const dir = (hold.current.has('steerRight') ? 1 : 0) - (hold.current.has('steerLeft') ? 1 : 0);
        steer.current = rampSteer(steer.current, dir as -1 | 0 | 1, dt);
        visual = steer.current * range;
      }

      connection.send({
        t: 'axes',
        steer: steer.current,
        gas: pedals.current.gas,
        brake: pedals.current.brake,
      });
      if (++tick % 3 === 0) setUi((u) => ({ ...u, angle: visual }));
    }, 1000 / SEND_HZ);
    return () => clearInterval(id);
  }, [connection]);

  // Rumble from the game -> haptics (throttled).
  useEffect(() => {
    let last = 0;
    rumbleRef.current = (large, small) => {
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
    const touches = e.nativeEvent.touches as unknown as TouchPoint[];
    const s = router.current.update(touches);
    pedals.current = { gas: s.gas, brake: s.brake };
    hold.current = s.hold;
    wheelTouch.current = s.wheelTouch;

    for (const id of s.down) {
      if (!held.current.has(id)) {
        connection.send({ t: 'btn', id, down: true });
        Haptics.selectionAsync();
      }
    }
    for (const id of held.current) {
      if (!s.down.has(id)) connection.send({ t: 'btn', id, down: false });
    }
    held.current = s.down;

    for (const id of s.uiPressed) {
      if (id === 'center') needCalib.current = true;
      else if (id === 'exit') onExit();
      else if (id === 'mode') {
        const next = MODES[(MODES.indexOf(modeRef.current) + 1) % MODES.length];
        setMode(next);
        onModeChange(next);
        Haptics.selectionAsync();
      } else if (id.startsWith('page')) {
        setPage(Math.min(PAGE_COUNT - 1, Number(id.slice(4)) || 0));
      }
    }
    setUi((u) => ({ ...u, gas: s.gas, brake: s.brake, down: s.down, hold: s.hold }));
  };

  const statusText =
    status === 'connected' ? '● Connected' : status === 'connecting' ? '● Connecting…' : '● Offline';
  const statusColor = status === 'connected' ? '#3fb950' : status === 'connecting' ? '#d29922' : '#f85149';

  return (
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
        <WheelVisual rect={layout.wheel} angle={ui.angle} />
        {layout.zones.map((z) => (
          <ZoneView key={z.id} zone={z} ui={ui} page={page} />
        ))}
      </View>
    </View>
  );
}

function rectStyle(r: Rect) {
  return { position: 'absolute' as const, left: r.x, top: r.y, width: r.w, height: r.h };
}

function WheelVisual({ rect, angle }: { rect: Rect; angle: number }) {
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
}: {
  zone: Zone;
  ui: { gas: number; brake: number; down: Set<string>; hold: Set<string> };
  page: number;
}) {
  const r = zone.rect;
  if (zone.kind === 'wheel') return null;
  if (zone.kind === 'pedal') {
    const v = zone.id === 'gas' ? ui.gas : ui.brake;
    const color = zone.id === 'gas' ? '#3fb950' : '#f85149';
    return (
      <View style={[rectStyle(r), styles.pedal]}>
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
    <View style={[rectStyle(r), styles.button, zone.kind === 'hold' && styles.holdButton, active && styles.buttonActive]}>
      <Text style={[styles.buttonText, zone.kind === 'hold' && { fontSize: 36 }]}>{zone.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0b0d10' },
  status: { fontSize: 14, fontWeight: '600', textAlignVertical: 'center', lineHeight: 34 },
  touchArea: { borderRadius: 24, backgroundColor: '#12161c' },
  wheel: { borderColor: '#6b7280', alignItems: 'center', justifyContent: 'center' },
  wheelMark: { position: 'absolute', width: 10, height: 18, backgroundColor: '#f0883e', borderRadius: 3 },
  spokeH: { position: 'absolute', width: '80%', height: 6, backgroundColor: '#6b7280' },
  spokeV: { position: 'absolute', height: '40%', width: 6, backgroundColor: '#6b7280', bottom: 0 },
  pedal: { backgroundColor: '#1a1f27', borderRadius: 16, overflow: 'hidden', justifyContent: 'flex-end', alignItems: 'center' },
  pedalLabel: { color: '#fff', fontWeight: '700', letterSpacing: 2, marginBottom: 14 },
  button: { backgroundColor: '#1a1f27', borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  holdButton: { backgroundColor: '#161b22', borderRadius: 24 },
  buttonActive: { backgroundColor: '#2f81f7' },
  buttonText: { color: '#e6edf3', fontSize: 13, fontWeight: '600', textAlign: 'center' },
});

import { useKeepAwake } from 'expo-keep-awake';
import { Accelerometer } from 'expo-sensors';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState } from 'react';
import { GestureResponderEvent, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import type { Connection, Status } from './connection';
import { layoutZones, type Zone } from './layout';
import type { Settings } from './settings';
import { rollDeg, smooth, steerFrom } from './steering';
import { TouchRouter, type TouchPoint } from './touchRouter';

interface Props {
  settings: Settings;
  connection: Connection;
  status: Status;
  rumbleRef: React.MutableRefObject<(large: number, small: number) => void>;
  onExit: () => void;
}

const SEND_HZ = 60;

export function WheelScreen({ settings, connection, status, rumbleRef, onExit }: Props) {
  useKeepAwake();
  const { width, height } = useWindowDimensions();
  const layout = useMemo(() => layoutZones(width, height), [width, height]);
  const router = useRef(new TouchRouter(layout.zones));
  useEffect(() => router.current.setZones(layout.zones), [layout]);

  // Live values read by the send loop (refs: no re-render per sensor sample).
  const pedals = useRef({ gas: 0, brake: 0 });
  const held = useRef(new Set<string>());
  const steer = useRef(0);
  const angle = useRef<number | null>(null);
  const calib = useRef<{ center: number; sign: 1 | -1 } | null>(null);
  const needCalib = useRef(true);
  const rawXY = useRef({ x: 1, y: 0 });
  const cfg = useRef(settings);
  cfg.current = settings;

  // Re-render state for visuals.
  const [ui, setUi] = useState({ gas: 0, brake: 0, down: new Set<string>(), steer: 0 });

  // Accelerometer -> roll angle.
  useEffect(() => {
    Accelerometer.setUpdateInterval(1000 / SEND_HZ);
    const sub = Accelerometer.addListener(({ x, y }) => {
      rawXY.current = { x, y };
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
    const id = setInterval(() => {
      if (angle.current != null && calib.current) {
        const target = steerFrom(angle.current, calib.current.center, {
          rangeDeg: cfg.current.rangeDeg,
          deadzoneDeg: 3,
          invert: cfg.current.invert,
        });
        steer.current = smooth(steer.current, target, 0.5);
      }
      connection.send({
        t: 'axes',
        steer: steer.current,
        gas: pedals.current.gas,
        brake: pedals.current.brake,
      });
      if (++tick % 3 === 0) {
        setUi((u) => ({ ...u, steer: steer.current }));
      }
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
    }
    setUi((u) => ({ ...u, gas: s.gas, brake: s.brake, down: s.down }));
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
        <Text style={[styles.status, rectStyle(layout.status), { color: statusColor }]}>{statusText}</Text>
        <WheelVisual rect={layout.wheel} steer={ui.steer} range={settings.rangeDeg} />
        {layout.zones.map((z) => (
          <ZoneView key={z.id} zone={z} ui={ui} />
        ))}
      </View>
    </View>
  );
}

function rectStyle(r: { x: number; y: number; w: number; h: number }) {
  return { position: 'absolute' as const, left: r.x, top: r.y, width: r.w, height: r.h };
}

function WheelVisual({ rect, steer, range }: { rect: Zone['rect']; steer: number; range: number }) {
  return (
    <View
      style={[
        rectStyle(rect),
        styles.wheel,
        { borderRadius: rect.w / 2, transform: [{ rotate: `${steer * range}deg` }] },
      ]}>
      <View style={styles.wheelMark} />
      <View style={styles.spokeH} />
      <View style={styles.spokeV} />
    </View>
  );
}

function ZoneView({ zone, ui }: { zone: Zone; ui: { gas: number; brake: number; down: Set<string> } }) {
  const r = zone.rect;
  if (zone.kind === 'pedal') {
    const v = zone.id === 'gas' ? ui.gas : ui.brake;
    const color = zone.id === 'gas' ? '#3fb950' : '#f85149';
    return (
      <View style={[rectStyle(r), styles.pedal]}>
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: `${v * 100}%`, backgroundColor: color, opacity: 0.85 }} />
        <Text style={styles.pedalLabel}>{zone.label}</Text>
      </View>
    );
  }
  const active = zone.kind === 'btn' && ui.down.has(zone.id);
  return (
    <View style={[rectStyle(r), styles.button, active && styles.buttonActive]}>
      <Text style={styles.buttonText}>{zone.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0b0d10' },
  status: { fontSize: 14, fontWeight: '600', textAlignVertical: 'center', lineHeight: 34 },
  wheel: { borderWidth: 8, borderColor: '#4b5563', alignItems: 'center', justifyContent: 'center' },
  wheelMark: { position: 'absolute', top: -8, width: 10, height: 18, backgroundColor: '#f0883e', borderRadius: 3 },
  spokeH: { position: 'absolute', width: '80%', height: 6, backgroundColor: '#4b5563' },
  spokeV: { position: 'absolute', height: '40%', width: 6, backgroundColor: '#4b5563', bottom: 0 },
  pedal: { backgroundColor: '#1a1f27', borderRadius: 16, overflow: 'hidden', justifyContent: 'flex-end', alignItems: 'center' },
  pedalLabel: { color: '#fff', fontWeight: '700', letterSpacing: 2, marginBottom: 14 },
  button: { backgroundColor: '#1a1f27', borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  buttonActive: { backgroundColor: '#2f81f7' },
  buttonText: { color: '#e6edf3', fontSize: 14, fontWeight: '600' },
});

import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import type { Status } from './connection';
import { MODES, MODE_LABEL } from './layout';
import type { Settings } from './settings';

interface Props {
  initial: Settings;
  status: Status;
  detail?: string;
  onConnect: (s: Settings) => void;
}

export function ConnectScreen({ initial, status, detail, onConnect }: Props) {
  const [s, setS] = useState(initial);
  const busy = status === 'connecting';

  return (
    <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
      <Text style={styles.title}>ETS2 Wheel</Text>
      <Text style={styles.hint}>
        Run server.py on your PC, then enter the address it prints. Phone and PC must be on the same
        Wi-Fi.
      </Text>

      <View style={styles.row}>
        <TextInput
          style={[styles.input, { flex: 2 }]}
          placeholder="PC address (192.168.1.20)"
          placeholderTextColor="#666"
          value={s.address}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="numbers-and-punctuation"
          onChangeText={(address) => setS({ ...s, address })}
        />
        <TextInput
          style={[styles.input, { flex: 1 }]}
          placeholder="PIN (optional)"
          placeholderTextColor="#666"
          value={s.pin}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
          onChangeText={(pin) => setS({ ...s, pin })}
        />
      </View>

      <View style={styles.row}>
        <Text style={styles.label}>
          Wheel rotation: {s.rangeDeg * 2}° (±{s.rangeDeg}°)
        </Text>
        <Pressable
          style={styles.step}
          onPress={() => setS({ ...s, rangeDeg: Math.max(45, s.rangeDeg - 15) })}>
          <Text style={styles.stepText}>−</Text>
        </Pressable>
        <Pressable
          style={styles.step}
          onPress={() => setS({ ...s, rangeDeg: Math.min(180, s.rangeDeg + 15) })}>
          <Text style={styles.stepText}>+</Text>
        </Pressable>
        <Text style={[styles.label, { marginLeft: 24 }]}>Invert</Text>
        <Switch value={s.invert} onValueChange={(invert) => setS({ ...s, invert })} />
      </View>

      <View style={styles.row}>
        <Text style={styles.label}>Steering:</Text>
        {MODES.map((m) => (
          <Pressable
            key={m}
            style={[styles.mode, s.steerMode === m && styles.modeOn]}
            onPress={() => setS({ ...s, steerMode: m })}>
            <Text style={styles.stepText}>{MODE_LABEL[m]}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.hint}>
        Tilt = turn the phone like a wheel. Wheel = drag the on-screen wheel. Arrows = hold left/right.
      </Text>

      <Pressable
        style={[styles.connect, (!s.address.trim() || busy) && { opacity: 0.5 }]}
        disabled={!s.address.trim() || busy}
        onPress={() => onConnect(s)}>
        <Text style={styles.connectText}>{busy ? 'Connecting…' : 'Connect'}</Text>
      </Pressable>
      {status === 'error' && <Text style={styles.error}>{detail ?? 'Connection failed'}</Text>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { flexGrow: 1, justifyContent: 'center', padding: 32, gap: 16, backgroundColor: '#0b0d10' },
  title: { color: '#fff', fontSize: 28, fontWeight: '700' },
  hint: { color: '#9aa4b2', fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  input: {
    backgroundColor: '#1a1f27',
    color: '#fff',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
  },
  label: { color: '#cfd6e0', fontSize: 15 },
  step: { backgroundColor: '#1a1f27', borderRadius: 8, width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  stepText: { color: '#fff', fontSize: 18 },
  mode: { backgroundColor: '#1a1f27', borderRadius: 8, paddingHorizontal: 16, height: 40, alignItems: 'center', justifyContent: 'center' },
  modeOn: { backgroundColor: '#2f81f7' },
  connect: { backgroundColor: '#2f81f7', borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  connectText: { color: '#fff', fontSize: 17, fontWeight: '600' },
  error: { color: '#ff6b6b' },
});

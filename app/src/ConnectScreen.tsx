import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Status } from './connection';
import { MODES, MODE_LABEL } from './layout';
import { SettingsPanel } from './SettingsPanel';
import type { Settings } from './settingsModel';
import { useTheme, type Theme } from './theme';

interface Props {
  settings: Settings;
  status: Status;
  detail?: string;
  onChange: (s: Settings) => void;
  onConnect: () => void;
}

export function ConnectScreen({ settings: s, status, detail, onChange, onConnect }: Props) {
  const [showSettings, setShowSettings] = useState(false);
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const busy = status === 'connecting';

  if (showSettings) return <SettingsPanel settings={s} onChange={onChange} onClose={() => setShowSettings(false)} />;

  return (
    <ScrollView
      contentContainerStyle={[
        styles.wrap,
        { paddingLeft: insets.left + 24, paddingRight: insets.right + 24, paddingBottom: insets.bottom + 24 },
      ]}
      keyboardShouldPersistTaps="handled">
      <Text style={styles.title}>ETS2 Wheel</Text>
      <Text style={styles.hint}>
        Run server.py on your PC, then enter the address it prints. Phone and PC must be on the same
        Wi-Fi.
      </Text>

      <View style={styles.row}>
        <TextInput
          style={[styles.input, { flex: 2 }]}
          accessibilityLabel="PC address"
          placeholder="PC address (192.168.1.20)"
          placeholderTextColor={theme.textDim}
          value={s.address}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="numbers-and-punctuation"
          onChangeText={(address) => onChange({ ...s, address })}
        />
        <TextInput
          style={[styles.input, { flex: 1 }]}
          accessibilityLabel="PIN"
          placeholder="PIN (optional)"
          placeholderTextColor={theme.textDim}
          value={s.pin}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
          onChangeText={(pin) => onChange({ ...s, pin })}
        />
      </View>

      <View style={styles.row}>
        <Text style={styles.label}>Steering:</Text>
        {MODES.map((m) => (
          <Pressable
            key={m}
            accessibilityRole="button"
            accessibilityState={{ selected: s.steerMode === m }}
            style={({ pressed }) => [styles.mode, s.steerMode === m && styles.modeOn, pressed && styles.pressed]}
            onPress={() => onChange({ ...s, steerMode: m })}>
            <Text style={[styles.stepText, s.steerMode === m && { color: '#fff' }]}>{MODE_LABEL[m]}</Text>
          </Pressable>
        ))}
        <Pressable
          accessibilityRole="button"
          style={({ pressed }) => [styles.mode, { marginLeft: 'auto' }, pressed && styles.pressed]}
          onPress={() => setShowSettings(true)}>
          <Text style={styles.stepText}>Settings</Text>
        </Pressable>
      </View>
      <Text style={styles.hint}>
        Tilt = turn the phone like a wheel. Wheel = drag the on-screen wheel. Arrows = hold left/right.
      </Text>

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !s.address.trim() || busy }}
        style={({ pressed }) => [styles.connect, (!s.address.trim() || busy) && { opacity: 0.5 }, pressed && styles.pressed]}
        disabled={!s.address.trim() || busy}
        onPress={onConnect}>
        <Text style={styles.connectText}>{busy ? 'Connecting…' : 'Connect'}</Text>
      </Pressable>
      {status === 'error' && <Text style={styles.error}>{detail ?? 'Connection failed'}</Text>}
    </ScrollView>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    wrap: { flexGrow: 1, justifyContent: 'center', paddingVertical: 24, paddingHorizontal: 48, gap: 16, backgroundColor: t.bg },
    title: { color: t.text, fontSize: 28, fontWeight: '700' },
    hint: { color: t.textDim, fontSize: 14 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    input: { backgroundColor: t.surface, color: t.text, borderRadius: 10, paddingHorizontal: 14, minHeight: 44, fontSize: 16, borderWidth: 1, borderColor: t.border },
    label: { color: t.text, fontSize: 15 },
    stepText: { color: t.text, fontSize: 18 },
    mode: { backgroundColor: t.surface, borderRadius: 8, paddingHorizontal: 16, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: t.border },
    modeOn: { backgroundColor: t.accent, borderColor: t.accent },
    connect: { backgroundColor: t.accent, borderRadius: 12, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
    connectText: { color: '#fff', fontSize: 17, fontWeight: '600' },
    error: { color: t.bad },
    pressed: { opacity: 0.7, transform: [{ scale: 0.97 }] },
  });

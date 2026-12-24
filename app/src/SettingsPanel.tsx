import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MODES, MODE_LABEL } from './layout';
import { LIMITS, resetTuning, stepSetting, type NumericKey, type Settings } from './settingsModel';
import { useTheme, type Theme } from './theme';

interface Props {
  settings: Settings;
  onChange: (s: Settings) => void;
  onClose: () => void;
  /** Current wheel angle and steering output (-1..1), shown while driving. */
  live?: { angle: number; output: number };
}

interface Row {
  key: NumericKey;
  label: string;
  hint: string;
  format: (v: number) => string;
  /** Steering modes the setting applies to; omitted = always. */
  modes?: Settings['steerMode'][];
}

const pct = (v: number) => `${v}%`;
const total = (v: number) => `${v * 2}° (±${v}°)`;

const ROWS: Row[] = [
  { key: 'rangeDeg', label: 'Phone rotation', hint: 'Higher = slower steering', format: total, modes: ['tilt'] },
  { key: 'wheelRangeDeg', label: 'Wheel rotation', hint: 'Higher = slower steering', format: total, modes: ['touch'] },
  { key: 'steerSoftness', label: 'Center softness', hint: 'Higher = calmer around straight ahead', format: pct },
  { key: 'deadzoneDeg', label: 'Dead zone', hint: 'Small turns that are ignored', format: (v) => `${v}°`, modes: ['tilt'] },
  {
    key: 'spring',
    label: 'Return to center',
    hint: '0% = stays where you leave it',
    format: pct,
    modes: ['touch', 'buttons'],
  },
  { key: 'brakeStrength', label: 'Brake strength', hint: 'Braking with the pedal fully pressed', format: pct },
  { key: 'brakeSoftness', label: 'Brake softness', hint: 'Higher = gentler light presses', format: pct },
];

export function SettingsPanel({ settings: s, onChange, onClose, live }: Props) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => makeStyles(theme), [theme]);

  return (
    <View style={[StyleSheet.absoluteFill, styles.root]}>
      <View style={[styles.header, { paddingTop: insets.top + 12, paddingLeft: insets.left + 24, paddingRight: insets.right + 24 }]}>
        <Text style={styles.title}>Settings</Text>
        <Button label="Reset" styles={styles} onPress={() => onChange(resetTuning(s))} />
        <Button label="Done" primary styles={styles} onPress={onClose} />
      </View>
      <ScrollView
        contentContainerStyle={{
          paddingLeft: insets.left + 24,
          paddingRight: insets.right + 24,
          paddingBottom: insets.bottom + 24,
        }}>
        {live && <LivePreview live={live} styles={styles} />}

        <View style={styles.row}>
          <Text style={[styles.label, styles.grow]}>Steering</Text>
          {MODES.map((m) => (
            <Button
              key={m}
              label={MODE_LABEL[m]}
              primary={s.steerMode === m}
              styles={styles}
              onPress={() => onChange({ ...s, steerMode: m })}
            />
          ))}
        </View>

        {ROWS.filter((r) => !r.modes || r.modes.includes(s.steerMode)).map((r) => {
          const { min, max } = LIMITS[r.key];
          const value = s[r.key];
          return (
            <View key={r.key} style={styles.row}>
              <View style={styles.grow}>
                <Text style={styles.label}>{r.label}</Text>
                <Text style={styles.hint}>{r.hint}</Text>
              </View>
              <Button
                label="−"
                a11y={`Decrease ${r.label}`}
                disabled={value <= min}
                styles={styles}
                onPress={() => onChange(stepSetting(s, r.key, -1))}
              />
              <Text style={styles.value}>{r.format(value)}</Text>
              <Button
                label="+"
                a11y={`Increase ${r.label}`}
                disabled={value >= max}
                styles={styles}
                onPress={() => onChange(stepSetting(s, r.key, 1))}
              />
            </View>
          );
        })}

        {s.steerMode === 'tilt' && (
          <Toggle
            label="Invert steering"
            hint="If the truck turns the wrong way"
            value={s.invert}
            styles={styles}
            onChange={(invert) => onChange({ ...s, invert })}
          />
        )}
        <Toggle
          label="Vibration"
          hint="Button taps and game rumble"
          value={s.haptics}
          styles={styles}
          onChange={(haptics) => onChange({ ...s, haptics })}
        />
      </ScrollView>
    </View>
  );
}

function LivePreview({ live, styles }: { live: { angle: number; output: number }; styles: Styles }) {
  const half = Math.min(1, Math.abs(live.output)) * 50;
  return (
    <View style={styles.row}>
      <Text style={styles.label}>
        {Math.round(live.angle)}° → steering {Math.round(live.output * 100)}%
      </Text>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${half}%`, left: `${live.output < 0 ? 50 - half : 50}%` }]} />
        <View style={styles.centerMark} />
      </View>
    </View>
  );
}

function Toggle({
  label,
  hint,
  value,
  styles,
  onChange,
}: {
  label: string;
  hint: string;
  value: boolean;
  styles: Styles;
  onChange: (v: boolean) => void;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.grow}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.hint}>{hint}</Text>
      </View>
      <Switch accessibilityLabel={label} value={value} onValueChange={onChange} />
    </View>
  );
}

function Button({
  label,
  a11y,
  primary,
  disabled,
  styles,
  onPress,
}: {
  label: string;
  a11y?: string;
  primary?: boolean;
  disabled?: boolean;
  styles: Styles;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y ?? label}
      accessibilityState={{ disabled: !!disabled, selected: !!primary }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        primary && styles.buttonOn,
        disabled && { opacity: 0.35 },
        pressed && { opacity: 0.7 },
      ]}>
      <Text style={[styles.buttonText, primary && { color: '#fff' }]}>{label}</Text>
    </Pressable>
  );
}

type Styles = ReturnType<typeof makeStyles>;

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    root: { backgroundColor: t.bg },
    header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 8 },
    title: { color: t.text, fontSize: 22, fontWeight: '700', flex: 1 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      minHeight: 60,
      paddingVertical: 8,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: t.border,
    },
    grow: { flex: 1 },
    label: { color: t.text, fontSize: 16, fontWeight: '600' },
    hint: { color: t.textDim, fontSize: 13 },
    value: { color: t.text, fontSize: 16, width: 118, textAlign: 'center', fontVariant: ['tabular-nums'] },
    button: {
      backgroundColor: t.surface,
      borderRadius: 10,
      minWidth: 48,
      minHeight: 44,
      paddingHorizontal: 14,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: t.border,
    },
    buttonOn: { backgroundColor: t.accent, borderColor: t.accent },
    buttonText: { color: t.text, fontSize: 16, fontWeight: '600' },
    track: { flex: 1, height: 14, borderRadius: 7, backgroundColor: t.surface, overflow: 'hidden' },
    fill: { position: 'absolute', top: 0, bottom: 0, backgroundColor: t.accent },
    centerMark: { position: 'absolute', top: 0, bottom: 0, left: '50%', width: 2, backgroundColor: t.textDim },
  });

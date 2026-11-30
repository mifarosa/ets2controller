import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as Haptics from 'expo-haptics';

import { ConnectScreen } from './src/ConnectScreen';
import { Connection, type Status } from './src/connection';
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type Settings } from './src/settings';
import { WheelScreen } from './src/WheelScreen';

export default function App() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [status, setStatus] = useState<Status>('idle');
  const [detail, setDetail] = useState<string | undefined>();
  const [inWheel, setInWheel] = useState(false);
  const rumbleRef = useRef<(large: number, small: number) => void>(() => {});

  const connection = useMemo(
    () =>
      new Connection({
        onStatus: (s, d) => {
          setStatus(s);
          setDetail(d);
          if (s === 'connected') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        },
        onRumble: (large, small) => rumbleRef.current(large, small),
      }),
    [],
  );

  useEffect(() => {
    loadSettings().then(setSettings);
    return () => connection.disconnect();
  }, [connection]);

  // Enter the wheel screen once the PC confirms the connection.
  useEffect(() => {
    if (status === 'connected') setInWheel(true);
  }, [status]);

  const onConnect = (s: Settings) => {
    setSettings(s);
    saveSettings(s);
    connection.connect(s.address, s.pin);
  };

  const exit = () => {
    connection.disconnect();
    setInWheel(false);
  };

  return (
    <SafeAreaProvider>
      <StatusBar hidden />
      {inWheel ? (
        <WheelScreen
          settings={settings}
          connection={connection}
          status={status}
          rumbleRef={rumbleRef}
          onModeChange={(steerMode) => {
            const next = { ...settings, steerMode };
            setSettings(next);
            saveSettings(next);
          }}
          onExit={exit}
        />
      ) : (
        <ConnectScreen initial={settings} status={status} detail={detail} onConnect={onConnect} />
      )}
    </SafeAreaProvider>
  );
}

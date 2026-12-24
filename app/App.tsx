import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as Haptics from 'expo-haptics';

import { ConnectScreen } from './src/ConnectScreen';
import { Connection, type Status } from './src/connection';
import { loadSettings, saveSettings } from './src/settings';
import type { Settings } from './src/settingsModel';
import { WheelScreen } from './src/WheelScreen';

export default function App() {
  const [settings, setSettings] = useState<Settings | null>(null); // null until loaded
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

  const onChange = (s: Settings) => {
    setSettings(s);
    saveSettings(s);
  };

  const exit = () => {
    connection.disconnect();
    setInWheel(false);
  };

  if (!settings) return null; // storage answers within a few milliseconds

  return (
    <SafeAreaProvider>
      <StatusBar hidden />
      {inWheel ? (
        <WheelScreen
          settings={settings}
          connection={connection}
          status={status}
          rumbleRef={rumbleRef}
          onChange={onChange}
          onExit={exit}
        />
      ) : (
        <ConnectScreen
          settings={settings}
          status={status}
          detail={detail}
          onChange={onChange}
          onConnect={() => connection.connect(settings.address, settings.pin)}
        />
      )}
    </SafeAreaProvider>
  );
}

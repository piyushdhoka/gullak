// Settings › Push notifications on the Android app. Here a "push" is the note the phone itself shows after it
// records a payment from a bank SMS (lib/sms-task.ts), so the row is about Android's notification permission
// for Gullak, not Web Push (settings-push.tsx, which is for the iPhone web app).

import * as Notifications from 'expo-notifications';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking } from 'react-native';

import { isDemo } from '@/lib/api';
import { askNotificationPermission } from '@/lib/sms-task';
import { Glyph } from '@/ui/glyphs';
import { IconTile, Row } from '@/ui/list';
import { useColors } from '@/ui/theme';

type State = 'loading' | 'on' | 'ask' | 'blocked';

async function readState(): Promise<State> {
  const p = await Notifications.getPermissionsAsync();
  if (p.granted) return 'on';
  return p.canAskAgain ? 'ask' : 'blocked';
}

const ROW: Record<Exclude<State, 'loading'>, { value: string; subtitle: string }> = {
  on: { value: 'On', subtitle: 'A note a few seconds after every payment. Tap to change in Android settings.' },
  ask: { value: 'Turn on', subtitle: 'Off. Payments still get recorded.' },
  blocked: { value: 'Blocked', subtitle: 'Tap, then turn on Notifications for Gullak.' },
};

export function PushToggle() {
  const c = useColors();
  const [state, setState] = useState<State>('loading');

  const refresh = useCallback(() => {
    readState()
      .then(setState)
      .catch(() => setState('ask'));
  }, []);

  useEffect(() => {
    refresh();
    // Coming back from Android settings: show what was changed there.
    const sub = AppState.addEventListener('change', (s) => s === 'active' && refresh());
    return () => sub.remove();
  }, [refresh]);

  const icon = (
    <IconTile color={c.gold}>
      <Glyph name="bell" size={18} color="#1C0F0C" />
    </IconTile>
  );

  if (isDemo) return <Row left={icon} title="Push notifications" subtitle="Sign in to get notifications." value="Demo" />;
  if (state === 'loading') return <Row left={icon} title="Push notifications" subtitle=" " />;

  const onPress = async () => {
    if (state === 'ask') {
      await askNotificationPermission().catch(() => {});
      refresh();
    } else {
      await Linking.openSettings();
    }
  };

  return <Row left={icon} title="Push notifications" subtitle={ROW[state].subtitle} value={ROW[state].value} onPress={onPress} />;
}

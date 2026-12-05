// Native (iOS/Android) build: real system tab bar. The web build uses app-tabs.web.tsx.

import { router } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { useData } from '@/lib/data';
import { hasSmsPermission, smsMark, smsSupported, syncSms } from '@/lib/sms';
import { scheduleSafetyNet } from '@/lib/sms-task';
import { bodyFont, useColors } from '@/ui/theme';

/**
 * Android: catch up on bank SMS whenever the app opens or comes back, once SMS capture is on in Setup. The SMS
 * receiver and the 15-minute safety net (lib/sms-task.ts) do the same while the app is closed.
 */
function useSmsAutoSync() {
  const { session, refresh } = useData();
  const userId = session?.userId;
  useEffect(() => {
    if (!smsSupported || !userId) return;
    const run = async () => {
      if (!(await smsMark(userId)) || !(await hasSmsPermission())) return;
      scheduleSafetyNet().catch(() => {});
      const r = await syncSms(userId);
      if (r.saved || r.unread) refresh();
    };
    run().catch(() => {});
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') run().catch(() => {});
    });
    return () => sub.remove();
  }, [userId, refresh]);
}

/** Tapping a payment notification opens that payment (or the list of SMS Gullak couldn't read). */
function useNotificationTaps() {
  const last = Notifications.useLastNotificationResponse();
  useEffect(() => {
    const url = last?.notification.request.content.data?.url;
    if (typeof url === 'string' && url.startsWith('/')) router.push(url as never);
  }, [last]);
}

export default function AppTabs() {
  const c = useColors();
  useSmsAutoSync();
  useNotificationTaps();
  return (
    <NativeTabs
      tintColor={c.tint}
      backgroundColor={c.groupedBackground}
      iconColor={{ default: c.secondaryLabel, selected: c.tint }}
      labelStyle={{ fontFamily: bodyFont('600'), fontSize: 11, color: c.secondaryLabel }}
      indicatorColor={`${c.tint}26`}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Summary</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="chart.pie.fill" md="pie_chart" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="activity">
        <NativeTabs.Trigger.Label>Activity</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="list.bullet" md="list" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="setup">
        <NativeTabs.Trigger.Label>Setup</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="bolt.fill" md="bolt" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="settings">
        <NativeTabs.Trigger.Label>Settings</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="gearshape.fill" md="settings" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}

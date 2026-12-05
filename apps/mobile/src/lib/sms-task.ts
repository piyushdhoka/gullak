// Android: SMS capture while Gullak is closed. Loaded from the app entry (index.ts), because both of these
// must be registered before any screen runs:
//  - "GullakSmsSync": started by the native SMS receiver (modules/sms-inbox) seconds after a bank SMS arrives.
//  - SAFETY_NET: every ~15 minutes when online (expo-background-task), in case the phone blocked the
//    receiver or there was no network then.
// Both run the same sync as opening the app (lib/sms.ts) and show a notification per new payment.

import { formatPush } from '@gullak/core';
import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { AppRegistry, DeviceEventEmitter, Platform } from 'react-native';

import { SmsInbox } from '../../modules/sms-inbox';
import { supabase } from './api';
import { hasSmsPermission, smsMark, smsUser, syncSms, type SyncResult } from './sms';

const SAFETY_NET = 'gullak-sms-safety-net';
export const PAYMENTS_CHANNEL = 'payments';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Fired after a background sync saved something, so an open app reloads (lib/data.tsx listens). */
export const SMS_SYNCED = 'gullak-sms-synced';

/** The signed-in account that turned SMS capture on, or null (signed out, capture off, no permission). */
async function activeUser(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  if (!userId || userId !== (await smsUser())) return null;
  if ((await smsMark(userId)) === null || !(await hasSmsPermission())) return null;
  return userId;
}

export async function setupPaymentNotifications(): Promise<void> {
  await Notifications.setNotificationChannelAsync(PAYMENTS_CHANNEL, {
    name: 'Payments',
    description: 'A note for every payment Gullak records from a bank SMS',
    importance: AndroidImportance.HIGH,
    vibrationPattern: [0, 40, 40, 80],
  });
}

/** Android 13+ asks once; the channel has to exist before the question can be shown. */
export async function askNotificationPermission(): Promise<void> {
  await setupPaymentNotifications();
  await Notifications.requestPermissionsAsync();
}

async function notify(result: SyncResult) {
  await setupPaymentNotifications();
  for (const p of result.payments.slice(0, 5)) {
    const push = formatPush(p.transaction, p.transactionId);
    await Notifications.scheduleNotificationAsync({
      content: { title: push.title, body: push.body, data: { url: push.url } },
      trigger: { channelId: PAYMENTS_CHANNEL },
    });
  }
  if (result.unread) {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'A bank SMS Gullak couldn’t read 🧐',
        body: 'It stays on this phone. Tap to add it yourself.',
        data: { url: '/inbox' },
      },
      trigger: { channelId: PAYMENTS_CHANNEL },
    });
  }
}

/** Runs a sync for the active account, with notifications. Never throws. */
export async function backgroundSync(opts: { justArrived?: boolean } = {}): Promise<boolean> {
  try {
    const userId = await activeUser();
    if (!userId) return true;
    // The SMS app may write the new message to the inbox a moment after the broadcast: look twice.
    if (opts.justArrived) await wait(2500);
    let result = await syncSms(userId);
    if (opts.justArrived && !result.sent && !result.unread) {
      await wait(5000);
      result = await syncSms(userId);
    }
    await notify(result);
    if (result.saved || result.unread) DeviceEventEmitter.emit(SMS_SYNCED);
    return true;
  } catch {
    return false;
  }
}

if (Platform.OS === 'android' && SmsInbox) {
  // Show payment notifications even while Gullak is open (the receiver also runs then).
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });

  AppRegistry.registerHeadlessTask('GullakSmsSync', () => async () => {
    await backgroundSync({ justArrived: true });
  });

  TaskManager.defineTask(SAFETY_NET, async () =>
    (await backgroundSync()) ? BackgroundTask.BackgroundTaskResult.Success : BackgroundTask.BackgroundTaskResult.Failed,
  );
}

/** Called once SMS capture is on: schedules the 15-minute safety net. */
export async function scheduleSafetyNet(): Promise<void> {
  if (Platform.OS !== 'android' || !SmsInbox) return;
  if (await TaskManager.isTaskRegisteredAsync(SAFETY_NET)) return;
  await BackgroundTask.registerTaskAsync(SAFETY_NET, { minimumInterval: 15 });
}

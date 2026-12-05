// Web build: no SMS reading or background tasks (the iPhone uses its Shortcut). See sms-task.ts.
export const PAYMENTS_CHANNEL = 'payments';
export async function setupPaymentNotifications(): Promise<void> {}
export async function askNotificationPermission(): Promise<void> {}
export async function backgroundSync(): Promise<boolean> {
  return true;
}
export async function scheduleSafetyNet(): Promise<void> {}
export const SMS_SYNCED = 'gullak-sms-synced';

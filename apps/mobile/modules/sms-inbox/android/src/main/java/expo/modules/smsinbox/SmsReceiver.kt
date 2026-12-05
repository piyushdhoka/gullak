package expo.modules.smsinbox

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony
import android.util.Log
import com.facebook.react.HeadlessJsTaskService

// Android calls this for every incoming SMS, also while Gullak is closed. It reads only the sender: when it
// looks like a bank, it starts the background sync, which reads that SMS from the inbox on the phone.
// Receiving an SMS lets an app start a background service for a few seconds, which is all this needs.
// If the phone refuses (strict battery savers), the periodic task or the next app open catches up.
class SmsReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
    val senders = Telephony.Sms.Intents.getMessagesFromIntent(intent)?.mapNotNull { it?.originatingAddress }.orEmpty()
    if (senders.none { BankSender.matches(it) }) return
    try {
      context.startService(Intent(context, SmsSyncService::class.java))
      HeadlessJsTaskService.acquireWakeLockNow(context)
    } catch (e: Exception) {
      Log.w("Gullak", "SMS sync could not start now; it will run later", e)
    }
  }
}

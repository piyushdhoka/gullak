package expo.modules.smsinbox

import android.content.Intent
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig

// Runs the "GullakSmsSync" JavaScript task (registered in src/lib/sms-task.ts) for up to a minute.
class SmsSyncService : HeadlessJsTaskService() {
  override fun getTaskConfig(intent: Intent?): HeadlessJsTaskConfig =
    HeadlessJsTaskConfig("GullakSmsSync", Arguments.createMap(), 60_000L, true)
}

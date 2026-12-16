package io.github.xiqing21.wordatlas

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        when (intent?.action) {
            Intent.ACTION_BOOT_COMPLETED -> {
                ReminderScheduler.rescheduleIfEnabled(context)
            }
            ReminderScheduler.ACTION_DAILY_REMINDER -> {
                ReminderScheduler.showNotification(context)
                ReminderScheduler.rescheduleIfEnabled(context)
            }
        }
    }
}

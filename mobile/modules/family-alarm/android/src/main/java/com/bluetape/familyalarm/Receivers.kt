package com.bluetape.familyalarm

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** The alarm time has come. Exact alarms are allowed to start a foreground service from here. */
class AlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val id = intent.getStringExtra(AlarmScheduler.EXTRA_ALARM_ID) ?: return
    context.startForegroundService(RingService.intent(context, RingService.ACTION_RING, id))
  }
}

/** After a restart, an app update, or alarms being allowed again. */
class RestoreAlarmsReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    AlarmScheduler.restore(context)
    Reports.sendSoon(context)
  }
}

package com.bluetape.familyalarm

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri

object AlarmScheduler {
  const val EXTRA_ALARM_ID = "alarmId"
  private const val MIN_DELAY_MS = 2_000L

  /** Scheduling the same id again replaces the earlier alarm. */
  fun schedule(context: Context, alarm: FamilyAlarm) {
    AlarmStore.save(context, alarm)
    val manager = context.getSystemService(AlarmManager::class.java)
    // An alarm that arrives late still rings, straight away.
    val ringAt = maxOf(alarm.ringAt, System.currentTimeMillis() + MIN_DELAY_MS)
    try {
      manager.setAlarmClock(
        AlarmManager.AlarmClockInfo(ringAt, openAppIntent(context)),
        ringIntent(context, alarm.id),
      )
      AlarmStore.log(context, "scheduled", alarm)
    } catch (e: SecurityException) {
      // Android 12 only: the person can revoke exact alarms.
      AlarmStore.log(context, "schedule_failed", alarm, e.message)
    }
  }

  fun rescheduleAll(context: Context) {
    AlarmStore.all(context).forEach { schedule(context, it) }
  }

  /** Rings the alarm again later if it asks for that. Returns whether it will. */
  fun rering(context: Context, alarm: FamilyAlarm): Boolean {
    val seconds = alarm.reringSeconds ?: return false
    schedule(context, alarm.copy(ringAt = System.currentTimeMillis() + seconds * 1000L))
    return true
  }

  private fun ringIntent(context: Context, id: String): PendingIntent {
    // The id is in the data URI because extras do not make two PendingIntents different.
    val intent = Intent(context, AlarmReceiver::class.java)
      .setData(Uri.fromParts("familyalarm", id, null))
      .putExtra(EXTRA_ALARM_ID, id)
    return PendingIntent.getBroadcast(
      context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  private fun openAppIntent(context: Context): PendingIntent? {
    val intent = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return null
    return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_IMMUTABLE)
  }
}

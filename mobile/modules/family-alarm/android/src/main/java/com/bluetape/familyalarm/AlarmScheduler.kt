package com.bluetape.familyalarm

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build

/** Puts the family's alarms on this phone and takes them off. */
object AlarmScheduler {
  const val EXTRA_ALARM_ID = "alarmId"
  private const val MIN_DELAY_MS = 2_000L
  /** A phone that was off for longer than this doesn't ring for what it missed. */
  private const val LATE_MS = 10 * 60_000L

  fun canSchedule(context: Context): Boolean = Build.VERSION.SDK_INT < Build.VERSION_CODES.S ||
    context.getSystemService(AlarmManager::class.java).canScheduleExactAlarms()

  /** Takes in one alarm from the server, by push or because the app asked. */
  @Synchronized
  fun apply(context: Context, alarm: FamilyAlarm) {
    if (!AlarmStore.hasSeen(context, alarm)) {
      RingService.dismiss(context, alarm.id)
      if (!alarm.set) {
        cancel(context, alarm.id)
      } else if (!schedule(context, alarm)) {
        Reports.add(context, alarm, AlarmEvent.FAILED)
        return
      }
      AlarmStore.see(context, alarm)
    }
    Reports.add(context, alarm, if (alarm.set) AlarmEvent.SET else AlarmEvent.CLEARED)
  }

  /** Takes in the whole list, and drops what is not on it. */
  @Synchronized
  fun sync(context: Context, alarms: List<FamilyAlarm>) {
    val listed = alarms.map { it.id }.toSet()
    AlarmStore.all(context).filter { it.id !in listed }.forEach {
      RingService.dismiss(context, it.id)
      cancel(context, it.id)
      // It may be a newer one than the list. If so, the next list has it.
      AlarmStore.unsee(context, it.id)
    }
    alarms.forEach { apply(context, it) }
  }

  /** Signed out. */
  @Synchronized
  fun clear(context: Context) {
    sync(context, emptyList())
    AlarmStore.forget(context)
  }

  /** Android drops alarms on a restart, and an app update can too. */
  @Synchronized
  fun restore(context: Context) {
    val oldest = System.currentTimeMillis() - LATE_MS
    AlarmStore.all(context).forEach {
      // One that is ringing now has its time behind it, and is still stored.
      if (it.id == RingService.ringingId) return@forEach
      if (it.ringAt < oldest) AlarmStore.remove(context, it.id) else schedule(context, it)
    }
  }

  /** Setting the same id again replaces the earlier alarm. Returns false when alarms are off. */
  fun schedule(context: Context, alarm: FamilyAlarm): Boolean {
    if (!canSchedule(context)) return false
    AlarmStore.save(context, alarm)
    // An alarm that arrives late still rings, straight away.
    val ringAt = maxOf(alarm.ringAt, System.currentTimeMillis() + MIN_DELAY_MS)
    return try {
      context.getSystemService(AlarmManager::class.java).setAlarmClock(
        AlarmManager.AlarmClockInfo(ringAt, openAppIntent(context)),
        ringIntent(context, alarm.id),
      )
      true
    } catch (_: SecurityException) {
      // Turned off just now.
      AlarmStore.remove(context, alarm.id)
      false
    }
  }

  private fun cancel(context: Context, id: String) {
    context.getSystemService(AlarmManager::class.java).cancel(ringIntent(context, id))
    AlarmStore.remove(context, id)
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

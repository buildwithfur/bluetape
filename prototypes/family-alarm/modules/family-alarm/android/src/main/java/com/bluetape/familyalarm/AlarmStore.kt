package com.bluetape.familyalarm

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/** Keeps upcoming alarms (Android drops them on reboot) and a log of what happened to each one. */
object AlarmStore {
  private const val MAX_EVENTS = 200
  private const val ALARMS = "alarms"
  private const val EVENTS = "events"

  private fun prefs(context: Context) =
    context.getSharedPreferences("family_alarm", Context.MODE_PRIVATE)

  @Synchronized
  fun save(context: Context, alarm: FamilyAlarm) {
    val alarms = readAlarms(context).put(alarm.id, alarm.toJson())
    prefs(context).edit().putString(ALARMS, alarms.toString()).commit()
  }

  @Synchronized
  fun remove(context: Context, id: String) {
    val alarms = readAlarms(context)
    alarms.remove(id)
    prefs(context).edit().putString(ALARMS, alarms.toString()).commit()
  }

  @Synchronized
  fun get(context: Context, id: String): FamilyAlarm? =
    readAlarms(context).optJSONObject(id)?.let(FamilyAlarm::fromJson)

  @Synchronized
  fun all(context: Context): List<FamilyAlarm> {
    val alarms = readAlarms(context)
    return alarms.keys().asSequence()
      .mapNotNull { alarms.optJSONObject(it)?.let(FamilyAlarm::fromJson) }
      .toList()
  }

  @Synchronized
  fun log(context: Context, event: String, alarm: FamilyAlarm?, detail: String? = null) {
    val previous = readEvents(context)
    val events = JSONArray().put(
      JSONObject()
        .put("at", System.currentTimeMillis())
        .put("event", event)
        .putOpt("alarmId", alarm?.id)
        .putOpt("title", alarm?.title)
        .putOpt("detail", detail)
    )
    for (i in 0 until minOf(previous.length(), MAX_EVENTS - 1)) events.put(previous.get(i))
    prefs(context).edit().putString(EVENTS, events.toString()).commit()
  }

  /** Newest first, as a JSON array. */
  @Synchronized
  fun eventsJson(context: Context): String = readEvents(context).toString()

  @Synchronized
  fun clearEvents(context: Context) {
    prefs(context).edit().remove(EVENTS).commit()
  }

  private fun readAlarms(context: Context) =
    JSONObject(prefs(context).getString(ALARMS, null) ?: "{}")

  private fun readEvents(context: Context) =
    JSONArray(prefs(context).getString(EVENTS, null) ?: "[]")
}

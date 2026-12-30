package com.bluetape.familyalarm

import org.json.JSONException
import org.json.JSONObject

/**
 * One alarm as the server sends it: `PhoneAlarm` in packages/core/src/contracts/alarms.ts.
 * The Swift side reads the same shape.
 */
data class FamilyAlarm(
  val id: String,
  /** Goes up with every change on the server. */
  val revision: Int,
  /** False takes the alarm off this phone. */
  val set: Boolean,
  val title: String,
  /** Ready to show, such as "From Dad". */
  val from: String?,
  val ringAt: Long,
  /** Rings again after an answer that was not "done". */
  val again: Again?,
  val doneLabel: String,
  val stopLabel: String,
) {
  /** `times` counts down on the phone. */
  data class Again(val seconds: Int, val times: Int)

  /** The next ring after a stop, or null when this was the last. */
  fun next(now: Long): FamilyAlarm? = again?.takeIf { it.times > 0 }?.let {
    copy(ringAt = now + it.seconds * 1000L, again = it.copy(times = it.times - 1))
  }

  fun toJson(): JSONObject = JSONObject()
    .put("id", id)
    .put("revision", revision)
    .put("action", if (set) "set" else "clear")
    .put("title", title)
    .putOpt("from", from)
    .put("ringAt", ringAt)
    .putOpt("again", again?.let { JSONObject().put("seconds", it.seconds).put("times", it.times) })
    .put("labels", JSONObject().put("done", doneLabel).put("stop", stopLabel))

  companion object {
    /** Returns null when the payload is not a usable alarm. */
    fun parse(payload: String): FamilyAlarm? = try {
      fromJson(JSONObject(payload))
    } catch (_: JSONException) {
      null
    }

    @Throws(JSONException::class)
    fun fromJson(json: JSONObject): FamilyAlarm {
      val labels = json.getJSONObject("labels")
      return FamilyAlarm(
        id = json.getString("id"),
        revision = json.getInt("revision"),
        set = json.getString("action") == "set",
        title = json.getString("title"),
        from = if (json.isNull("from")) null else json.getString("from"),
        ringAt = json.getLong("ringAt"),
        again = json.optJSONObject("again")?.let { Again(it.getInt("seconds"), it.getInt("times")) },
        doneLabel = labels.getString("done"),
        stopLabel = labels.getString("stop"),
      )
    }
  }
}

/** What can happen to an alarm: `PhoneEventName` in the contract. */
enum class AlarmEvent(val wire: String) {
  SET("set"),
  CLEARED("cleared"),
  FAILED("failed"),
  RANG("rang"),
  STOPPED("stopped"),
  UNANSWERED("unanswered"),
  DONE("done"),
}

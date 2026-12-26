package com.bluetape.familyalarm

import org.json.JSONObject

/** One alarm set by a family member. The JSON shape is shared with the iOS side and the sender. */
data class FamilyAlarm(
  val id: String,
  val title: String,
  val from: String?,
  val ringAt: Long,
  /** Ring again this many seconds after a stop that was not "Done". Null means one ring only. */
  val reringSeconds: Int?,
) {
  fun toJson(): JSONObject = JSONObject()
    .put("id", id)
    .put("title", title)
    .putOpt("from", from)
    .put("ringAt", ringAt)
    .putOpt("reringSeconds", reringSeconds)

  companion object {
    /** Returns null when the payload is not a usable alarm. */
    fun fromJson(json: JSONObject): FamilyAlarm? {
      val id = json.optString("id")
      val title = json.optString("title")
      val ringAt = json.optLong("ringAt")
      if (id.isBlank() || title.isBlank() || ringAt <= 0) return null
      return FamilyAlarm(
        id = id,
        title = title,
        from = json.optString("from").ifBlank { null },
        ringAt = ringAt,
        reringSeconds = json.optInt("reringSeconds").takeIf { it > 0 },
      )
    }
  }
}

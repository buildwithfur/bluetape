package com.bluetape.familyalarm

import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import org.json.JSONException
import org.json.JSONObject

/** Turns a high-priority data push into an alarm. Runs without the app being open. */
class AlarmMessagingService : FirebaseMessagingService() {
  override fun onMessageReceived(message: RemoteMessage) {
    val payload = message.data["alarm"] ?: return
    val alarm = try {
      FamilyAlarm.fromJson(JSONObject(payload))
    } catch (_: JSONException) {
      null
    }
    if (alarm == null) {
      AlarmStore.log(this, "invalid_push", null, payload.take(200))
      return
    }
    val priority = if (message.priority == RemoteMessage.PRIORITY_HIGH) "high" else "normal"
    AlarmStore.log(this, "push_received", alarm, "priority $priority")
    AlarmScheduler.schedule(this, alarm)
  }
}

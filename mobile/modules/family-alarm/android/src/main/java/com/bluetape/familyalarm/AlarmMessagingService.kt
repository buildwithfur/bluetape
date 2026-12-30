package com.bluetape.familyalarm

import com.google.firebase.messaging.RemoteMessage
import expo.modules.notifications.service.ExpoFirebaseMessagingService

/** Turns a push into an alarm, also when the app is closed. Every other push is expo-notifications'. */
class AlarmMessagingService : ExpoFirebaseMessagingService() {
  override fun onMessageReceived(message: RemoteMessage) {
    val payload = message.data["alarm"] ?: return super.onMessageReceived(message)
    FamilyAlarm.parse(payload)?.let { AlarmScheduler.apply(this, it) }
  }
}

package com.bluetape.familyalarm

import android.app.AlarmManager
import android.app.NotificationManager
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject

class FamilyAlarmModule : Module() {
  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("FamilyAlarm")

    AsyncFunction("getBlockers") {
      val alarms = context.getSystemService(AlarmManager::class.java)
      val notifications = context.getSystemService(NotificationManager::class.java)
      buildList {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !alarms.canScheduleExactAlarms()) {
          add("Exact alarms are off")
        }
        if (!notifications.areNotificationsEnabled()) add("Notifications are off")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE && !notifications.canUseFullScreenIntent()) {
          add(FULL_SCREEN_OFF)
        }
      }
    }

    // Notifications are asked for from JavaScript. Android only offers a settings page for the rest.
    AsyncFunction("requestAlarmPermission") {
      val notifications = context.getSystemService(NotificationManager::class.java)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE && !notifications.canUseFullScreenIntent()) {
        context.startActivity(
          Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:${context.packageName}"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        )
      }
    }

    AsyncFunction("schedule") { json: String ->
      val alarm = requireNotNull(FamilyAlarm.fromJson(JSONObject(json))) { "Not a valid alarm" }
      AlarmScheduler.schedule(context, alarm)
    }

    AsyncFunction("getEvents") { AlarmStore.eventsJson(context) }

    AsyncFunction("clearEvents") { AlarmStore.clearEvents(context) }
  }

  companion object {
    private const val FULL_SCREEN_OFF = "Full-screen alarms are off"
  }
}

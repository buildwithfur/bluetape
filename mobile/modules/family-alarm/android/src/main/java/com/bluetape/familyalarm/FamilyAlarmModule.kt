package com.bluetape.familyalarm

import android.app.NotificationManager
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray

/** The same functions as the Swift module; see modules/family-alarm/index.ts. */
class FamilyAlarmModule : Module() {
  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val notifications
    get() = context.getSystemService(NotificationManager::class.java)

  override fun definition() = ModuleDefinition {
    Name("FamilyAlarm")

    AsyncFunction("getPermissions") {
      mapOf(
        "supported" to true,
        "alarms" to AlarmScheduler.canSchedule(context),
        "fullScreen" to canShowFullScreen(),
      )
    }

    // Android has a page in Settings for each of these, and no question in the app.
    AsyncFunction("askAlarms") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !AlarmScheduler.canSchedule(context)) {
        openSettings(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM)
      }
    }

    AsyncFunction("askFullScreen") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE && !canShowFullScreen()) {
        openSettings(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT)
      }
    }

    AsyncFunction("connect") { apiUrl: String -> AlarmStore.connect(context, apiUrl) }

    AsyncFunction("sync") { json: String ->
      val list = JSONArray(json)
      AlarmScheduler.sync(context, List(list.length()) { FamilyAlarm.fromJson(list.getJSONObject(it)) })
    }

    AsyncFunction("clear") { AlarmScheduler.clear(context) }
  }

  private fun canShowFullScreen() = Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE ||
    notifications.canUseFullScreenIntent()

  private fun openSettings(page: String) {
    context.startActivity(
      Intent(page, Uri.parse("package:${context.packageName}")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    )
  }
}

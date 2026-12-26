package com.bluetape.familyalarm

import android.app.AlarmManager
import android.app.Application
import android.app.Notification
import android.content.Context
import android.content.Intent
import androidx.test.core.app.ApplicationProvider
import com.google.firebase.messaging.RemoteMessage
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.android.controller.ServiceController
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = Application::class)
class FamilyAlarmTest {
  private val context: Context = ApplicationProvider.getApplicationContext()
  private val alarmManager = shadowOf(context.getSystemService(AlarmManager::class.java))

  private fun alarm(id: String = "a", rering: Int? = null) =
    FamilyAlarm(id, "Thaw the chicken", "Dad", System.currentTimeMillis() + 60_000, rering)

  private fun events(): List<String> {
    val events = JSONArray(AlarmStore.eventsJson(context))
    return List(events.length()) { events.getJSONObject(it).getString("event") }.reversed()
  }

  private fun push(data: Map<String, String>) {
    val message = RemoteMessage.Builder("phone").setData(data).build()
    Robolectric.setupService(AlarmMessagingService::class.java).onMessageReceived(message)
  }

  private fun ring(id: String): ServiceController<RingService> =
    Robolectric.buildService(RingService::class.java, RingService.intent(context, RingService.ACTION_RING, id))
      .create()
      .startCommand(0, 1)

  private fun ServiceController<RingService>.send(action: String, id: String) =
    get().onStartCommand(RingService.intent(context, action, id), 0, 2)

  @Test
  fun `a push becomes an alarm-clock alarm at the requested time`() {
    val alarm = alarm()
    push(mapOf("alarm" to alarm.toJson().toString()))

    val scheduled = alarmManager.scheduledAlarms.single()
    assertEquals(alarm.ringAt, scheduled.alarmClockInfo!!.triggerTime)
    assertEquals(listOf("push_received", "scheduled"), events())
  }

  @Test
  fun `broken pushes are logged and never crash`() {
    push(mapOf("alarm" to "not json"))
    push(mapOf("alarm" to JSONObject().put("id", "a").toString()))
    push(mapOf("something" to "else"))

    assertTrue(alarmManager.scheduledAlarms.isEmpty())
    assertEquals(listOf("invalid_push", "invalid_push"), events())
  }

  @Test
  fun `the same alarm sent twice rings once, different alarms both ring`() {
    AlarmScheduler.schedule(context, alarm("a"))
    AlarmScheduler.schedule(context, alarm("a"))
    AlarmScheduler.schedule(context, alarm("b"))
    assertEquals(2, alarmManager.scheduledAlarms.size)
  }

  @Test
  fun `ringing shows a full-screen notification with Stop and Done`() {
    AlarmScheduler.schedule(context, alarm())
    val service = ring("a").get()

    val notification = shadowOf(service).lastForegroundNotification
    assertNotNull(notification.fullScreenIntent)
    assertEquals(Notification.CATEGORY_ALARM, notification.category)
    assertEquals(listOf("Stop", "Done"), notification.actions.map { it.title.toString() })
    assertFalse(shadowOf(service).isStoppedBySelf)
  }

  @Test
  fun `Stop rings again later when asked to`() {
    AlarmScheduler.schedule(context, alarm(rering = 120))
    val ringing = ring("a")
    val before = System.currentTimeMillis()
    ringing.send(RingService.ACTION_STOP, "a")

    val again = AlarmStore.get(context, "a")!!
    assertTrue(again.ringAt >= before + 120_000)
    assertEquals(again.ringAt, alarmManager.scheduledAlarms.last().alarmClockInfo!!.triggerTime)
    assertTrue(shadowOf(ringing.get()).isStoppedBySelf)
  }

  @Test
  fun `Done never rings again`() {
    AlarmScheduler.schedule(context, alarm(rering = 120))
    ring("a").send(RingService.ACTION_DONE, "a")

    assertNull(AlarmStore.get(context, "a"))
    assertEquals("done", events().last())
  }

  @Test
  fun `a second alarm waits for the first`() {
    AlarmScheduler.schedule(context, alarm("a"))
    AlarmScheduler.schedule(context, alarm("b"))
    val ringing = ring("a")
    ringing.send(RingService.ACTION_RING, "b")
    ringing.send(RingService.ACTION_DONE, "a")

    assertNull(AlarmStore.get(context, "a"))
    assertNotNull(AlarmStore.get(context, "b"))
    assertTrue("waiting" in events())
  }

  @Test
  fun `alarms come back after a restart`() {
    AlarmStore.save(context, alarm())
    RestoreAlarmsReceiver().onReceive(context, Intent(Intent.ACTION_BOOT_COMPLETED))
    assertEquals(1, alarmManager.scheduledAlarms.size)
  }
}

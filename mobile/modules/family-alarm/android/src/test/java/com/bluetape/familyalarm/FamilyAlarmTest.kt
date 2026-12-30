package com.bluetape.familyalarm

import android.app.AlarmManager
import android.app.Application
import android.app.Notification
import android.app.NotificationManager
import android.app.job.JobScheduler
import android.content.Context
import android.content.Intent
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.TextView
import androidx.test.core.app.ApplicationProvider
import com.google.firebase.messaging.RemoteMessage
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.android.controller.ServiceController
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowAlarmManager

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = Application::class)
class FamilyAlarmTest {
  private val context: Context = ApplicationProvider.getApplicationContext()
  private val alarmManager = shadowOf(context.getSystemService(AlarmManager::class.java))
  private val services = mutableListOf<ServiceController<RingService>>()

  @Before
  fun allowAlarms() = ShadowAlarmManager.setCanScheduleExactAlarms(true)

  /** The one that is ringing is kept for the whole process. */
  @After
  fun stopRinging() = services.forEach { it.destroy() }

  private fun alarm(
    id: String = "A",
    revision: Int = 1,
    again: FamilyAlarm.Again? = null,
    set: Boolean = true,
    ringAt: Long = System.currentTimeMillis() + 60_000,
  ) = FamilyAlarm(id, revision, set, "Thaw the chicken", "From Dad", ringAt, again, "It’s done", "Stop")

  private val reports
    get() = AlarmStore.reports(context).let { all ->
      List(all.length()) { all.getJSONObject(it).getString("event") }
    }

  private fun push(data: Map<String, String>) {
    val message = RemoteMessage.Builder("phone").setData(data).build()
    Robolectric.setupService(AlarmMessagingService::class.java).onMessageReceived(message)
  }

  private fun ring(id: String = "A"): ServiceController<RingService> =
    Robolectric.buildService(RingService::class.java, RingService.intent(context, RingService.ACTION_RING, id))
      .create()
      .startCommand(0, 1)
      .also(services::add)

  private fun ServiceController<RingService>.send(action: String, id: String = "A") =
    get().onStartCommand(RingService.intent(context, action, id), 0, 2)

  /** Hands the service what the app started it with, as Android would. */
  private fun ServiceController<RingService>.deliver() {
    val intent = shadowOf(context as Application).nextStartedService
    get().onStartCommand(intent, 0, 3)
  }

  // ─── From the server ──────────────────────────────────────────────

  @Test
  fun `reads what the server sends`() {
    val payload = """
      {"id":"6F9619FF-8B86-D011-B42D-00CF4FC964FF","revision":3,"action":"set","title":"Tidy your room",
       "from":null,"ringAt":1798626600000,"again":{"seconds":120,"times":5},
       "labels":{"done":"It’s done","stop":"Snooze 2 min"}}
    """
    val alarm = FamilyAlarm.parse(payload)!!
    assertNull(alarm.from)
    assertEquals(FamilyAlarm.Again(120, 5), alarm.again)
    assertEquals(alarm, FamilyAlarm.fromJson(alarm.toJson()))
  }

  @Test
  fun `a push becomes an alarm-clock alarm at the requested time`() {
    val alarm = alarm()
    push(mapOf("alarm" to alarm.toJson().toString()))

    assertEquals(alarm.ringAt, alarmManager.scheduledAlarms.single().alarmClockInfo!!.triggerTime)
    assertEquals(listOf("set"), reports)
    assertEquals(1, context.getSystemService(JobScheduler::class.java).allPendingJobs.size)
  }

  @Test
  fun `broken pushes never crash`() {
    push(mapOf("alarm" to "not json"))
    push(mapOf("alarm" to JSONObject().put("id", "A").toString()))
    assertTrue(alarmManager.scheduledAlarms.isEmpty())
  }

  @Test
  fun `the same alarm sent twice rings once, different alarms both ring`() {
    AlarmScheduler.apply(context, alarm("A"))
    AlarmScheduler.apply(context, alarm("A"))
    AlarmScheduler.apply(context, alarm("B"))
    assertEquals(2, alarmManager.scheduledAlarms.size)
  }

  @Test
  fun `a change moves the alarm and an old copy does not move it back`() {
    val first = alarm()
    val moved = alarm(revision = 2, ringAt = first.ringAt + 600_000)
    AlarmScheduler.apply(context, first)
    AlarmScheduler.apply(context, moved)
    AlarmScheduler.apply(context, first)
    assertEquals(moved.ringAt, alarmManager.scheduledAlarms.single().alarmClockInfo!!.triggerTime)
  }

  @Test
  fun `the server can take an alarm back`() {
    AlarmScheduler.apply(context, alarm())
    AlarmScheduler.apply(context, alarm(revision = 2, set = false))
    assertTrue(alarmManager.scheduledAlarms.isEmpty())
    assertEquals(listOf("set", "cleared"), reports)
  }

  @Test
  fun `the list from the server replaces what is on the phone`() {
    AlarmScheduler.apply(context, alarm("A"))
    AlarmScheduler.apply(context, alarm("B"))
    AlarmScheduler.sync(context, listOf(alarm("B"), alarm("C")))
    assertEquals(setOf("B", "C"), AlarmStore.all(context).map { it.id }.toSet())
    assertEquals(2, alarmManager.scheduledAlarms.size)

    AlarmScheduler.sync(context, listOf(alarm("A")))
    assertEquals(listOf("A"), AlarmStore.all(context).map { it.id })
  }

  @Test
  fun `an alarm that was answered is not set again by a late copy`() {
    AlarmScheduler.apply(context, alarm())
    ring().send(RingService.ACTION_DONE)
    AlarmScheduler.apply(context, alarm())
    assertNull(AlarmStore.get(context, "A"))
  }

  @Test
  fun `says so when alarms are turned off, and tries again later`() {
    ShadowAlarmManager.setCanScheduleExactAlarms(false)
    AlarmScheduler.apply(context, alarm())
    assertEquals(listOf("failed"), reports)

    ShadowAlarmManager.setCanScheduleExactAlarms(true)
    AlarmScheduler.apply(context, alarm())
    assertEquals(1, alarmManager.scheduledAlarms.size)
    assertEquals(listOf("failed", "set"), reports)
  }

  // ─── Ringing ──────────────────────────────────────────────────────

  @Test
  fun `ringing shows a full-screen notification with both answers`() {
    AlarmScheduler.apply(context, alarm())
    val service = ring().get()

    val notification = shadowOf(service).lastForegroundNotification
    assertNotNull(notification.fullScreenIntent)
    assertEquals(Notification.CATEGORY_ALARM, notification.category)
    assertEquals(listOf("Stop", "It’s done"), notification.actions.map { it.title.toString() })
    assertFalse(shadowOf(service).isStoppedBySelf)
    assertEquals("A", RingService.ringingId)
  }

  @Test
  fun `the ringing screen shows what, who and both answers, and Done ends it`() {
    AlarmScheduler.apply(context, alarm())
    val ringing = ring()
    val intent = Intent(context, RingActivity::class.java).putExtra(AlarmScheduler.EXTRA_ALARM_ID, "A")
    val screen = Robolectric.buildActivity(RingActivity::class.java, intent).setup().get()

    val texts = texts(screen.window.decorView)
    assertTrue(texts.map { it.text.toString() }.containsAll(listOf("Thaw the chicken", "From Dad", "It’s done", "Stop")))
    texts.first { it is Button && it.text.toString() == "It’s done" }.performClick()
    assertTrue(screen.isFinishing)
    ringing.deliver()
    assertEquals("done", reports.last())
    assertNull(RingService.ringingId)
  }

  private fun texts(view: View): List<TextView> = when (view) {
    is TextView -> listOf(view)
    is ViewGroup -> (0 until view.childCount).flatMap { texts(view.getChildAt(it)) }
    else -> emptyList()
  }

  @Test
  fun `stays quiet when notifications are off, as nothing could stop it`() {
    AlarmScheduler.apply(context, alarm())
    shadowOf(context.getSystemService(NotificationManager::class.java)).setNotificationsEnabled(false)
    val ringing = ring()
    assertNull(RingService.ringingId)
    assertTrue(shadowOf(ringing.get()).isStoppedBySelf)
    assertEquals(listOf("set", "failed"), reports)
  }

  @Test
  fun `the ringing screen closes when the alarm is over already`() {
    val intent = Intent(context, RingActivity::class.java).putExtra(AlarmScheduler.EXTRA_ALARM_ID, "A")
    assertTrue(Robolectric.buildActivity(RingActivity::class.java, intent).setup().get().isFinishing)
  }

  @Test
  fun `a stop rings again later, only as often as asked`() {
    AlarmScheduler.apply(context, alarm(again = FamilyAlarm.Again(120, 1)))
    val before = System.currentTimeMillis()
    ring().send(RingService.ACTION_STOP)

    val again = AlarmStore.get(context, "A")!!
    assertTrue(again.ringAt >= before + 120_000)
    assertEquals(again.ringAt, alarmManager.scheduledAlarms.last().alarmClockInfo!!.triggerTime)

    ring().send(RingService.ACTION_STOP)
    assertNull(AlarmStore.get(context, "A"))
    assertEquals(listOf("set", "rang", "stopped", "rang", "stopped"), reports)
  }

  @Test
  fun `Done never rings again`() {
    AlarmScheduler.apply(context, alarm(again = FamilyAlarm.Again(120, 5)))
    ring().send(RingService.ACTION_DONE)
    assertNull(AlarmStore.get(context, "A"))
    assertEquals("done", reports.last())
  }

  @Test
  fun `a second alarm waits for the first`() {
    AlarmScheduler.apply(context, alarm("A"))
    AlarmScheduler.apply(context, alarm("B"))
    val ringing = ring("A")
    ringing.send(RingService.ACTION_RING, "B")
    ringing.send(RingService.ACTION_DONE, "A")
    assertNull(AlarmStore.get(context, "A"))
    assertNotNull(AlarmStore.get(context, "B"))
  }

  @Test
  fun `ringing ends when the server takes the alarm back`() {
    AlarmScheduler.apply(context, alarm())
    val ringing = ring()
    AlarmScheduler.apply(context, alarm(revision = 2, set = false))
    ringing.deliver()
    assertNull(RingService.ringingId)
    assertTrue(shadowOf(ringing.get()).isStoppedBySelf)
    assertNull(AlarmStore.get(context, "A"))
  }

  @Test
  fun `a ringing alarm that is moved rings at the new time`() {
    AlarmScheduler.apply(context, alarm())
    val ringing = ring()
    val later = alarm(revision = 2, ringAt = System.currentTimeMillis() + 3_600_000)
    AlarmScheduler.apply(context, later)
    ringing.deliver()
    assertNull(RingService.ringingId)
    assertEquals(later, AlarmStore.get(context, "A"))
  }

  // ─── Restarts and signing out ─────────────────────────────────────

  @Test
  fun `alarms come back after a restart, but not those long past`() {
    AlarmStore.save(context, alarm("A"))
    AlarmStore.save(context, alarm("B", ringAt = System.currentTimeMillis() - 3_600_000))
    RestoreAlarmsReceiver().onReceive(context, Intent(Intent.ACTION_BOOT_COMPLETED))
    assertEquals(1, alarmManager.scheduledAlarms.size)
    assertNull(AlarmStore.get(context, "B"))
  }

  @Test
  fun `signing out takes the alarms off and gives the phone a new key`() {
    val key = AlarmStore.connect(context, "https://example.com")
    assertEquals(key, AlarmStore.connect(context, "https://example.com"))
    AlarmScheduler.apply(context, alarm())
    AlarmScheduler.clear(context)
    assertTrue(alarmManager.scheduledAlarms.isEmpty())
    assertTrue(reports.isEmpty())
    assertNotEquals(key, AlarmStore.connect(context, "https://example.com"))
  }

  // ─── Reports ──────────────────────────────────────────────────────

  private fun answering(vararg statuses: Int, run: (MockWebServer, String) -> Unit) =
    MockWebServer().use { server ->
      statuses.forEach { server.enqueue(MockResponse().setResponseCode(it)) }
      run(server, AlarmStore.connect(context, server.url("").toString().trimEnd('/')))
    }

  @Test
  fun `reports wait until the server has them`() = answering(503, 204) { server, key ->
    Reports.add(context, alarm(), AlarmEvent.DONE)
    assertEquals(Reports.Outcome.RETRY, Reports.send(context))
    assertEquals(listOf("done"), reports)
    server.takeRequest()

    assertEquals(Reports.Outcome.SENT, Reports.send(context))
    assertTrue(reports.isEmpty())
    val request = server.takeRequest()
    assertEquals("/api/v1/phone/events", request.path)
    assertEquals("Phone $key", request.getHeader("Authorization"))
    val sent = JSONObject(request.body.readUtf8()).getJSONArray("events").getJSONObject(0)
    assertEquals(setOf("id", "alarmId", "revision", "event", "at"), sent.keys().asSequence().toSet())
  }

  @Test
  fun `a server that no longer knows the phone is not asked again`() = answering(401) { _, _ ->
    Reports.add(context, alarm(), AlarmEvent.DONE)
    assertEquals(Reports.Outcome.SENT, Reports.send(context))
    assertTrue(reports.isEmpty())
  }
}

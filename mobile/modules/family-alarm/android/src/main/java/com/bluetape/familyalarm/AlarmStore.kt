package com.bluetape.familyalarm

import android.content.Context
import android.util.AtomicFile
import java.io.File
import java.io.IOException
import java.util.UUID
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/**
 * What the native side remembers: its alarms, the newest revision it has seen of each, and the
 * reports the server has not had yet.
 *
 * It is a file that backups leave out, so a new phone never gets the old one's key, and that can
 * be read before the first unlock after a restart.
 */
object AlarmStore {
  private const val ALARMS = "alarms"
  private const val SEEN = "seen"
  private const val REPORTS = "reports"
  private const val API_URL = "apiUrl"
  private const val KEY = "key"
  private const val MAX_REPORTS = 100
  /** Long after the server has stopped sending an alarm. */
  private const val FORGET_MS = 3 * 24 * 60 * 60_000L

  data class Server(val apiUrl: String, val key: String)

  private fun file(context: Context) = AtomicFile(
    File(context.createDeviceProtectedStorageContext().noBackupFilesDir, "family-alarms.json")
  )

  private fun read(context: Context): JSONObject = try {
    JSONObject(file(context).readFully().decodeToString())
  } catch (_: IOException) {
    JSONObject()
  } catch (_: JSONException) {
    JSONObject()
  }

  private fun <T> edit(context: Context, change: (JSONObject) -> T): T {
    val state = read(context)
    val result = change(state)
    val file = file(context)
    val out = file.startWrite()
    try {
      out.write(state.toString().toByteArray())
      file.finishWrite(out)
    } catch (e: IOException) {
      file.failWrite(out)
      throw e
    }
    return result
  }

  private fun JSONObject.section(name: String): JSONObject =
    optJSONObject(name) ?: JSONObject().also { put(name, it) }

  // ─── The server ───────────────────────────────────────────────────

  /** Remembers where to report, and returns this phone's key. The first call makes it. */
  @Synchronized
  fun connect(context: Context, apiUrl: String): String = edit(context) {
    it.put(API_URL, apiUrl)
    if (!it.has(KEY)) it.put(KEY, "${UUID.randomUUID()}${UUID.randomUUID()}")
    it.getString(KEY)
  }

  @Synchronized
  fun server(context: Context): Server? {
    val state = read(context)
    if (!state.has(KEY)) return null
    return Server(state.getString(API_URL), state.getString(KEY))
  }

  /** Signed out: the next person gets a new key. */
  @Synchronized
  fun forget(context: Context) {
    file(context).delete()
  }

  // ─── Alarms ───────────────────────────────────────────────────────

  @Synchronized
  fun save(context: Context, alarm: FamilyAlarm) = edit(context) {
    it.section(ALARMS).put(alarm.id, alarm.toJson())
    Unit
  }

  @Synchronized
  fun remove(context: Context, id: String) = edit(context) {
    it.section(ALARMS).remove(id)
    Unit
  }

  @Synchronized
  fun get(context: Context, id: String): FamilyAlarm? =
    read(context).section(ALARMS).optJSONObject(id)?.let(FamilyAlarm::fromJson)

  @Synchronized
  fun all(context: Context): List<FamilyAlarm> {
    val alarms = read(context).section(ALARMS)
    return alarms.keys().asSequence().map { FamilyAlarm.fromJson(alarms.getJSONObject(it)) }.toList()
  }

  /** Whether this phone has had this revision already. Pushes can come twice, or out of order. */
  @Synchronized
  fun hasSeen(context: Context, alarm: FamilyAlarm): Boolean {
    val seen = read(context).section(SEEN).optJSONObject(alarm.id) ?: return false
    return seen.getInt("revision") >= alarm.revision
  }

  @Synchronized
  fun see(context: Context, alarm: FamilyAlarm) = edit(context) { state ->
    val seen = state.section(SEEN)
    val old = System.currentTimeMillis() - FORGET_MS
    seen.keys().asSequence().toList()
      .filter { seen.getJSONObject(it).getLong("ringAt") < old }
      .forEach(seen::remove)
    seen.put(alarm.id, JSONObject().put("revision", alarm.revision).put("ringAt", alarm.ringAt))
    Unit
  }

  @Synchronized
  fun unsee(context: Context, id: String) = edit(context) {
    it.section(SEEN).remove(id)
    Unit
  }

  // ─── Reports ──────────────────────────────────────────────────────

  @Synchronized
  fun addReport(context: Context, alarm: FamilyAlarm, event: AlarmEvent) = edit(context) {
    val reports = it.optJSONArray(REPORTS) ?: JSONArray()
    reports.put(
      JSONObject()
        .put("id", UUID.randomUUID().toString())
        .put("alarmId", alarm.id)
        .put("revision", alarm.revision)
        .put("event", event.wire)
        .put("at", System.currentTimeMillis())
    )
    while (reports.length() > MAX_REPORTS) reports.remove(0)
    it.put(REPORTS, reports)
    Unit
  }

  @Synchronized
  fun reports(context: Context): JSONArray = read(context).optJSONArray(REPORTS) ?: JSONArray()

  @Synchronized
  fun removeReports(context: Context, sent: JSONArray) = edit(context) {
    val ids = List(sent.length()) { i -> sent.getJSONObject(i).getString("id") }.toSet()
    val left = it.optJSONArray(REPORTS) ?: JSONArray()
    val kept = JSONArray()
    for (i in 0 until left.length()) {
      val report = left.getJSONObject(i)
      if (report.getString("id") !in ids) kept.put(report)
    }
    it.put(REPORTS, kept)
    Unit
  }
}

package com.bluetape.familyalarm

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.os.Build
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import org.json.JSONObject

/** Tells the server what happened to an alarm, now or as soon as there is a connection. */
object Reports {
  private const val JOB = 7002
  private const val RETRY_MS = 30_000L
  private const val TIMEOUT_MS = 15_000

  enum class Outcome { SENT, RETRY }

  fun add(context: Context, alarm: FamilyAlarm, event: AlarmEvent) {
    AlarmStore.addReport(context, alarm, event)
    sendSoon(context)
  }

  fun sendSoon(context: Context) {
    val jobs = context.getSystemService(JobScheduler::class.java)
    fun job() = JobInfo.Builder(JOB, ComponentName(context, ReportService::class.java))
      .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
      .setBackoffCriteria(RETRY_MS, JobInfo.BACKOFF_POLICY_EXPONENTIAL)
    val soon = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
      jobs.schedule(job().setExpedited(true).build()) == JobScheduler.RESULT_SUCCESS
    // Android only lets an app do so much right away.
    if (!soon) jobs.schedule(job().build())
  }

  /** Sends everything that waits. Not for the main thread. */
  fun send(context: Context): Outcome {
    while (true) {
      val server = AlarmStore.server(context) ?: return Outcome.SENT
      val reports = AlarmStore.reports(context)
      if (reports.length() == 0) return Outcome.SENT
      val status = try {
        post(server, JSONObject().put("events", reports).toString())
      } catch (_: IOException) {
        return Outcome.RETRY
      }
      if (status >= 500 || status == 408 || status == 429) return Outcome.RETRY
      // Any other refusal would be the same next time: this phone was signed out.
      AlarmStore.removeReports(context, reports)
    }
  }

  private fun post(server: AlarmStore.Server, body: String): Int {
    val connection = URL("${server.apiUrl}/api/v1/phone/events").openConnection() as HttpURLConnection
    return try {
      connection.requestMethod = "POST"
      connection.connectTimeout = TIMEOUT_MS
      connection.readTimeout = TIMEOUT_MS
      connection.doOutput = true
      connection.setRequestProperty("Authorization", "Phone ${server.key}")
      connection.setRequestProperty("Content-Type", "application/json")
      connection.outputStream.use { it.write(body.toByteArray()) }
      connection.responseCode
    } finally {
      connection.disconnect()
    }
  }
}

class ReportService : JobService() {
  private val worker = Executors.newSingleThreadExecutor()

  override fun onStartJob(params: JobParameters): Boolean {
    worker.execute {
      jobFinished(params, Reports.send(applicationContext) == Reports.Outcome.RETRY)
    }
    return true
  }

  /** Try again: what was sent twice counts once on the server. */
  override fun onStopJob(params: JobParameters): Boolean = true

  override fun onDestroy() {
    worker.shutdown()
    super.onDestroy()
  }
}

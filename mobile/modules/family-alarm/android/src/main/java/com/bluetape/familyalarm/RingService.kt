package com.bluetape.familyalarm

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.provider.Settings

/** Plays the alarm until someone answers it or it times out. */
class RingService : Service() {
  private val handler = Handler(Looper.getMainLooper())
  private var ringing: FamilyAlarm? = null
  private var player: MediaPlayer? = null
  private var wakeLock: PowerManager.WakeLock? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val id = intent?.getStringExtra(AlarmScheduler.EXTRA_ALARM_ID)
    when (intent?.action) {
      ACTION_RING -> ring(id)
      ACTION_STOP -> if (id == ringing?.id) answer(AlarmEvent.STOPPED)
      ACTION_DONE -> if (id == ringing?.id) answer(AlarmEvent.DONE)
      ACTION_DISMISS -> if (id == ringing?.id) close()
    }
    if (ringing == null) stopSelf()
    // Redeliver so that a ring the system kills part-way starts again.
    return START_REDELIVER_INTENT
  }

  override fun onDestroy() {
    silence()
    super.onDestroy()
  }

  private fun ring(id: String?) {
    val alarm = id?.let { AlarmStore.get(this, it) }
    val current = ringing
    if (current == null && alarm != null) {
      // First, because the screen asks which one is ringing.
      ringing = alarm
      ringingId = alarm.id
    }
    // Android requires startForeground after every startForegroundService, whatever we do next.
    showNotification(current ?: alarm)
    if (alarm == null) {
      if (current == null) stopForeground(STOP_FOREGROUND_REMOVE)
      return
    }
    if (current != null) {
      if (current.id != alarm.id) {
        // One at a time: it waits for the one that is ringing.
        AlarmScheduler.schedule(this, alarm.copy(ringAt = System.currentTimeMillis() + BUSY_DELAY_MS))
      }
      return
    }

    if (!getSystemService(NotificationManager::class.java).areNotificationsEnabled()) {
      // Turned off after the alarm was set. It would ring with no screen and nothing to stop it.
      close()
      AlarmStore.remove(this, alarm.id)
      Reports.add(this, alarm, AlarmEvent.FAILED)
      return
    }
    wakeLock = getSystemService(PowerManager::class.java)
      .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "bluetape:alarm")
      .apply { acquire(RING_TIMEOUT_MS + 10_000) }
    Reports.add(this, alarm, AlarmEvent.RANG)
    startSound()
    vibrate()
    handler.postDelayed({ answer(AlarmEvent.UNANSWERED) }, RING_TIMEOUT_MS)
  }

  private fun answer(event: AlarmEvent) {
    val alarm = ringing ?: return
    close()
    AlarmStore.remove(this, alarm.id)
    Reports.add(this, alarm, event)
    if (event != AlarmEvent.DONE) {
      alarm.next(System.currentTimeMillis())?.let { AlarmScheduler.schedule(this, it) }
    }
  }

  private fun close() {
    silence()
    sendBroadcast(Intent(ACTION_FINISHED).setPackage(packageName))
    stopForeground(STOP_FOREGROUND_REMOVE)
    stopSelf()
  }

  private fun startSound() {
    val audio = getSystemService(AudioManager::class.java)
    val max = audio.getStreamMaxVolume(AudioManager.STREAM_ALARM)
    // Silent mode does not touch the alarm volume, but someone may have turned it down.
    val wanted = (max * MIN_VOLUME).toInt()
    if (audio.getStreamVolume(AudioManager.STREAM_ALARM) < wanted) {
      try {
        audio.setStreamVolume(AudioManager.STREAM_ALARM, wanted, 0)
      } catch (_: SecurityException) {
        // Do Not Disturb can block volume changes. Ring at the current volume.
      }
    }

    val sounds = listOfNotNull(
      RingtoneManager.getActualDefaultRingtoneUri(this, RingtoneManager.TYPE_ALARM),
      Settings.System.DEFAULT_ALARM_ALERT_URI,
      Settings.System.DEFAULT_RINGTONE_URI,
    )
    sounds.any(::play)
  }

  private fun play(sound: Uri): Boolean {
    val candidate = MediaPlayer()
    return try {
      candidate.setAudioAttributes(ALARM_AUDIO)
      candidate.setDataSource(this, sound)
      candidate.isLooping = true
      candidate.prepare()
      candidate.start()
      player = candidate
      true
    } catch (_: Exception) {
      // Ringtone providers throw many exception types; the caller tries the next sound.
      candidate.release()
      false
    }
  }

  private fun vibrate() {
    val pattern = VibrationEffect.createWaveform(longArrayOf(0, 800, 600), 0)
    @Suppress("DEPRECATION")
    getSystemService(Vibrator::class.java)?.vibrate(pattern, ALARM_AUDIO)
  }

  private fun silence() {
    handler.removeCallbacksAndMessages(null)
    player?.release()
    player = null
    getSystemService(Vibrator::class.java)?.cancel()
    wakeLock?.takeIf { it.isHeld }?.release()
    wakeLock = null
    ringing = null
    ringingId = null
  }

  private fun showNotification(alarm: FamilyAlarm?) {
    getSystemService(NotificationManager::class.java).createNotificationChannel(
      NotificationChannel(
        CHANNEL, getString(R.string.family_alarm_channel), NotificationManager.IMPORTANCE_HIGH,
      ).apply {
        // This service plays the sound itself, on the alarm volume.
        setSound(null, null)
        lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      }
    )
    val builder = Notification.Builder(this, CHANNEL)
      .setSmallIcon(R.drawable.family_alarm_bell)
      .setContentTitle(alarm?.title ?: getString(R.string.family_alarm))
      .setContentText(alarm?.from)
      .setCategory(Notification.CATEGORY_ALARM)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setOngoing(true)
    if (alarm != null) {
      builder
        .setFullScreenIntent(ringScreen(alarm), true)
        .addAction(action(alarm.stopLabel, ACTION_STOP, alarm))
        .addAction(action(alarm.doneLabel, ACTION_DONE, alarm))
        // Android 14+ lets people swipe this away; without this the sound would have no off switch.
        .setDeleteIntent(answerIntent(ACTION_STOP, alarm))
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      builder.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      startForeground(NOTIFICATION, builder.build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_SYSTEM_EXEMPTED)
    } else {
      startForeground(NOTIFICATION, builder.build())
    }
  }

  private fun ringScreen(alarm: FamilyAlarm): PendingIntent = PendingIntent.getActivity(
    this,
    0,
    Intent(this, RingActivity::class.java)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      .putExtra(AlarmScheduler.EXTRA_ALARM_ID, alarm.id),
    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
  )

  private fun action(label: String, action: String, alarm: FamilyAlarm): Notification.Action =
    Notification.Action.Builder(null, label, answerIntent(action, alarm)).build()

  private fun answerIntent(action: String, alarm: FamilyAlarm): PendingIntent = PendingIntent.getService(
    this, 0, intent(this, action, alarm.id), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
  )

  companion object {
    const val ACTION_RING = "com.bluetape.familyalarm.RING"
    const val ACTION_STOP = "com.bluetape.familyalarm.STOP"
    const val ACTION_DONE = "com.bluetape.familyalarm.DONE"
    private const val ACTION_DISMISS = "com.bluetape.familyalarm.DISMISS"
    const val ACTION_FINISHED = "com.bluetape.familyalarm.FINISHED"
    private const val CHANNEL = "family_alarms"
    private const val NOTIFICATION = 7001
    private const val RING_TIMEOUT_MS = 5 * 60_000L
    private const val BUSY_DELAY_MS = 60_000L
    private const val MIN_VOLUME = 0.7
    private val ALARM_AUDIO: AudioAttributes = AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_ALARM)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
      .build()

    /** The alarm that is ringing now. */
    @Volatile
    var ringingId: String? = null
      private set

    /** Ends the ringing of an alarm the server has changed or taken back. */
    fun dismiss(context: Context, id: String) {
      if (id == ringingId) context.startService(intent(context, ACTION_DISMISS, id))
    }

    fun intent(context: Context, action: String, id: String): Intent =
      Intent(context, RingService::class.java)
        .setAction(action)
        .putExtra(AlarmScheduler.EXTRA_ALARM_ID, id)
  }
}

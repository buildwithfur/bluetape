package com.bluetape.familyalarm

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

/** The full-screen alarm, shown over the lock screen. */
class RingActivity : Activity() {
  private val finished = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) = finish()
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    val filter = IntentFilter(RingService.ACTION_FINISHED)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      registerReceiver(finished, filter, RECEIVER_NOT_EXPORTED)
    } else {
      @Suppress("UnspecifiedRegisterReceiverFlag")
      registerReceiver(finished, filter)
    }
    showAlarm()
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    showAlarm()
  }

  override fun onDestroy() {
    unregisterReceiver(finished)
    super.onDestroy()
  }

  private fun showAlarm() {
    val id = intent.getStringExtra(AlarmScheduler.EXTRA_ALARM_ID) ?: return finish()
    val from = intent.getStringExtra(EXTRA_FROM)
    val padding = (24 * resources.displayMetrics.density).toInt()
    setContentView(
      LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER
        setPadding(padding, padding, padding, padding)
        setBackgroundColor(PAPER)
        addView(text(intent.getStringExtra(EXTRA_TITLE).orEmpty(), 36f))
        if (from != null) addView(text("From $from", 18f))
        addView(button("Done", id, RingService.ACTION_DONE))
        addView(button("Stop", id, RingService.ACTION_STOP))
      }
    )
  }

  private fun text(value: String, size: Float): View = TextView(this).apply {
    text = value
    textSize = size
    gravity = Gravity.CENTER
    setTextColor(INK)
  }

  private fun button(label: String, id: String, action: String): View = Button(this).apply {
    text = label
    textSize = 20f
    layoutParams = LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = 48 }
    setOnClickListener {
      startService(RingService.intent(this@RingActivity, action, id))
      finish()
    }
  }

  companion object {
    const val EXTRA_TITLE = "title"
    const val EXTRA_FROM = "from"
    private val PAPER = Color.parseColor("#F5F2EB")
    private val INK = Color.parseColor("#0A2950")
  }
}

package com.bluetape.familyalarm

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.content.res.ColorStateList
import android.os.Build
import android.os.Bundle
import android.text.format.DateFormat
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowInsets
import android.view.WindowManager
import android.widget.Button
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import java.util.Date

/** The full-screen alarm, shown over the lock screen. */
class RingActivity : Activity() {
  private val finished = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) = finish()
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    @Suppress("DEPRECATION")
    window.decorView.systemUiVisibility =
      View.SYSTEM_UI_FLAG_LAYOUT_STABLE or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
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
    val id = intent.getStringExtra(AlarmScheduler.EXTRA_ALARM_ID)
    // Opened late, after it was answered somewhere else.
    val alarm = id?.takeIf { it == RingService.ringingId }?.let { AlarmStore.get(this, it) }
      ?: return finish()

    val words = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(dp(24), dp(20), dp(24), dp(20))
      addView(text(alarm.title, 40f, BOLD).apply { setLineSpacing(0f, 0.95f) })
      alarm.from?.let { addView(text(it, 18f, MEDIUM).apply { setPadding(0, dp(10), 0, 0) }) }
    }
    // A long title scrolls, so that both buttons are always on the screen.
    val scroll = ScrollView(this).apply {
      isFillViewport = true
      isVerticalScrollBarEnabled = false
      addView(
        LinearLayout(context).apply {
          orientation = LinearLayout.VERTICAL
          addView(tape(alarm.ringAt))
          addView(words)
        }
      )
    }
    val buttons = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(dp(24), dp(8), dp(24), dp(32))
      addView(button(alarm.doneLabel, 72, true) { answer(RingService.ACTION_DONE, alarm.id) })
      addView(button(alarm.stopLabel, 56, false) { answer(RingService.ACTION_STOP, alarm.id) })
    }
    setContentView(
      LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setBackgroundColor(BLUE)
        addView(scroll, LinearLayout.LayoutParams(MATCH_PARENT, 0, 1f))
        addView(buttons)
        setOnApplyWindowInsetsListener { view, insets ->
          view.setPadding(0, 0, 0, bottomOf(insets))
          insets
        }
      }
    )
  }

  /** The roll of tape with the time in it. It takes less room on a short screen. */
  private fun tape(ringAt: Long): View {
    val height = minOf(dp(430), resources.displayMetrics.heightPixels * 45 / 100)
    val scale = height / dp(430).toFloat()
    val time = DateFormat.getTimeFormat(this).format(Date(ringAt))
    return FrameLayout(this).apply {
      layoutParams = LinearLayout.LayoutParams(MATCH_PARENT, height)
      addView(
        ImageView(context).apply {
          setImageResource(R.drawable.family_alarm_tape)
          importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        },
        FrameLayout.LayoutParams((dp(390) * scale).toInt(), height),
      )
      addView(
        text(time, 44f, BOLD).apply {
          gravity = Gravity.CENTER
          setTextColor(INK)
          maxLines = 1
          setAutoSizeTextTypeUniformWithConfiguration(14, 52, 1, android.util.TypedValue.COMPLEX_UNIT_SP)
        },
        // The white middle of the roll.
        FrameLayout.LayoutParams((dp(160) * scale).toInt(), (dp(120) * scale).toInt()).apply {
          leftMargin = (dp(120) * scale).toInt()
          topMargin = (dp(202) * scale).toInt()
        },
      )
    }
  }

  private fun answer(action: String, id: String) {
    startService(RingService.intent(this, action, id))
    finish()
  }

  private fun text(value: String, size: Float, font: String) = TextView(this).apply {
    text = value
    textSize = size
    typeface = font(font)
    setTextColor(Color.WHITE)
  }

  private fun button(label: String, height: Int, filled: Boolean, press: () -> Unit) =
    Button(this).apply {
      text = label
      isAllCaps = false
      textSize = if (filled) 22f else 17f
      typeface = font(if (filled) BODY_BOLD else SEMIBOLD)
      setTextColor(if (filled) INK else Color.WHITE)
      stateListAnimator = null
      minHeight = dp(height)
      val shape = GradientDrawable().apply {
        cornerRadius = dp(height) / 2f
        if (filled) setColor(Color.WHITE) else setStroke(dp(2), Color.WHITE)
      }
      background = RippleDrawable(ColorStateList.valueOf(PRESSED), shape, shape.takeIf { filled })
      layoutParams = LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = dp(12) }
      setOnClickListener { press() }
    }

  private fun font(name: String): Typeface = try {
    Typeface.createFromAsset(assets, "fonts/$name.ttf")
  } catch (_: RuntimeException) {
    // The app's build puts them there. Never let a missing font stop an alarm.
    Typeface.DEFAULT_BOLD
  }

  private fun bottomOf(insets: WindowInsets): Int =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      insets.getInsets(WindowInsets.Type.systemBars()).bottom
    } else {
      @Suppress("DEPRECATION")
      insets.systemWindowInsetBottom
    }

  private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

  companion object {
    private const val BOLD = "FamiljenGrotesk_700Bold"
    private const val BODY_BOLD = "Figtree_700Bold"
    private const val SEMIBOLD = "Figtree_600SemiBold"
    private const val MEDIUM = "Figtree_500Medium"
    private val BLUE = Color.parseColor("#1565E0")
    private val INK = Color.parseColor("#0C1A30")
    private val PRESSED = Color.parseColor("#330C1A30")
  }
}

package io.indiego.bluetape.speech

import android.content.res.AssetManager
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.jni.ArrayBuffer
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.Executors
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.withContext

/** English speech to text on the phone, with TinyASR. No sound leaves it. */
class OnPhoneSpeechModule : Module() {
  private val executor = Executors.newSingleThreadExecutor()
  private val thread = executor.asCoroutineDispatcher()

  /** Only touched on `thread`. */
  private var recognizer: Recognizer? = null

  override fun definition() = ModuleDefinition {
    Name("OnPhoneSpeech")

    Events("heard")

    AsyncFunction("start") Coroutine { ->
      val assets = appContext.reactContext?.assets ?: throw Exceptions.ReactContextLost()
      withContext(thread) {
        close()
        recognizer = Recognizer(assets)
      }
    }

    /** 16-bit mono sound at 16 kHz. What it hears comes as `heard` events. */
    Function("push") { sound: ArrayBuffer ->
      val bytes = sound.toDirectBuffer().let { buffer -> ByteArray(buffer.remaining()).also(buffer::get) }
      executor.execute {
        recognizer?.push(bytes)?.let { heard -> sendEvent("heard", mapOf("events" to heard)) }
      }
    }

    /** Answers with the last words, and gives the memory back. */
    AsyncFunction("finish") Coroutine { ->
      withContext(thread) {
        val last = recognizer?.finish() ?: "[]"
        close()
        last
      }
    }

    OnDestroy {
      executor.execute(::close)
      executor.shutdown()
    }
  }

  private fun close() {
    recognizer?.close()
    recognizer = null
  }
}

private class SpeechException(message: String) : CodedException(message)

internal class Recognizer(assets: AssetManager) {
  /** The models and the session, held by speech.c. */
  private val handle: Long

  init {
    try {
      handle = open(assets)
    } catch (error: IllegalStateException) {
      throw SpeechException(error.message ?: "The speech model could not be opened")
    }
  }

  fun push(pcm: ByteArray): String? = push(handle, pcm).takeUnless { it == "[]" }

  fun finish(): String = finish(handle)

  fun close() = close(handle)

  private external fun open(assets: AssetManager): Long

  private external fun push(handle: Long, pcm: ByteArray): String

  private external fun finish(handle: Long): String

  private external fun close(handle: Long)

  private companion object {
    init {
      System.loadLibrary("bluetapespeech")
    }
  }
}

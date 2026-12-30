import CTinyASR
import ExpoModulesCore

/// English speech to text on the phone, with TinyASR. No sound leaves it.
public final class OnPhoneSpeechModule: Module {
  private let queue = DispatchQueue(label: "io.indiego.bluetape.speech", qos: .userInitiated)
  /// Only touched on `queue`.
  private var recognizer: Recognizer?

  public func definition() -> ModuleDefinition {
    Name("OnPhoneSpeech")

    Events("heard")

    AsyncFunction("start") {
      self.recognizer = nil
      self.recognizer = try Recognizer()
    }
    .runOnQueue(queue)

    /// 16-bit mono sound at 16 kHz. What it hears comes as `heard` events.
    Function("push") { (sound: ArrayBuffer) in
      let samples = sound.withUnsafeBytes { bytes in
        bytes.bindMemory(to: Int16.self).map { Float(Int16(littleEndian: $0)) / 32_768 }
      }
      self.queue.async {
        if let heard = self.recognizer?.push(samples) {
          self.sendEvent("heard", ["events": heard])
        }
      }
    }

    /// Answers with the last words, and gives the memory back.
    AsyncFunction("finish") { () -> String in
      defer { self.recognizer = nil }
      return self.recognizer?.finish() ?? "[]"
    }
    .runOnQueue(queue)

    OnDestroy {
      self.queue.async { self.recognizer = nil }
    }
  }
}

private final class Recognizer {
  private let models: OpaquePointer
  private let session: OpaquePointer

  init() throws {
    guard
      let url = Bundle(for: OnPhoneSpeechModule.self).url(forResource: "OnPhoneSpeech", withExtension: "bundle"),
      let bundle = Bundle(url: url),
      let speech = bundle.path(forResource: "speech", ofType: "tzf"),
      let voice = bundle.path(forResource: "voice", ofType: "onnx")
    else {
      throw SpeechException("The speech model is not in this app")
    }
    var error = [CChar](repeating: 0, count: 512)
    guard let models = tinyasr_load_file(speech, voice, &error, error.count) else {
      throw SpeechException(String(cString: error))
    }
    guard let session = tinyasr_session_new(models, "en", nil, 0, 1, &error, error.count) else {
      tinyasr_free(models)
      throw SpeechException(String(cString: error))
    }
    self.models = models
    self.session = session
  }

  deinit {
    tinyasr_session_free(session)
    tinyasr_free(models)
  }

  func push(_ samples: [Float]) -> String? {
    guard let events = tinyasr_session_push(session, samples, samples.count) else { return nil }
    let heard = String(cString: events)
    return heard == "[]" ? nil : heard
  }

  func finish() -> String {
    tinyasr_session_finish(session).map { String(cString: $0) } ?? "[]"
  }
}

private final class SpeechException: GenericException<String>, @unchecked Sendable {
  override var reason: String { param }
}

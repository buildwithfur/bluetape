import ActivityKit
import AlarmKit
import AppIntents
import Foundation
import SwiftUI

// Compiled into both the app and the notification service extension (see the README).

/// One alarm set by a family member. The JSON shape is shared with the Android side and the sender.
struct FamilyAlarm: Codable {
  var id: UUID
  var title: String
  var from: String?
  /// Milliseconds since 1970.
  var ringAt: Double
  /// Ring again this many seconds after a stop that was not "Done". Nil means one ring only.
  var reringSeconds: Int?

  var ringDate: Date { Date(timeIntervalSince1970: ringAt / 1000) }

  init(jsonObject: Any) throws {
    let data = try JSONSerialization.data(withJSONObject: jsonObject)
    self = try JSONDecoder().decode(FamilyAlarm.self, from: data)
  }
}

struct FamilyAlarmMetadata: AlarmMetadata {
  var from: String?
}

enum FamilyAlarmScheduler {
  /// Do not check `AlarmManager.authorizationState` first: inside the extension it can read
  /// "not determined" even when the person has allowed alarms. Scheduling throws if it is not allowed.
  static func schedule(_ alarm: FamilyAlarm) async throws {
    let done = AlarmButton(text: "Done", textColor: .white, systemImageName: "checkmark.circle")
    let alert: AlarmPresentation.Alert
    if #available(iOS 26.1, *) {
      alert = AlarmPresentation.Alert(
        title: "\(alarm.title)",
        secondaryButton: done,
        secondaryButtonBehavior: .custom
      )
    } else {
      alert = AlarmPresentation.Alert(
        title: "\(alarm.title)",
        stopButton: AlarmButton(text: "Stop", textColor: .white, systemImageName: "stop.circle"),
        secondaryButton: done,
        secondaryButtonBehavior: .custom
      )
    }

    let attributes = AlarmAttributes(
      presentation: AlarmPresentation(alert: alert),
      metadata: FamilyAlarmMetadata(from: alarm.from),
      tintColor: Color(red: 0.89, green: 0.46, blue: 0.11)
    )
    // An alarm that arrives late still rings, straight away.
    let date = max(alarm.ringDate, .now.addingTimeInterval(2))
    let payload = String(decoding: try JSONEncoder().encode(alarm), as: UTF8.self)

    do {
      // A push can be delivered twice, and AlarmKit rejects an id it already has.
      try? AlarmManager.shared.cancel(id: alarm.id)
      _ = try await AlarmManager.shared.schedule(
        id: alarm.id,
        configuration: .alarm(
          schedule: .fixed(date),
          attributes: attributes,
          stopIntent: StopFamilyAlarmIntent(payload: payload),
          secondaryIntent: DoneFamilyAlarmIntent(payload: payload)
        )
      )
      FamilyAlarmLog.add("scheduled", alarm)
    } catch {
      FamilyAlarmLog.add("schedule_failed", alarm, detail: String(describing: error))
      throw error
    }
  }
}

/// Runs when someone stops the alarm without marking it done.
struct StopFamilyAlarmIntent: LiveActivityIntent {
  static let title: LocalizedStringResource = "Stop family alarm"
  static let isDiscoverable = false

  @Parameter(title: "Alarm") var payload: String

  init() {}
  init(payload: String) { self.payload = payload }

  func perform() async throws -> some IntentResult {
    var alarm = try JSONDecoder().decode(FamilyAlarm.self, from: Data(payload.utf8))
    FamilyAlarmLog.add("stopped", alarm)
    if let seconds = alarm.reringSeconds {
      alarm.id = UUID()
      alarm.ringAt = Date.now.addingTimeInterval(TimeInterval(seconds)).timeIntervalSince1970 * 1000
      try await FamilyAlarmScheduler.schedule(alarm)
    }
    return .result()
  }
}

struct DoneFamilyAlarmIntent: LiveActivityIntent {
  static let title: LocalizedStringResource = "Mark family alarm done"
  static let isDiscoverable = false

  @Parameter(title: "Alarm") var payload: String

  init() {}
  init(payload: String) { self.payload = payload }

  func perform() async throws -> some IntentResult {
    let alarm = try JSONDecoder().decode(FamilyAlarm.self, from: Data(payload.utf8))
    try? AlarmManager.shared.stop(id: alarm.id)
    FamilyAlarmLog.add("done", alarm)
    return .result()
  }
}

/// What happened to each alarm, kept in the App Group so the app can show what the extension did.
enum FamilyAlarmLog {
  private static let key = "events"
  private static let maxEvents = 200

  private static var defaults: UserDefaults? {
    // The extension's bundle id is the app's plus a suffix. The App Group is named after the app.
    guard let bundleId = Bundle.main.bundleIdentifier else { return nil }
    let appId = bundleId.replacingOccurrences(of: ".notification-service", with: "")
    return UserDefaults(suiteName: "group.\(appId)")
  }

  static func add(_ event: String, _ alarm: FamilyAlarm?, detail: String? = nil) {
    var entry: [String: Any] = ["at": Date.now.timeIntervalSince1970 * 1000, "event": event]
    entry["alarmId"] = alarm?.id.uuidString
    entry["title"] = alarm?.title
    entry["detail"] = detail
    let events = [entry] + (defaults?.array(forKey: key) as? [[String: Any]] ?? [])
    defaults?.set(Array(events.prefix(maxEvents)), forKey: key)
  }

  /// Newest first, as a JSON array.
  static func json() throws -> String {
    let events = defaults?.array(forKey: key) ?? []
    return String(decoding: try JSONSerialization.data(withJSONObject: events), as: UTF8.self)
  }

  static func clear() {
    defaults?.removeObject(forKey: key)
  }
}

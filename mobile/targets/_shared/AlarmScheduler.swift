import ActivityKit
import AlarmKit
import AppIntents
import Foundation
import SwiftUI

@available(iOS 26.0, *)
struct FamilyAlarmMetadata: AlarmMetadata {
  var from: String?
}

/// Puts the family's alarms on this phone and takes them off.
@available(iOS 26.0, *)
enum AlarmScheduler {
  private static let blue = Color(red: 0x15 / 255, green: 0x65 / 255, blue: 0xE0 / 255)

  /// Takes in one alarm from the server, by push or because the app asked.
  static func apply(_ alarm: FamilyAlarm) async {
    if !AlarmStore.hasSeen(alarm) {
      cancel(alarm.id)
      if alarm.action == .set {
        do {
          try await schedule(alarm)
        } catch {
          AlarmStore.addReport(.failed, alarm)
          return
        }
      }
      AlarmStore.see(alarm)
    }
    AlarmStore.addReport(alarm.action == .set ? .set : .cleared, alarm)
  }

  /// Takes in the whole list, and drops what is not on it. Only for the app: the extension can't
  /// trust what AlarmKit tells it.
  static func sync(_ alarms: [FamilyAlarm]) async {
    let listed = Set(alarms.map(\.id))
    let onPhone = (try? AlarmManager.shared.alarms).map { Set($0.map(\.id)) }
    for held in AlarmStore.all() {
      let id = held.alarm.id
      let isLost = onPhone.map { !$0.contains(held.kitId) } ?? false
      if !listed.contains(id) || (isLost && held.alarm.ringDate > .now) {
        cancel(id)
        // Seen before, but it has to be set again if the list has it.
        AlarmStore.unsee(id)
      }
    }
    for alarm in alarms { await apply(alarm) }

    // Left over from before the app was deleted and installed again.
    let known = Set(AlarmStore.all().map(\.kitId))
    for id in (onPhone ?? []).subtracting(known) { stop(id) }
  }

  /// Signed out.
  static func clear() async {
    await sync([])
    AlarmStore.forget()
  }

  /// Do not check `AlarmManager.authorizationState` first: inside the extension it can read
  /// "not determined" even when the person has allowed alarms. Scheduling throws if it is not allowed.
  static func schedule(_ alarm: FamilyAlarm) async throws {
    let done = AlarmButton(
      text: "\(alarm.labels.done)", textColor: .white, systemImageName: "checkmark.circle")
    let alert: AlarmPresentation.Alert
    if #available(iOS 26.1, *) {
      // iOS draws its own stop button.
      alert = AlarmPresentation.Alert(
        title: "\(alarm.title)",
        secondaryButton: done,
        secondaryButtonBehavior: .custom
      )
    } else {
      alert = AlarmPresentation.Alert(
        title: "\(alarm.title)",
        stopButton: AlarmButton(
          text: "\(alarm.labels.stop)", textColor: .white, systemImageName: "stop.circle"),
        secondaryButton: done,
        secondaryButtonBehavior: .custom
      )
    }

    let payload = String(decoding: try JSONEncoder().encode(alarm), as: UTF8.self)
    let kitId = UUID()
    AlarmStore.hold(alarm, kitId: kitId)
    do {
      _ = try await AlarmManager.shared.schedule(
        id: kitId,
        configuration: .alarm(
          // An alarm that arrives late still rings, straight away.
          schedule: .fixed(max(alarm.ringDate, .now.addingTimeInterval(2))),
          attributes: AlarmAttributes(
            presentation: AlarmPresentation(alert: alert),
            metadata: FamilyAlarmMetadata(from: alarm.from),
            tintColor: blue
          ),
          stopIntent: StopFamilyAlarmIntent(payload: payload),
          secondaryIntent: DoneFamilyAlarmIntent(payload: payload)
        )
      )
    } catch {
      AlarmStore.drop(alarm.id)
      throw error
    }
  }

  static func cancel(_ id: UUID) {
    guard let held = AlarmStore.get(id) else { return }
    stop(held.kitId)
    AlarmStore.drop(id)
  }

  /// `cancel` is for one that still has to ring, `stop` for one that is ringing.
  private static func stop(_ kitId: UUID) {
    try? AlarmManager.shared.cancel(id: kitId)
    try? AlarmManager.shared.stop(id: kitId)
  }
}

/// Runs when someone stops the alarm without marking it done.
@available(iOS 26.0, *)
struct StopFamilyAlarmIntent: LiveActivityIntent {
  static let title: LocalizedStringResource = "Stop alarm"
  static let isDiscoverable = false

  @Parameter(title: "Alarm") var payload: String

  init() {}
  init(payload: String) { self.payload = payload }

  func perform() async throws -> some IntentResult {
    let alarm = try FamilyAlarm(json: Data(payload.utf8))
    AlarmStore.drop(alarm.id)
    if let next = alarm.next() { try? await AlarmScheduler.schedule(next) }
    AlarmStore.addReport(.rang, alarm, at: min(alarm.ringDate, .now))
    AlarmStore.addReport(.stopped, alarm)
    await Reports.send()
    return .result()
  }
}

@available(iOS 26.0, *)
struct DoneFamilyAlarmIntent: LiveActivityIntent {
  static let title: LocalizedStringResource = "Mark alarm done"
  static let isDiscoverable = false

  @Parameter(title: "Alarm") var payload: String

  init() {}
  init(payload: String) { self.payload = payload }

  func perform() async throws -> some IntentResult {
    let alarm = try FamilyAlarm(json: Data(payload.utf8))
    AlarmScheduler.cancel(alarm.id)
    AlarmStore.addReport(.rang, alarm, at: min(alarm.ringDate, .now))
    AlarmStore.addReport(.done, alarm)
    await Reports.send()
    return .result()
  }
}

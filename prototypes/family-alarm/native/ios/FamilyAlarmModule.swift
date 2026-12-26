import AlarmKit
public import ExpoModulesCore

public final class FamilyAlarmModule: Module {
  public func definition() -> ModuleDefinition {
    Name("FamilyAlarm")

    AsyncFunction("getBlockers") { () -> [String] in
      switch AlarmManager.shared.authorizationState {
      case .authorized: return []
      case .denied: return ["Alarms are off for this app in Settings"]
      default: return ["Alarms are not allowed yet"]
      }
    }

    AsyncFunction("requestAlarmPermission") { () async throws in
      _ = try await AlarmManager.shared.requestAuthorization()
    }

    AsyncFunction("schedule") { (json: String) async throws in
      let object = try JSONSerialization.jsonObject(with: Data(json.utf8))
      try await FamilyAlarmScheduler.schedule(FamilyAlarm(jsonObject: object))
    }

    AsyncFunction("getEvents") { () throws -> String in
      try FamilyAlarmLog.json()
    }

    AsyncFunction("clearEvents") {
      FamilyAlarmLog.clear()
    }
  }
}

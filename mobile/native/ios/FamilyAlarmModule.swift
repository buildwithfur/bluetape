import AlarmKit
public import ExpoModulesCore
import UIKit

/// The same functions as the Kotlin module; see src/familyAlarm.ts.
public final class FamilyAlarmModule: Module {
  public func definition() -> ModuleDefinition {
    Name("FamilyAlarm")

    AsyncFunction("getPermissions") { () -> [String: Bool] in
      guard #available(iOS 26.0, *) else {
        return ["supported": false, "alarms": false, "fullScreen": true]
      }
      return [
        "supported": true,
        "alarms": AlarmManager.shared.authorizationState == .authorized,
        "fullScreen": true,
      ]
    }

    // iOS asks once. After a no, only Settings can turn it on.
    AsyncFunction("askAlarms") { () async throws in
      guard #available(iOS 26.0, *) else { return }
      switch AlarmManager.shared.authorizationState {
      case .authorized: return
      case .denied:
        await MainActor.run {
          if let url = URL(string: UIApplication.openSettingsURLString) {
            UIApplication.shared.open(url)
          }
        }
      default: _ = try await AlarmManager.shared.requestAuthorization()
      }
    }

    AsyncFunction("askFullScreen") {}

    AsyncFunction("connect") { (apiUrl: String) async -> String in
      let phone = await MainActor.run { UIDevice.current.identifierForVendor?.uuidString ?? "" }
      return AlarmStore.connect(apiUrl: apiUrl, phone: phone)
    }

    AsyncFunction("sync") { (json: String) async throws in
      guard #available(iOS 26.0, *) else { return }
      await AlarmScheduler.sync(try FamilyAlarm.list(json: Data(json.utf8)))
      await Reports.send()
    }

    AsyncFunction("clear") { () async in
      if #available(iOS 26.0, *) {
        await AlarmScheduler.clear()
      } else {
        AlarmStore.forget()
      }
    }
  }
}

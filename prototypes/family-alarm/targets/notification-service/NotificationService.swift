import UserNotifications

/// Runs for every push with "mutable-content": 1, even when the app is closed, and sets the alarm.
final class NotificationService: UNNotificationServiceExtension {
  private let lock = NSLock()
  private var contentHandler: ((UNNotificationContent) -> Void)?
  private var content = UNMutableNotificationContent()

  override func didReceive(
    _ request: UNNotificationRequest,
    withContentHandler contentHandler: @escaping (UNNotificationContent) -> Void
  ) {
    self.contentHandler = contentHandler
    if let copy = request.content.mutableCopy() as? UNMutableNotificationContent { content = copy }

    guard let payload = request.content.userInfo["alarm"] else {
      deliver(subtitle: nil)
      return
    }

    Task {
      do {
        let alarm = try FamilyAlarm(jsonObject: payload)
        FamilyAlarmLog.add("push_received", alarm)
        try await FamilyAlarmScheduler.schedule(alarm)
        deliver(subtitle: "Alarm set for \(alarm.ringDate.formatted(date: .omitted, time: .shortened))")
      } catch {
        FamilyAlarmLog.add("push_failed", nil, detail: String(describing: error))
        deliver(subtitle: "The alarm could not be set. Open Bluetape to check.")
      }
    }
  }

  /// iOS allows about 30 seconds.
  override func serviceExtensionTimeWillExpire() {
    FamilyAlarmLog.add("push_timed_out", nil)
    deliver(subtitle: "The alarm could not be set in time. Open Bluetape to check.")
  }

  private func deliver(subtitle: String?) {
    lock.lock()
    let handler = contentHandler
    contentHandler = nil
    lock.unlock()
    guard let handler else { return }
    if let subtitle { content.subtitle = subtitle }
    handler(content)
  }
}

import UserNotifications

/// Runs for every push with "mutable-content": 1, even when the app is closed, and sets the alarm.
/// The server writes the words, so they stay as they came.
final class NotificationService: UNNotificationServiceExtension {
  private let lock = NSLock()
  private var contentHandler: ((UNNotificationContent) -> Void)?
  private var content = UNNotificationContent()

  override func didReceive(
    _ request: UNNotificationRequest,
    withContentHandler contentHandler: @escaping (UNNotificationContent) -> Void
  ) {
    self.contentHandler = contentHandler
    content = request.content

    guard let payload = request.content.userInfo["alarm"],
      let json = try? JSONSerialization.data(withJSONObject: payload),
      let alarm = try? FamilyAlarm(json: json)
    else { return deliver() }

    Task {
      await AlarmScheduler.apply(alarm)
      await Reports.send()
      deliver()
    }
  }

  /// iOS allows about 30 seconds.
  override func serviceExtensionTimeWillExpire() {
    deliver()
  }

  private func deliver() {
    lock.lock()
    let handler = contentHandler
    contentHandler = nil
    lock.unlock()
    handler?(content)
  }
}

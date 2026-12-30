import Foundation

// Everything in `_shared` is compiled into both the app and the notification service extension.

/// One alarm as the server sends it: `PhoneAlarm` in packages/core/src/contracts/alarms.ts.
/// The Kotlin side reads the same shape.
struct FamilyAlarm: Codable, Sendable {
  struct Again: Codable, Sendable {
    var seconds: Int
    /// Counts down on the phone.
    var times: Int
  }

  struct Labels: Codable, Sendable {
    var done: String
    var stop: String
  }

  enum Action: String, Codable, Sendable {
    case set, clear
  }

  let id: UUID
  /// Goes up with every change on the server.
  let revision: Int
  let action: Action
  let title: String
  let from: String?
  /// Milliseconds since 1970.
  var ringAt: Double
  /// Rings again after a stop that was not "done".
  var again: Again?
  let labels: Labels

  var ringDate: Date { Date(timeIntervalSince1970: ringAt / 1000) }

  /// The next ring after a stop, or nil when this was the last.
  func next() -> FamilyAlarm? {
    guard var again, again.times > 0 else { return nil }
    again.times -= 1
    var next = self
    next.again = again
    next.ringAt = (Date.now.timeIntervalSince1970 + Double(again.seconds)) * 1000
    return next
  }

  init(json: Data) throws {
    self = try JSONDecoder().decode(FamilyAlarm.self, from: json)
  }

  static func list(json: Data) throws -> [FamilyAlarm] {
    try JSONDecoder().decode([FamilyAlarm].self, from: json)
  }
}

/// What can happen to an alarm: `PhoneEventName` in the contract.
enum AlarmEvent: String, Codable, Sendable {
  case set, cleared, failed, rang, stopped, done
}

/// What the app and the extension both remember. Each thing has its own key, because the two can
/// write at the same moment.
enum AlarmStore {
  /// An alarm on this phone. AlarmKit needs a new id for each ring.
  struct Held: Codable, Sendable {
    let alarm: FamilyAlarm
    let kitId: UUID
  }

  struct Report: Codable, Sendable {
    let id: String
    let alarmId: String
    let revision: Int
    let event: AlarmEvent
    let at: Double
  }

  struct Server: Codable, Sendable {
    let apiUrl: String
    let key: String
    /// A backup put on another phone must not bring the key with it.
    let phone: String
  }

  private struct Seen: Codable {
    let revision: Int
    let ringAt: Double
  }

  private static let serverKey = "server"
  private static let held = "held."
  private static let seen = "seen."
  private static let report = "report."
  /// Long after the server has stopped sending an alarm.
  private static let forgetAfter: TimeInterval = 3 * 24 * 60 * 60

  private static var defaults: UserDefaults? {
    // The extension's bundle id is the app's plus a suffix. The App Group is named after the app.
    guard let bundleId = Bundle.main.bundleIdentifier else { return nil }
    let appId = bundleId.replacingOccurrences(of: ".notification-service", with: "")
    return UserDefaults(suiteName: "group.\(appId)")
  }

  private static func read<T: Decodable>(_ key: String) -> T? {
    defaults?.data(forKey: key).flatMap { try? JSONDecoder().decode(T.self, from: $0) }
  }

  private static func write(_ value: some Encodable, to key: String) {
    if let data = try? JSONEncoder().encode(value) { defaults?.set(data, forKey: key) }
  }

  private static func keys(_ prefix: String) -> [String] {
    (defaults?.dictionaryRepresentation().keys).map { $0.filter { $0.hasPrefix(prefix) } } ?? []
  }

  // MARK: The server

  static var server: Server? { read(serverKey) }

  /// Remembers where to report, and returns this phone's key. The first call makes it.
  static func connect(apiUrl: String, phone: String) -> String {
    let before = server
    if before?.phone != phone { forget() }
    let key = before?.phone == phone ? before!.key : UUID().uuidString + UUID().uuidString
    write(Server(apiUrl: apiUrl, key: key, phone: phone), to: serverKey)
    return key
  }

  /// Signed out: the next person gets a new key.
  static func forget() {
    for key in [serverKey] + keys(held) + keys(seen) + keys(report) {
      defaults?.removeObject(forKey: key)
    }
  }

  // MARK: Alarms

  static func hold(_ alarm: FamilyAlarm, kitId: UUID) {
    write(Held(alarm: alarm, kitId: kitId), to: held + alarm.id.uuidString)
  }

  static func drop(_ id: UUID) {
    defaults?.removeObject(forKey: held + id.uuidString)
  }

  static func get(_ id: UUID) -> Held? { read(held + id.uuidString) }

  static func all() -> [Held] { keys(held).compactMap { read($0) } }

  /// Whether this phone has had this revision already. Pushes can come twice, or out of order.
  static func hasSeen(_ alarm: FamilyAlarm) -> Bool {
    guard let before: Seen = read(seen + alarm.id.uuidString) else { return false }
    return before.revision >= alarm.revision
  }

  static func see(_ alarm: FamilyAlarm) {
    let old = Date.now.addingTimeInterval(-forgetAfter).timeIntervalSince1970 * 1000
    for key in keys(seen) {
      if let before: Seen = read(key), before.ringAt < old { defaults?.removeObject(forKey: key) }
    }
    write(Seen(revision: alarm.revision, ringAt: alarm.ringAt), to: seen + alarm.id.uuidString)
  }

  static func unsee(_ id: UUID) {
    defaults?.removeObject(forKey: seen + id.uuidString)
  }

  // MARK: Reports

  static func addReport(_ event: AlarmEvent, _ alarm: FamilyAlarm, at: Date = .now) {
    let entry = Report(
      id: UUID().uuidString,
      alarmId: alarm.id.uuidString,
      revision: alarm.revision,
      event: event,
      at: (at.timeIntervalSince1970 * 1000).rounded()
    )
    write(entry, to: report + entry.id)
  }

  static func reports() -> [Report] {
    keys(report).compactMap { read($0) }.sorted { $0.at < $1.at }
  }

  static func removeReports(_ sent: [Report]) {
    for entry in sent { defaults?.removeObject(forKey: report + entry.id) }
  }
}

/// Tells the server what happened to an alarm. What can't be sent now goes with the next one.
enum Reports {
  /// The contract takes this many at a time.
  private static let batch = 100

  static func send() async {
    guard let server = AlarmStore.server,
      let url = URL(string: "\(server.apiUrl)/api/v1/phone/events")
    else { return }

    while true {
      let reports = Array(AlarmStore.reports().prefix(batch))
      if reports.isEmpty { return }
      var request = URLRequest(url: url, timeoutInterval: 10)
      request.httpMethod = "POST"
      request.setValue("Phone \(server.key)", forHTTPHeaderField: "Authorization")
      request.setValue("application/json", forHTTPHeaderField: "Content-Type")
      request.httpBody = try? JSONEncoder().encode(["events": reports])
      guard let (_, response) = try? await URLSession.shared.data(for: request),
        let status = (response as? HTTPURLResponse)?.statusCode
      else { return }
      if status >= 500 || status == 408 || status == 429 { return }
      // Any other refusal would be the same next time: this phone was signed out.
      AlarmStore.removeReports(reports)
    }
  }
}

import Foundation

enum HealthSignal: String, CaseIterable {
    case restingHeartRate = "resting_heart_rate"
    case heartRate = "heart_rate"
    case hrv = "heart_rate_variability_sdnn"
    case sleepDuration = "sleep_duration"
    case sleepAwake = "sleep_awake_minutes"
    case sleepLight = "sleep_light_minutes"
    case sleepDeep = "sleep_deep_minutes"
    case sleepREM = "sleep_rem_minutes"
    case sleepUnclassified = "sleep_unclassified_minutes"
    case steps
    case activeMinutes = "active_minutes"
    case oxygen = "oxygen_saturation"
    case respiratoryRate = "respiratory_rate"
    case workoutHeartRate = "workout_heart_rate"
    case systolic = "blood_pressure_systolic"
    case diastolic = "blood_pressure_diastolic"
    case weight
    case bmi
    case skinTemperature = "skin_temperature_c"

    var isSleep: Bool {
        switch self {
        case .sleepDuration, .sleepAwake, .sleepLight, .sleepDeep, .sleepREM, .sleepUnclassified:
            return true
        default:
            return false
        }
    }

    var isPressure: Bool { self == .systolic || self == .diastolic }

    func supportsValue(_ value: Double) -> Bool {
        switch self {
        case .restingHeartRate, .heartRate, .workoutHeartRate: return (1...300).contains(value)
        case .hrv: return (0...1000).contains(value)
        case .sleepDuration: return (0...24).contains(value)
        case .sleepAwake, .sleepLight, .sleepDeep, .sleepREM, .sleepUnclassified, .activeMinutes:
            return (0...1440).contains(value)
        case .steps: return (0...100000).contains(value) && value.rounded() == value
        case .oxygen: return (0...100).contains(value)
        case .respiratoryRate: return (1...150).contains(value)
        case .systolic, .diastolic: return (1...400).contains(value)
        case .weight: return (50...1000).contains(value)
        case .bmi: return (5...150).contains(value)
        case .skinTemperature: return (15...50).contains(value)
        }
    }
}

enum HealthBridgePolicy {
    static let hostname = "deploy-preview-304--revitalizedacademy.netlify.app"
    static let provider = "apple_health"
    static let version = 1
    static let maximumDays = 30

    static func permits(scheme: String, host: String, port: Int?) -> Bool {
        scheme == "https" && host.lowercased() == hostname && (port == nil || port == 0 || port == 443)
    }

    static func permits(_ url: URL?) -> Bool {
        guard let url, let scheme = url.scheme, let host = url.host, url.user == nil, url.password == nil else {
            return false
        }
        return permits(scheme: scheme, host: host, port: url.port)
    }

    static func requested(_ input: [String]) -> Set<HealthSignal> {
        Set(input.compactMap(HealthSignal.init(rawValue:)))
    }

    static func boundedStart(_ isoDate: String, now: Date, calendar: Calendar) -> Date? {
        guard let requested = date(from: isoDate), requested < now,
              let cutoff = calendar.date(byAdding: .day, value: -maximumDays, to: now)
        else { return nil }
        return max(requested, cutoff)
    }

    static func date(from input: String) -> Date? {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions.insert(.withFractionalSeconds)
        if let parsed = formatter.date(from: input) { return parsed }
        formatter.formatOptions.remove(.withFractionalSeconds)
        return formatter.date(from: input)
    }

    static func iso(_ date: Date) -> String {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions.insert(.withFractionalSeconds)
        return formatter.string(from: date)
    }

    private static func normalize(_ value: String?) -> String {
        (value ?? "").lowercased().filter { $0.isASCII && ($0.isLetter || $0.isNumber) }
    }

    static func isWatchOrRing(_ value: String?) -> Bool {
        let description = normalize(value)
        return description.contains("watch") || description.contains("ring")
    }

    static func isSmartScale(manufacturer: String?, device: String?, model: String?,
                             sourceProduct: String?, manuallyEntered: Bool) -> Bool {
        guard !manuallyEntered, !isWatchOrRing(sourceProduct),
              !isWatchOrRing(device), !isWatchOrRing(model) else { return false }
        let labels = [device, model].map { normalize($0?.replacingOccurrences(of: "+", with: " plus")) }
        let knownModels: Set<String>
        switch normalize(manufacturer) {
        case "withings":
            knownModels = ["body", "bodyplus", "bodycardio", "bodycomp", "bodysmart", "bodyscan",
                           "smartbodyanalyzer", "wbs01", "wbs04", "wbs05", "wbs06", "wbs08", "wbs12", "wbs13"]
        case "garmin", "garminltd": knownModels = ["index", "indexsmartscale", "indexs2", "indexs2smartscale"]
        case "fitbit", "fitbitinc": knownModels = ["aria", "aria2", "ariaair"]
        case "qardio", "qardioinc": knownModels = ["qardiobase", "qardiobase2", "qardiobasex"]
        default: return false
        }
        return labels.contains(where: knownModels.contains)
    }

    /// The system Health app can store handwritten BP and readings from unsupported sources.
    /// A device description that matches a documented cuff is required for a sync payload.
    static func cuffVendor(manufacturer: String?, device: String?, model: String?,
                           sourceProduct: String?, manuallyEntered: Bool) -> String? {
        let maker = normalize(manufacturer)
        let description = [normalize(device), normalize(model)]
        let source = normalize(sourceProduct)
        guard !manuallyEntered, !maker.isEmpty, !source.hasPrefix("watch"),
              !description.contains(where: { $0.contains("watch") || $0.contains("ring") }) else { return nil }

        func identifiable(_ terms: [String]) -> Bool {
            description.contains { candidate in terms.contains { candidate.contains($0) } }
        }

        if maker.contains("omron") && identifiable(["hem7", "hem6", "bp5", "bp7", "evolv", "bloodpressuremonitor"]) { return "omron" }
        if maker.contains("withings") && identifiable(["bpmconnect", "bpmcore", "bpmvision", "wirelessbloodpressuremonitor"]) { return "withings" }
        if maker.contains("qardio") && identifiable(["qardioarm"]) { return "qardio" }
        if maker.contains("ihealth") && identifiable(["kn550", "bp3", "bp5", "ihealthclear", "bloodpressuremonitor"]) { return "ihealth" }
        if maker.contains("beurer") && identifiable(["bm5", "bm6", "bm7", "bm8", "bloodpressuremonitor"]) { return "beurer" }
        if maker.contains("welchallyn") && identifiable(["1700", "1500", "homebloodpressure"]) { return "welch_allyn" }
        return nil
    }

    /// A night's sleep can contain overlapping samples imported by multiple applications.
    /// The duration is the union of asleep intervals, and stage rows remain distinct.
    static func mergedSeconds(_ ranges: [DateInterval]) -> TimeInterval {
        let intervals = ranges.sorted { $0.start < $1.start }
        guard var current = intervals.first else { return 0 }
        var duration: TimeInterval = 0
        for interval in intervals.dropFirst() {
            if interval.start <= current.end {
                current = DateInterval(start: current.start, end: max(current.end, interval.end))
            } else {
                duration += current.duration
                current = interval
            }
        }
        return duration + current.duration
    }
}

import Foundation
import HealthKit

struct HealthReading {
    let signal: HealthSignal
    let identifier: String
    let value: Double
    let unit: String
    let start: Date
    let end: Date?
    var metadata: [String: String] = [:]

    var json: [String: Any] {
        var output: [String: Any] = [
            "metric_key": signal.rawValue, "external_record_id": identifier,
            "value_numeric": value, "unit": unit, "observed_at": HealthBridgePolicy.iso(start)
        ]
        if let end, end > start { output["observed_end_at"] = HealthBridgePolicy.iso(end) }
        if !metadata.isEmpty { output["metadata"] = metadata }
        return output
    }
}

enum HealthKitReaderError: LocalizedError {
    case unavailable, invalidSignals, invalidPeriod
    var errorDescription: String? {
        switch self {
        case .unavailable: return "Apple Health is unavailable on this device."
        case .invalidSignals: return "Choose supported Apple Health readings."
        case .invalidPeriod: return "Choose a recent Apple Health sync period."
        }
    }
}

@MainActor
final class HealthKitReader {
    private let store = HKHealthStore()
    private var requestedThisSession = false

    private struct Metric {
        let identifier: HKQuantityTypeIdentifier
        let unit: HKUnit
        let outputUnit: String
        var multiplier: Double = 1
    }

    private let bpm = HKUnit.count().unitDivided(by: .minute())

    var available: Bool { HKHealthStore.isHealthDataAvailable() }

    func status() -> [String: Any] {
        [
            "provider": HealthBridgePolicy.provider,
            "available": available,
            "supported": available ? HealthSignal.allCases.map(\.rawValue) : [],
            // HealthKit intentionally withholds the member's read-grant decision.
            "permissionStatus": requestedThisSession ? "requested" : "unknown"
        ]
    }

    private func metric(for signal: HealthSignal) -> Metric? {
        switch signal {
        case .restingHeartRate: return Metric(identifier: .restingHeartRate, unit: bpm, outputUnit: "bpm")
        case .heartRate, .workoutHeartRate: return Metric(identifier: .heartRate, unit: bpm, outputUnit: "bpm")
        case .hrv: return Metric(identifier: .heartRateVariabilitySDNN, unit: .secondUnit(with: .milli), outputUnit: "ms")
        case .steps: return Metric(identifier: .stepCount, unit: .count(), outputUnit: "steps")
        case .activeMinutes: return Metric(identifier: .appleExerciseTime, unit: .minute(), outputUnit: "min")
        case .oxygen: return Metric(identifier: .oxygenSaturation, unit: .percent(), outputUnit: "%", multiplier: 100)
        case .respiratoryRate: return Metric(identifier: .respiratoryRate, unit: bpm, outputUnit: "breaths/min")
        case .systolic: return Metric(identifier: .bloodPressureSystolic, unit: .millimeterOfMercury(), outputUnit: "mmHg")
        case .diastolic: return Metric(identifier: .bloodPressureDiastolic, unit: .millimeterOfMercury(), outputUnit: "mmHg")
        case .weight: return Metric(identifier: .bodyMass, unit: .pound(), outputUnit: "lb")
        case .bmi: return Metric(identifier: .bodyMassIndex, unit: .count(), outputUnit: "kg/m²")
        case .skinTemperature: return Metric(identifier: .appleSleepingWristTemperature, unit: .degreeCelsius(), outputUnit: "°C")
        default: return nil
        }
    }

    private func readTypes(for signals: Set<HealthSignal>) -> Set<HKObjectType> {
        var types = Set<HKObjectType>()
        for signal in signals {
            if let metric = metric(for: signal), let type = HKObjectType.quantityType(forIdentifier: metric.identifier) {
                types.insert(type)
            }
            if signal.isSleep, let type = HKObjectType.categoryType(forIdentifier: .sleepAnalysis) {
                types.insert(type)
            }
            if signal == .workoutHeartRate {
                types.insert(HKObjectType.workoutType())
            }
        }
        if signals.contains(.systolic) && signals.contains(.diastolic),
           let type = HKObjectType.correlationType(forIdentifier: .bloodPressure) {
            types.insert(type)
        }
        return types
    }

    func requestPermissions(_ input: [String]) async throws -> [String: Any] {
        guard available else { throw HealthKitReaderError.unavailable }
        let requested = HealthBridgePolicy.requested(input)
        let types = readTypes(for: requested)
        guard !types.isEmpty else { throw HealthKitReaderError.invalidSignals }
        try await store.requestAuthorization(toShare: [], read: types)
        requestedThisSession = true
        return status()
    }

    func read(_ input: [String], since: String) async throws -> [String: Any] {
        guard available else { throw HealthKitReaderError.unavailable }
        let requested = HealthBridgePolicy.requested(input)
        guard !requested.isEmpty else { throw HealthKitReaderError.invalidSignals }
        let now = Date()
        let calendar = Calendar.current
        guard let start = HealthBridgePolicy.boundedStart(since, now: now, calendar: calendar)
        else { throw HealthKitReaderError.invalidPeriod }

        let predicate = HKQuery.predicateForSamples(withStart: start, end: now, options: [.strictStartDate, .strictEndDate])
        var readings: [HealthReading] = []

        for signal in HealthSignal.allCases where requested.contains(signal) && !signal.isSleep && !signal.isPressure {
            do {
                switch signal {
                case .steps, .activeMinutes:
                    readings += try await dailyCounts(signal, from: start, until: now, calendar: calendar)
                case .workoutHeartRate:
                    readings += try await workoutRates(predicate)
                default:
                    readings += try await quantityReadings(signal, predicate: predicate)
                }
            } catch let error as HKError where [.errorAuthorizationDenied, .errorAuthorizationNotDetermined, .errorNoData].contains(error.code) {
                // Other selected and permitted metrics can still be imported.
                continue
            }
        }

        if requested.contains(where: \.isSleep) {
            do {
                readings += try await sleepReadings(requested, predicate: predicate, calendar: calendar)
            } catch let error as HKError where [.errorAuthorizationDenied, .errorAuthorizationNotDetermined, .errorNoData].contains(error.code) {
                // HealthKit reports no data similarly for an empty store and a read denial.
            }
        }

        if requested.contains(.systolic) && requested.contains(.diastolic) {
            do {
                readings += try await cuffReadings(predicate)
            } catch let error as HKError where [.errorAuthorizationDenied, .errorAuthorizationNotDetermined, .errorNoData].contains(error.code) {
                // The optional cuff reading is unavailable.
            }
        }

        let pressure = readings.filter { $0.signal.isPressure }
        var seen = Set<String>()
        let standard = readings.filter { !$0.signal.isPressure && $0.signal.supportsValue($0.value) }
            .sorted { $0.start > $1.start }
            .filter { seen.insert($0.signal.rawValue + ":" + $0.identifier).inserted }
        let safeBatch = pressure + standard.prefix(max(0, 500 - pressure.count))
        let present = Set(safeBatch.map(\.signal))
        return [
            "provider": HealthBridgePolicy.provider,
            "records": safeBatch.sorted { $0.start > $1.start }.map(\.json),
            "truncated": standard.count + pressure.count > safeBatch.count ||
                readings.filter { $0.signal == .workoutHeartRate }.count == 170,
            "unavailable": input.filter { raw in
                guard let signal = HealthSignal(rawValue: raw) else { return true }
                return !present.contains(signal)
            }
        ]
    }

    private func samples(_ type: HKSampleType, predicate: NSPredicate, limit: Int) async throws -> [HKSample] {
        try await withCheckedThrowingContinuation { continuation in
            let query = HKSampleQuery(sampleType: type, predicate: predicate, limit: limit,
                                      sortDescriptors: [NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: false)]) { _, samples, error in
                if let error { continuation.resume(throwing: error) }
                else { continuation.resume(returning: samples ?? []) }
            }
            store.execute(query)
        }
    }

    private func quantityReadings(_ signal: HealthSignal, predicate: NSPredicate) async throws -> [HealthReading] {
        guard let metric = metric(for: signal), let type = HKObjectType.quantityType(forIdentifier: metric.identifier) else { return [] }
        return try await samples(type, predicate: predicate, limit: 35).compactMap { sample in
            guard let sample = sample as? HKQuantitySample, !wasEntered(sample) else { return nil }
            if signal == .weight {
                guard let device = sample.device, HealthBridgePolicy.isSmartScale(
                    manufacturer: device.manufacturer, device: device.name, model: device.model,
                    sourceProduct: sample.sourceRevision.productType, manuallyEntered: false
                ) else { return nil }
            }
            let value = sample.quantity.doubleValue(for: metric.unit) * metric.multiplier
            guard value.isFinite && value >= 0 else { return nil }
            return HealthReading(signal: signal, identifier: sample.uuid.uuidString, value: value,
                                 unit: metric.outputUnit, start: sample.startDate, end: sample.endDate)
        }
    }

    private func dailyCounts(_ signal: HealthSignal, from start: Date, until now: Date,
                             calendar: Calendar) async throws -> [HealthReading] {
        guard let metric = metric(for: signal), let type = HKObjectType.quantityType(forIdentifier: metric.identifier)
        else { return [] }
        let selectedDay = calendar.startOfDay(for: start)
        let firstDay = selectedDay < start ? calendar.date(byAdding: .day, value: 1, to: selectedDay) ?? selectedDay : selectedDay
        let today = calendar.startOfDay(for: now)
        guard firstDay < now else { return [] }
        let predicate = HKQuery.predicateForSamples(withStart: firstDay, end: now, options: [.strictStartDate, .strictEndDate])
        let collection: HKStatisticsCollection? = try await withCheckedThrowingContinuation { continuation in
            let query = HKStatisticsCollectionQuery(quantityType: type, quantitySamplePredicate: predicate,
                                                    options: .cumulativeSum, anchorDate: today, intervalComponents: DateComponents(day: 1))
            query.initialResultsHandler = { _, result, error in
                if let error { continuation.resume(throwing: error) }
                else { continuation.resume(returning: result) }
            }
            store.execute(query)
        }
        var readings: [HealthReading] = []
        // The same date identifier lets staging refresh today's partial total.
        collection?.enumerateStatistics(from: firstDay, to: now) { stats, _ in
            guard stats.startDate <= today, let sum = stats.sumQuantity() else { return }
            let value = sum.doubleValue(for: metric.unit)
            guard value.isFinite && value >= 0 else { return }
            let identifier = "\(signal.rawValue):\(HealthBridgePolicy.iso(stats.startDate))"
            readings.append(HealthReading(signal: signal, identifier: identifier, value: value.rounded(),
                                          unit: metric.outputUnit, start: stats.startDate, end: min(stats.endDate, now)))
        }
        return readings
    }

    private func workoutRates(_ predicate: NSPredicate) async throws -> [HealthReading] {
        guard let type = HKObjectType.quantityType(forIdentifier: .heartRate) else { return [] }
        let workouts = try await samples(HKObjectType.workoutType(), predicate: predicate, limit: 15)
        var readings: [HealthReading] = []
        for sample in workouts {
            guard let workout = sample as? HKWorkout else { continue }
            let associated = HKQuery.predicateForObjects(from: workout)
            let points = try await samples(type, predicate: associated, limit: 150)
            for point in points {
                guard let point = point as? HKQuantitySample, !wasEntered(point) else { continue }
                let value = point.quantity.doubleValue(for: bpm)
                guard value.isFinite && value > 0 else { continue }
                readings.append(HealthReading(signal: .workoutHeartRate, identifier: point.uuid.uuidString,
                                              value: value, unit: "bpm", start: point.startDate, end: point.endDate,
                                              metadata: ["sample_kind": "workout_heart_rate"]))
            }
        }
        return Array(readings.sorted { $0.start > $1.start }.prefix(170))
    }

    private func sleepReadings(_ requested: Set<HealthSignal>, predicate: NSPredicate,
                               calendar: Calendar) async throws -> [HealthReading] {
        guard let type = HKObjectType.categoryType(forIdentifier: .sleepAnalysis) else { return [] }
        let samples = try await samples(type, predicate: predicate, limit: 1400)
        let stages: [Int: HealthSignal] = [
            HKCategoryValueSleepAnalysis.awake.rawValue: .sleepAwake,
            HKCategoryValueSleepAnalysis.asleepCore.rawValue: .sleepLight,
            HKCategoryValueSleepAnalysis.asleepDeep.rawValue: .sleepDeep,
            HKCategoryValueSleepAnalysis.asleepREM.rawValue: .sleepREM,
            HKCategoryValueSleepAnalysis.asleepUnspecified.rawValue: .sleepUnclassified
        ]
        let sleep = samples.compactMap { $0 as? HKCategorySample }
            .filter { !wasEntered($0) && stages[$0.value] != nil && $0.endDate > $0.startDate }
        // Noon-to-noon keeps the common overnight sleep period under the day the member woke up.
        let days = Dictionary(grouping: sleep) { sample in
            let day = calendar.startOfDay(for: sample.endDate)
            return calendar.component(.hour, from: sample.endDate) >= 12
                ? calendar.date(byAdding: .day, value: 1, to: day) ?? day
                : day
        }
        return days.sorted { $0.key > $1.key }.flatMap { day, samples -> [HealthReading] in
            let declaredSources = Dictionary(grouping: samples) { $0.sourceRevision.source.bundleIdentifier }
            let sources = declaredSources.keys.sorted()
            guard let source = sources.max(by: { a, b in
                let left = declaredSources[a, default: []].filter { $0.value != HKCategoryValueSleepAnalysis.awake.rawValue }
                let right = declaredSources[b, default: []].filter { $0.value != HKCategoryValueSleepAnalysis.awake.rawValue }
                let leftSeconds = HealthBridgePolicy.mergedSeconds(left.map { DateInterval(start: $0.startDate, end: $0.endDate) })
                let rightSeconds = HealthBridgePolicy.mergedSeconds(right.map { DateInterval(start: $0.startDate, end: $0.endDate) })
                if leftSeconds == rightSeconds {
                    return left.filter { $0.value != HKCategoryValueSleepAnalysis.asleepUnspecified.rawValue }.count <
                        right.filter { $0.value != HKCategoryValueSleepAnalysis.asleepUnspecified.rawValue }.count
                }
                return leftSeconds < rightSeconds
            }), let reported = declaredSources[source] else { return [] }
            let observed = reported.map(\.endDate).max() ?? day
            return HealthSignal.allCases.filter { requested.contains($0) && $0.isSleep }.compactMap { signal in
                let rows = reported.filter {
                    signal == .sleepDuration ? stages[$0.value] != .sleepAwake : stages[$0.value] == signal
                }
                guard !rows.isEmpty else { return nil }
                let duration = HealthBridgePolicy.mergedSeconds(rows.map { DateInterval(start: $0.startDate, end: $0.endDate) })
                let value = duration / (signal == .sleepDuration ? 3600 : 60)
                return HealthReading(signal: signal, identifier: "\(signal.rawValue):\(HealthBridgePolicy.iso(day))",
                                     value: value, unit: signal == .sleepDuration ? "hours" : "min",
                                     start: observed, end: nil)
            }
        }
    }

    private func cuffReadings(_ predicate: NSPredicate) async throws -> [HealthReading] {
        guard let type = HKObjectType.correlationType(forIdentifier: .bloodPressure),
              let high = HKObjectType.quantityType(forIdentifier: .bloodPressureSystolic),
              let low = HKObjectType.quantityType(forIdentifier: .bloodPressureDiastolic) else { return [] }
        let samples = try await samples(type, predicate: predicate, limit: 60)
        return samples.flatMap { sample -> [HealthReading] in
            guard let sample = sample as? HKCorrelation,
                  let systolic = sample.objects(for: high).first as? HKQuantitySample,
                  let diastolic = sample.objects(for: low).first as? HKQuantitySample else { return [] }
            let components: [HKSample] = [sample, systolic, diastolic]
            let manuallyEntered = components.contains(where: wasEntered)
            let looksLikeWatch = components.contains {
                HealthBridgePolicy.isWatchOrRing($0.sourceRevision.productType) ||
                HealthBridgePolicy.isWatchOrRing($0.device?.name) ||
                HealthBridgePolicy.isWatchOrRing($0.device?.model)
            }
            let devices = components.compactMap(\.device)
            guard !manuallyEntered, !looksLikeWatch,
                  let vendor = devices.compactMap({
                      HealthBridgePolicy.cuffVendor(manufacturer: $0.manufacturer, device: $0.name, model: $0.model,
                                                   sourceProduct: sample.sourceRevision.productType, manuallyEntered: false)
                  }).first else { return [] }
            let a = systolic.quantity.doubleValue(for: .millimeterOfMercury())
            let b = diastolic.quantity.doubleValue(for: .millimeterOfMercury())
            guard HealthSignal.systolic.supportsValue(a), HealthSignal.diastolic.supportsValue(b), a > b else { return [] }
            let metadata = ["source_kind": "cuff", "cuff_vendor": vendor]
            return [
                HealthReading(signal: .systolic, identifier: sample.uuid.uuidString, value: a, unit: "mmHg",
                              start: sample.startDate, end: nil, metadata: metadata),
                HealthReading(signal: .diastolic, identifier: sample.uuid.uuidString, value: b, unit: "mmHg",
                              start: sample.startDate, end: nil, metadata: metadata)
            ]
        }
    }

    private func wasEntered(_ sample: HKSample) -> Bool {
        sample.metadata?[HKMetadataKeyWasUserEntered] as? Bool == true
    }
}

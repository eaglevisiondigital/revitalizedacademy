import Foundation
import XCTest
@testable import HealthBridgePolicy

final class HealthBridgePolicyTests: XCTestCase {
    func testOnlyExactHTTPSPreviewOriginCanReceiveData() {
        let hostname = HealthBridgePolicy.hostname
        XCTAssertTrue(HealthBridgePolicy.permits(URL(string: "https://\(hostname):443/member/app/")))
        XCTAssertFalse(HealthBridgePolicy.permits(URL(string: "https://\(hostname).example.invalid/")))
        XCTAssertFalse(HealthBridgePolicy.permits(URL(string: "https://\(hostname):8080/")))
        XCTAssertFalse(HealthBridgePolicy.permits(URL(string: "http://\(hostname)/")))
        XCTAssertFalse(HealthBridgePolicy.permits(URL(string: "https://\(hostname)@example.invalid/")))
        XCTAssertFalse(HealthBridgePolicy.permits(URL(string: "https://revitalizedacademy.com/")))
    }

    func testCuffProvenanceRequiresRecognizedHardwareAndRejectsWatchAndManual() {
        func source(_ vendor: String?, _ model: String?, product: String? = nil, manual: Bool = false) -> String? {
            HealthBridgePolicy.cuffVendor(manufacturer: vendor, device: nil, model: model,
                                         sourceProduct: product, manuallyEntered: manual)
        }
        XCTAssertEqual(source("OMRON Healthcare", "HEM-7361T"), "omron")
        XCTAssertEqual(source("Withings", "BPM Connect"), "withings")
        XCTAssertNil(source("Withings", "ScanWatch"))
        XCTAssertNil(source("OMRON", "HEM-7361T", product: "Watch7,5"))
        XCTAssertNil(source("OMRON", "HEM-7361T", manual: true))
        XCTAssertNil(source("Unknown", "Blood pressure monitor"))
        XCTAssertNil(source("Beurer", nil))
    }

    func testScaleProvenanceRequiresKnownHardwareAndRejectsManualEntries() {
        func scale(_ manufacturer: String?, _ model: String?, product: String? = nil, manual: Bool = false) -> Bool {
            HealthBridgePolicy.isSmartScale(manufacturer: manufacturer, device: nil, model: model,
                                            sourceProduct: product, manuallyEntered: manual)
        }
        XCTAssertTrue(scale("Withings", "Body+"))
        XCTAssertTrue(scale("Garmin", "Index S2"))
        XCTAssertFalse(scale("Withings", "Body+", manual: true))
        XCTAssertFalse(scale("Garmin", "Index S2", product: "Watch7,5"))
        XCTAssertFalse(scale("Withings", "ScanWatch"))
        XCTAssertFalse(scale("Unknown", "Body+"))
        XCTAssertFalse(scale("Fitbit", nil))
    }

    func testRecentWindowAndSelectiveSignals() {
        let now = HealthBridgePolicy.date(from: "2026-12-10T12:00:00.000Z")!
        let expected = HealthBridgePolicy.date(from: "2026-11-10T12:00:00Z")!
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(secondsFromGMT: 0)!
        XCTAssertEqual(HealthBridgePolicy.boundedStart("2026-01-01T00:00:00Z", now: now, calendar: calendar), expected)
        XCTAssertNil(HealthBridgePolicy.boundedStart("2026-12-11T00:00:00Z", now: now, calendar: calendar))
        XCTAssertNil(HealthBridgePolicy.boundedStart("wrong", now: now, calendar: calendar))
        XCTAssertEqual(HealthBridgePolicy.requested(["steps", "steps", "not_supported", "heart_rate_variability_rmssd"]), [.steps])
    }

    func testHealthValuesMustFitTheStagingWireContract() {
        XCTAssertTrue(HealthSignal.workoutHeartRate.supportsValue(123.4))
        XCTAssertFalse(HealthSignal.workoutHeartRate.supportsValue(.infinity))
        XCTAssertFalse(HealthSignal.steps.supportsValue(1.5))
        XCTAssertTrue(HealthSignal.oxygen.supportsValue(98))
        XCTAssertFalse(HealthSignal.oxygen.supportsValue(101))
        XCTAssertTrue(HealthSignal.sleepDuration.supportsValue(7.6))
        XCTAssertFalse(HealthSignal.sleepDuration.supportsValue(25))
    }

    func testSleepTotalMergesOverlappingIntervals() {
        let origin = Date(timeIntervalSince1970: 0)
        let ranges = [DateInterval(start: origin, duration: 60),
                      DateInterval(start: origin.addingTimeInterval(30), duration: 60),
                      DateInterval(start: origin.addingTimeInterval(120), duration: 30)]
        XCTAssertEqual(HealthBridgePolicy.mergedSeconds(ranges), 120)
    }
}

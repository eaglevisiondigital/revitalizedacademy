package com.revitalizedacademy.wearables

import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.records.metadata.Device
import androidx.health.connect.client.records.metadata.Metadata
import androidx.health.connect.client.units.Mass
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

class HealthSignalsTest {
    private val midnight = Instant.parse("2026-12-10T00:00:00Z")

    @Test
    fun `manual watch and unknown-source blood pressure never qualify as cuff`() {
        val cuff = CuffSource("com.withings.wiscale2", "Withings", "BPM Connect", true, true)
        assertEquals("withings", CuffProvenance.identify(cuff))
        assertNull(CuffProvenance.identify(cuff.copy(appPackage = "com.unknown.source")))
        assertNull(CuffProvenance.identify(cuff.copy(unspecifiedDeviceType = false)))
        assertNull(CuffProvenance.identify(cuff.copy(instrumentRecorded = false)))
        assertNull(CuffProvenance.identify(cuff.copy(model = null)))
        assertNull(CuffProvenance.identify(cuff.copy(model = "ScanWatch")))
    }

    @Test
    fun `only automatically recorded scale weight is attributed to a device`() {
        val scale = Device(Device.TYPE_SCALE, "Withings", "Body+")
        val watch = Device(Device.TYPE_WATCH, "Fitbit", "Sense")
        fun weight(metadata: Metadata) = WeightRecord(midnight, null, Mass.pounds(165.0), metadata)

        val recorded = mapScaleWeight(weight(Metadata.autoRecordedWithId("scale-1", scale)))
        assertEquals(Reading(Signal.WEIGHT, "scale-1", 165.0, midnight), recorded)
        assertNull(mapScaleWeight(weight(Metadata.manualEntryWithId("entered", scale))))
        assertNull(mapScaleWeight(weight(Metadata.unknownRecordingMethodWithId("unknown", scale))))
        assertNull(mapScaleWeight(weight(Metadata.autoRecordedWithId("watch", watch))))
    }

    @Test
    fun `one blood pressure signal always requires and retrieves its complete pair`() {
        val chosen = Signal.selection(listOf("blood_pressure_diastolic", "vendor_cloud"))
        assertEquals(Signal.bloodPressure, chosen)
        assertTrue(chosen.all { it.permissions == setOf("android.permission.health.READ_BLOOD_PRESSURE") })
    }

    @Test
    fun `reading window respects date bound and disallows a future request`() {
        val window = ReadWindow.recent("2026-10-01T00:00:00Z", midnight)
        assertEquals(Instant.parse("2026-11-10T00:00:00Z"), window.start)
        assertTrue(window.start in window)
        assertFalse(midnight in window)
        assertTrue(runCatching { ReadWindow.recent(midnight.toString(), midnight) }.isFailure)
    }

    @Test
    fun `sleep duration excludes labeled awake and unknown sleep time`() {
        val session = SleepSessionRecord(
            startTime = midnight,
            startZoneOffset = null,
            endTime = midnight.plusSeconds(14400),
            endZoneOffset = null,
            metadata = Metadata.unknownRecordingMethodWithId("sleep-1"),
            stages = listOf(
                SleepSessionRecord.Stage(midnight, midnight.plusSeconds(3600), SleepSessionRecord.STAGE_TYPE_LIGHT),
                SleepSessionRecord.Stage(midnight.plusSeconds(3600), midnight.plusSeconds(7200), SleepSessionRecord.STAGE_TYPE_AWAKE),
                SleepSessionRecord.Stage(midnight.plusSeconds(7200), midnight.plusSeconds(10800), SleepSessionRecord.STAGE_TYPE_UNKNOWN),
                SleepSessionRecord.Stage(midnight.plusSeconds(10800), midnight.plusSeconds(14400), SleepSessionRecord.STAGE_TYPE_SLEEPING),
            ),
        )
        val values = mapSleep(session).associate { it.signal to it.value.toDouble() }
        assertEquals(mapOf(Signal.SLEEP_LIGHT to 60.0, Signal.SLEEP_AWAKE to 60.0,
            Signal.SLEEP_UNCLASSIFIED to 60.0, Signal.SLEEP to 2.0), values)
    }

    @Test
    fun `repeated stages record one total per sleep session on its end date`() {
        val start = midnight.minusSeconds(7200)
        val session = SleepSessionRecord(
            startTime = start,
            startZoneOffset = null,
            endTime = midnight.plusSeconds(3600),
            endZoneOffset = null,
            metadata = Metadata.unknownRecordingMethodWithId("sleep-2"),
            stages = listOf(
                SleepSessionRecord.Stage(start, start.plusSeconds(3600), SleepSessionRecord.STAGE_TYPE_LIGHT),
                SleepSessionRecord.Stage(start.plusSeconds(3600), midnight, SleepSessionRecord.STAGE_TYPE_AWAKE),
                SleepSessionRecord.Stage(midnight, midnight.plusSeconds(3600), SleepSessionRecord.STAGE_TYPE_LIGHT),
            ),
        )

        val rows = mapSleep(session)
        assertEquals(3, rows.size)
        assertEquals(Reading(Signal.SLEEP_LIGHT, "sleep-2:sleep_light_minutes", 120.0, session.endTime),
            rows.single { it.signal == Signal.SLEEP_LIGHT })
        assertEquals(2.0, rows.single { it.signal == Signal.SLEEP }.value)
        assertTrue(rows.all { it.measuredAt == session.endTime })
    }

    @Test
    fun `sample cap keeps cuff pairs intact and preserves low volume metrics`() {
        val samples = (1..30).map {
            Reading(Signal.PULSE, "p${it}", 70, midnight.plusSeconds(it.toLong()))
        }
        val bp = Signal.bloodPressure.map { Reading(it, "bp-1", 100, midnight, cuffVendor = "omron") }
        val sleep = Reading(Signal.SLEEP, "s1", 8, midnight)
        val limited = limitReadings(samples + bp + sleep, 4)
        assertEquals(setOf(Signal.PULSE, Signal.SLEEP) + Signal.bloodPressure, limited.map(Reading::signal).toSet())
        assertFalse(limitReadings(samples + bp, 2).any { it.signal in Signal.bloodPressure })
    }
}

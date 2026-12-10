package com.revitalizedacademy.wearables

import java.time.Duration
import java.time.Instant
import java.util.Locale

internal enum class Signal(val key: String, val unit: String, vararg permissionNames: String) {
    RESTING_PULSE("resting_heart_rate", "bpm", "RESTING_HEART_RATE"),
    PULSE("heart_rate", "bpm", "HEART_RATE"),
    HRV("heart_rate_variability_rmssd", "ms", "HEART_RATE_VARIABILITY"),
    SLEEP("sleep_duration", "hours", "SLEEP"),
    SLEEP_AWAKE("sleep_awake_minutes", "min", "SLEEP"),
    SLEEP_LIGHT("sleep_light_minutes", "min", "SLEEP"),
    SLEEP_DEEP("sleep_deep_minutes", "min", "SLEEP"),
    SLEEP_REM("sleep_rem_minutes", "min", "SLEEP"),
    SLEEP_UNCLASSIFIED("sleep_unclassified_minutes", "min", "SLEEP"),
    STEPS("steps", "steps", "STEPS"),
    ACTIVITY("active_minutes", "min", "EXERCISE"),
    OXYGEN("oxygen_saturation", "%", "OXYGEN_SATURATION"),
    RESPIRATION("respiratory_rate", "breaths/min", "RESPIRATORY_RATE"),
    WORKOUT_PULSE("workout_heart_rate", "bpm", "EXERCISE", "HEART_RATE"),
    BP_SYSTOLIC("blood_pressure_systolic", "mmHg", "BLOOD_PRESSURE"),
    BP_DIASTOLIC("blood_pressure_diastolic", "mmHg", "BLOOD_PRESSURE"),
    WEIGHT("weight", "lb", "WEIGHT"),
    SKIN_TEMPERATURE("skin_temperature_c", "°C", "SKIN_TEMPERATURE"),
    SKIN_TEMPERATURE_DELTA("skin_temperature_delta_c", "°C", "SKIN_TEMPERATURE");

    val permissions = permissionNames.map { "android.permission.health.READ_$it" }.toSet()

    fun accepts(value: Number): Boolean {
        val range = when (this) {
            RESTING_PULSE, PULSE, WORKOUT_PULSE -> 1.0..300.0
            HRV -> 0.0..1000.0
            SLEEP -> 0.0..24.0
            SLEEP_AWAKE, SLEEP_LIGHT, SLEEP_DEEP, SLEEP_REM, SLEEP_UNCLASSIFIED, ACTIVITY -> 0.0..1440.0
            STEPS -> 0.0..100000.0
            OXYGEN -> 0.0..100.0
            RESPIRATION -> 1.0..150.0
            BP_SYSTOLIC, BP_DIASTOLIC -> 1.0..400.0
            WEIGHT -> 50.0..1000.0
            SKIN_TEMPERATURE -> 15.0..50.0
            SKIN_TEMPERATURE_DELTA -> -20.0..20.0
        }
        return value.toDouble() in range
    }

    companion object {
        private val byKey = entries.associateBy(Signal::key)
        val sleepSignals = entries.filter { it.permissions == SLEEP.permissions }.toSet()
        val bloodPressure = setOf(BP_SYSTOLIC, BP_DIASTOLIC)

        fun selection(keys: List<String>): Set<Signal> {
            require(keys.isNotEmpty() && keys.size <= 64) { "Choose the readings you want to share." }
            val selected = keys.mapNotNull(byKey::get).toMutableSet()
            if (selected.any(bloodPressure::contains)) selected.addAll(bloodPressure)
            return selected
        }
    }
}

internal data class Reading(
    val signal: Signal,
    val externalId: String,
    val value: Number,
    val measuredAt: Instant,
    val endedAt: Instant? = null,
    val cuffVendor: String? = null,
)

internal data class ReadWindow(val start: Instant, val end: Instant) {
    operator fun contains(time: Instant) = !time.isBefore(start) && time.isBefore(end)

    companion object {
        fun recent(since: String?, now: Instant): ReadWindow {
            val requested = since?.let { Instant.parse(it) } ?: now.minus(Duration.ofDays(7))
            val start = maxOf(requested, now.minus(Duration.ofDays(30)))
            require(start < now) { "Choose an earlier sync date." }
            return ReadWindow(start, now)
        }
    }
}

internal data class CuffSource(
    val appPackage: String,
    val manufacturer: String?,
    val model: String?,
    val unspecifiedDeviceType: Boolean,
    val instrumentRecorded: Boolean,
)

internal object CuffProvenance {
    private data class Vendor(val key: String, val packages: Set<String>, val brands: Set<String>, val models: Set<String>)

    // Health Connect does not yet define a cuff device type. Only match recognized
    // cuff models when the known source app supplies the instrument metadata.
    private val vendors = listOf(
        Vendor("omron", setOf("jp.co.omron.healthcare.omron_connect"), setOf("omron", "omronhealthcare"),
            setOf("bp7250", "bp7350", "bp7450", "bp7460", "hem7155t", "hem7361t", "hem7600t")),
        Vendor("withings", setOf("com.withings.wiscale2"), setOf("withings"),
            setOf("bpmconnect", "bpmcore", "bpmvision", "wpm05", "wpm04", "wpm07")),
        Vendor("qardio", setOf("com.getqardio.android"), setOf("qardio", "qardioinc"),
            setOf("qardioarm", "a100")),
        Vendor("ihealth", setOf("com.ihealthlabs.myvitals"), setOf("ihealth", "ihealthlabs"),
            setOf("ihealthtrack", "kn550bt", "bp3l", "bp5")),
    )

    private fun normalize(value: String?) =
        value.orEmpty().lowercase(Locale.ROOT).filter { it in 'a'..'z' || it in '0'..'9' }

    fun identify(source: CuffSource): String? {
        if (!source.unspecifiedDeviceType || !source.instrumentRecorded) return null
        val app = source.appPackage.lowercase(Locale.ROOT)
        val manufacturer = normalize(source.manufacturer)
        val model = normalize(source.model)
        return vendors.firstOrNull {
            app in it.packages && manufacturer in it.brands && model in it.models
        }?.key
    }
}

internal fun limitReadings(rows: List<Reading>, maximum: Int = 500): List<Reading> {
    // Select recent observations per signal in turn. Treat a cuff pair as one
    // item so a batch limit can never retain only one half of the measurement.
    val bloodPressure = rows.filter { it.signal in Signal.bloodPressure }
        .groupBy { it.externalId to it.measuredAt }
        .values.filter { pair -> pair.map(Reading::signal).toSet() == Signal.bloodPressure }
        .sortedByDescending { it.first().measuredAt }
    val streams = rows.filter { it.signal !in Signal.bloodPressure }
        .groupBy(Reading::signal).values.map { readings ->
            readings.sortedByDescending(Reading::measuredAt).map(::listOf)
        } + listOf(bloodPressure)
    val selected = mutableListOf<Reading>()
    for (index in 0 until (streams.maxOfOrNull { it.size } ?: 0)) {
        for (stream in streams) {
            val item = stream.getOrNull(index) ?: continue
            if (selected.size + item.size <= maximum) selected += item
        }
        if (selected.size >= maximum) break
    }
    return selected.sortedBy(Reading::measuredAt)
}

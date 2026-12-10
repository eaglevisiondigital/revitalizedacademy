package com.revitalizedacademy.wearables

import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.HealthConnectFeatures
import androidx.health.connect.client.records.BloodPressureRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.HeartRateVariabilityRmssdRecord
import androidx.health.connect.client.records.OxygenSaturationRecord
import androidx.health.connect.client.records.Record
import androidx.health.connect.client.records.RespiratoryRateRecord
import androidx.health.connect.client.records.RestingHeartRateRecord
import androidx.health.connect.client.records.SkinTemperatureRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.records.metadata.Device
import androidx.health.connect.client.records.metadata.Metadata
import androidx.health.connect.client.request.AggregateGroupByPeriodRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import kotlinx.coroutines.CancellationException
import java.time.Duration
import java.time.LocalDateTime
import java.time.Period
import java.time.ZoneId
import kotlin.reflect.KClass

internal class HealthStoreReader(private val store: HealthConnectClient) {
    internal data class Results(val readings: List<Reading>, val unavailable: Set<Signal>, val truncated: Boolean)

    private val skinTemperature = setOf(Signal.SKIN_TEMPERATURE, Signal.SKIN_TEMPERATURE_DELTA)

    val supported: Set<Signal>
        get() = Signal.entries.filter {
            it !in skinTemperature ||
                store.features.getFeatureStatus(HealthConnectFeatures.FEATURE_SKIN_TEMPERATURE) ==
                HealthConnectFeatures.FEATURE_STATUS_AVAILABLE
        }.toSet()

    suspend fun read(selected: Set<Signal>, window: ReadWindow): Results {
        val granted = store.permissionController.getGrantedPermissions()
        val permitted = selected.filter { it in supported && granted.containsAll(it.permissions) }.toSet()
        val readings = mutableListOf<Reading>()
        val unavailable = (selected - permitted).toMutableSet()
        var limited = false

        suspend fun load(signals: Set<Signal>, query: suspend (Set<Signal>) -> List<Reading>) {
            val requested = signals.intersect(permitted)
            if (requested.isEmpty()) return
            try {
                val rows = query(requested)
                    .filter { it.signal in requested && it.signal.accepts(it.value) }
                    .distinctBy { it.signal to it.externalId }
                readings += rows
                unavailable += requested - rows.map(Reading::signal).toSet()
            } catch (error: CancellationException) {
                throw error
            } catch (_: SecurityException) {
                unavailable += requested
            } catch (_: IllegalStateException) {
                unavailable += requested
            } catch (_: java.io.IOException) {
                unavailable += requested
            }
        }

        suspend fun <T : Record> recent(type: KClass<T>): List<T> {
            val records = mutableListOf<T>()
            var page: String? = null
            do {
                val response = store.readRecords(ReadRecordsRequest(
                    recordType = type,
                    timeRangeFilter = TimeRangeFilter.between(window.start, window.end),
                    ascendingOrder = false,
                    pageSize = 100,
                    pageToken = page,
                ))
                records += response.records
                page = response.pageToken
            } while (page != null && records.size < 400)
            limited = limited || page != null
            return records.filterNot { it.metadata.recordingMethod == Metadata.RECORDING_METHOD_MANUAL_ENTRY }
        }

        load(setOf(Signal.STEPS, Signal.ACTIVITY)) { dailyAggregates(it, window) }
        load(setOf(Signal.RESTING_PULSE)) {
            recent(RestingHeartRateRecord::class).map { Reading(Signal.RESTING_PULSE, it.metadata.id, it.beatsPerMinute, it.time) }
        }
        load(setOf(Signal.HRV)) {
            recent(HeartRateVariabilityRmssdRecord::class).map { Reading(Signal.HRV, it.metadata.id, it.heartRateVariabilityMillis, it.time) }
        }
        load(setOf(Signal.OXYGEN)) {
            recent(OxygenSaturationRecord::class).map { Reading(Signal.OXYGEN, it.metadata.id, it.percentage.value, it.time) }
        }
        load(setOf(Signal.RESPIRATION)) {
            recent(RespiratoryRateRecord::class).map { Reading(Signal.RESPIRATION, it.metadata.id, it.rate, it.time) }
        }
        load(setOf(Signal.WEIGHT)) {
            recent(WeightRecord::class).mapNotNull(::mapScaleWeight)
        }
        load(skinTemperature) {
            recent(SkinTemperatureRecord::class).flatMap { reading ->
                val baseline = reading.baseline?.inCelsius
                reading.deltas.filter { it.time in window }.flatMap {
                    val key = "${reading.metadata.id}:${it.time}"
                    buildList {
                        add(Reading(Signal.SKIN_TEMPERATURE_DELTA, key, it.delta.inCelsius, it.time))
                        if (baseline != null) {
                            add(Reading(Signal.SKIN_TEMPERATURE, key, baseline + it.delta.inCelsius, it.time))
                        }
                    }
                }
            }
        }
        load(Signal.sleepSignals) {
            recent(SleepSessionRecord::class).flatMap(::mapSleep)
        }
        load(Signal.bloodPressure) {
            recent(BloodPressureRecord::class).flatMap(::mapCuff)
        }
        load(setOf(Signal.PULSE, Signal.WORKOUT_PULSE)) { requested ->
            val workouts = if (Signal.WORKOUT_PULSE in requested) recent(ExerciseSessionRecord::class) else emptyList()
            recent(HeartRateRecord::class).flatMap { series ->
                series.samples.filter { it.time in window }.flatMap { sample ->
                    val externalId = "${series.metadata.id}:${sample.time}"
                    buildList {
                        if (Signal.PULSE in requested) {
                            add(Reading(Signal.PULSE, externalId, sample.beatsPerMinute, sample.time))
                        }
                        if (workouts.any { sample.time >= it.startTime && sample.time < it.endTime }) {
                            add(Reading(Signal.WORKOUT_PULSE, externalId, sample.beatsPerMinute, sample.time))
                        }
                    }
                }
            }
        }
        val result = limitReadings(readings)
        return Results(result, unavailable + (selected - result.map(Reading::signal).toSet()),
            limited || result.size < readings.size)
    }

    private suspend fun dailyAggregates(requested: Set<Signal>, window: ReadWindow): List<Reading> {
        val zone = ZoneId.systemDefault()
        val localStart = LocalDateTime.ofInstant(window.start, zone)
        val start = localStart.toLocalDate().atStartOfDay()
            .let { if (it < localStart) it.plusDays(1) else it }
        val end = LocalDateTime.ofInstant(window.end, zone)
        if (start >= end) return emptyList()
        val metrics = buildSet {
            if (Signal.STEPS in requested) add(StepsRecord.COUNT_TOTAL)
            if (Signal.ACTIVITY in requested) add(ExerciseSessionRecord.EXERCISE_DURATION_TOTAL)
        }
        val buckets = store.aggregateGroupByPeriod(AggregateGroupByPeriodRequest(
            metrics = metrics,
            timeRangeFilter = TimeRangeFilter.between(start, end),
            timeRangeSlicer = Period.ofDays(1),
        ))
        return buckets.flatMap { bucket ->
            val observed = bucket.startTime.atZone(zone).toInstant()
            val ended = minOf(bucket.endTime.atZone(zone).toInstant(), window.end)
            val key = "daily:${bucket.startTime.toLocalDate()}:${zone.id}"
            buildList {
                bucket.result[StepsRecord.COUNT_TOTAL]?.let { add(Reading(Signal.STEPS, key, it, observed, ended)) }
                bucket.result[ExerciseSessionRecord.EXERCISE_DURATION_TOTAL]?.let {
                    add(Reading(Signal.ACTIVITY, key, it.minutes(), observed, ended))
                }
            }
        }
    }
}

private fun Duration.minutes(): Double = seconds / 60.0 + nano / 60_000_000_000.0
private fun durationInMinutes(start: java.time.Instant, end: java.time.Instant) = Duration.between(start, end).minutes()

internal fun mapSleep(session: SleepSessionRecord): List<Reading> {
    val stageMinutes = mutableMapOf<Signal, Double>()
    for (stage in session.stages) {
        val signal = when (stage.stage) {
            SleepSessionRecord.STAGE_TYPE_LIGHT -> Signal.SLEEP_LIGHT
            SleepSessionRecord.STAGE_TYPE_DEEP -> Signal.SLEEP_DEEP
            SleepSessionRecord.STAGE_TYPE_REM -> Signal.SLEEP_REM
            SleepSessionRecord.STAGE_TYPE_SLEEPING -> Signal.SLEEP_UNCLASSIFIED
            SleepSessionRecord.STAGE_TYPE_AWAKE,
            SleepSessionRecord.STAGE_TYPE_OUT_OF_BED,
            SleepSessionRecord.STAGE_TYPE_AWAKE_IN_BED -> Signal.SLEEP_AWAKE
            else -> continue
        }
        val minutes = durationInMinutes(stage.startTime, stage.endTime)
        stageMinutes[signal] = (stageMinutes[signal] ?: 0.0) + minutes
    }
    val asleepMinutes = if (session.stages.isEmpty()) durationInMinutes(session.startTime, session.endTime)
        else stageMinutes.filterKeys { it != Signal.SLEEP_AWAKE }.values.sum()
    return buildList {
        for ((signal, minutes) in stageMinutes) {
            add(Reading(signal, "${session.metadata.id}:${signal.key}", minutes, session.endTime))
        }
        if (asleepMinutes > 0) add(Reading(Signal.SLEEP, session.metadata.id, asleepMinutes / 60.0, session.endTime))
    }
}

internal fun mapCuff(record: BloodPressureRecord): List<Reading> {
    val device = record.metadata.device ?: return emptyList()
    val method = record.metadata.recordingMethod
    val vendor = CuffProvenance.identify(CuffSource(
        record.metadata.dataOrigin.packageName,
        device.manufacturer,
        device.model,
        device.type == Device.TYPE_UNKNOWN,
        method == Metadata.RECORDING_METHOD_ACTIVELY_RECORDED ||
            method == Metadata.RECORDING_METHOD_AUTOMATICALLY_RECORDED,
    )) ?: return emptyList()
    val systolic = record.systolic.inMillimetersOfMercury
    val diastolic = record.diastolic.inMillimetersOfMercury
    if (systolic <= diastolic) return emptyList()
    return listOf(
        Reading(Signal.BP_SYSTOLIC, record.metadata.id, systolic, record.time, cuffVendor = vendor),
        Reading(Signal.BP_DIASTOLIC, record.metadata.id, diastolic, record.time, cuffVendor = vendor),
    )
}

internal fun mapScaleWeight(record: WeightRecord): Reading? {
    val metadata = record.metadata
    if (metadata.device?.type != Device.TYPE_SCALE || metadata.recordingMethod != Metadata.RECORDING_METHOD_AUTOMATICALLY_RECORDED) {
        return null
    }
    return Reading(Signal.WEIGHT, metadata.id, record.weight.inPounds, record.time)
}

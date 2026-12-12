package de.einfachvorgekocht.fitness

import androidx.activity.result.ActivityResultLauncher
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.HeartRateVariabilityRmssdRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.Record
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import kotlin.reflect.KClass
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.ChronoUnit

/**
 * HealthConnectPlugin — kleines eigenes Capacitor-Plugin (Spec §2: Community-Plugin
 * ODER eigenes Kotlin-Modul; hier ~130 Zeilen Kotlin gegen androidx.health.connect:connect-client 1.1.0).
 *
 * Datenfluss: Xiaomi-Uhr -> Mi Fitness -> Health Connect -> dieses Plugin ->
 * Web-App (src/healthConnect.ts) -> POST /api/recovery/sync (quelle 'watch').
 * Google Fit REST API wird NICHT verwendet (wird Ende 2026 abgeschaltet).
 *
 * Methoden:
 *   isAvailable()            -> { available: boolean } (SDK-Status)
 *   requestHealthPermissions() -> { granted, missing, missingOptional } (HC-Permission-Dialog;
 *                                granted = alle Pflicht-Permissions erteilt, HRV/Schritte optional)
 *   readLastNDays({ days })  -> { metrics: [{date, schlaf_h, hrv_ms, schritte}],
 *                                 cardio:  [{date, dauer_min, hf_avg}] }
 *                                metrics = pro Tag aggregiert (Schlaf gesamt, letzter HRV-RMSSD,
 *                                Schritte-Summe); cardio = Exercise-Sessions (Dauer + Ø HF).
 */
// WICHTIG: kein `permissions = [...]` in @CapacitorPlugin — Capacitor würde die
// Health-Permissions zusätzlich als normale Runtime-Permissions anfordern (werden bei
// Health-Permissions vom System auto-denied). Berechtigungen laufen AUSSCHLIESSLICH über
// den Health-Connect-Contract in requestHealthPermissions(). Manifest-Permissions stehen
// trotzdem in AndroidManifest.xml (READ_SLEEP/READ_HRV/READ_STEPS/READ_HEART_RATE/READ_EXERCISE).
@CapacitorPlugin(name = "HealthConnect")
class HealthConnectPlugin : Plugin() {

    private lateinit var permissionLauncher: ActivityResultLauncher<Set<String>>
    private var pendingPermissionCall: PluginCall? = null

    override fun load() {
        // Health Connect verlangt seinen eigenen Permission-Contract (kein normales
        // Runtime-Permission) — in load() registrieren, solange die Activity noch nicht STARTED ist.
        permissionLauncher = bridge.registerForActivityResult(PermissionController.createRequestPermissionResultContract()) { granted ->
            val call = pendingPermissionCall
            pendingPermissionCall = null
            call?.resolve(permResult(granted))
        }
    }

    /** Baut das Resolve-Payload: granted = alle REQUIRED erteilt; missing/missingOptional aufgeteilt. */
    private fun permResult(granted: Set<String>): JSObject {
        val missingReq = HC_REQUIRED - granted
        val missingOpt = HC_OPTIONAL - granted
        return JSObject()
            .put("granted", missingReq.isEmpty())
            .put("missing", JSArray().also { a -> missingReq.forEach { a.put(it) } })
            .put("missingOptional", JSArray().also { a -> missingOpt.forEach { a.put(it) } })
    }

    @PluginMethod
    fun isAvailable(call: PluginCall) {
        call.resolve(JSObject().put("available", HealthConnectClient.getSdkStatus(context) == HealthConnectClient.SDK_AVAILABLE))
    }

    @PluginMethod
    fun requestHealthPermissions(call: PluginCall) {
        if (HealthConnectClient.getSdkStatus(context) != HealthConnectClient.SDK_AVAILABLE) {
            call.reject("Health Connect nicht verfügbar (Android 14+ integriert oder Health-Connect-App installieren)")
            return
        }
        // Erst den tatsächlich erteilten Zustand prüfen (z. B. in den HC-Einstellungen schon
        // "Alle erlauben" gesetzt) — dann ist kein Dialog nötig.
        CoroutineScope(Dispatchers.IO).launch {
            val client = HealthConnectClient.getOrCreate(context)
            val granted = client.permissionController.getGrantedPermissions()
            if (granted.containsAll(HC_REQUIRED)) {
                withContext(Dispatchers.Main) {
                    call.resolve(permResult(granted))
                }
                return@launch
            }
            // sonst HC-Permission-Dialog (fragt ALLE Permissions ab, inkl. optionaler)
            withContext(Dispatchers.Main) {
                pendingPermissionCall = call
                permissionLauncher.launch(HC_PERMISSIONS)
            }
        }
    }

    /** Welche Health-Permissions aktuell erteilt sind (für Statusanzeige/Fehlermeldung). */
    @PluginMethod
    fun grantedPermissions(call: PluginCall) {
        CoroutineScope(Dispatchers.IO).launch {
            val granted = HealthConnectClient.getOrCreate(context).permissionController.getGrantedPermissions()
            withContext(Dispatchers.Main) {
                call.resolve(
                    JSObject()
                        .put("granted", JSArray().also { a -> granted.forEach { a.put(it) } })
                        .put("missing", JSArray().also { a -> (HC_REQUIRED - granted).forEach { a.put(it) } })
                        .put("missingOptional", JSArray().also { a -> (HC_OPTIONAL - granted).forEach { a.put(it) } })
                )
            }
        }
    }

    @PluginMethod
    fun readLastNDays(call: PluginCall) {
        val days = (call.getInt("days", 7) ?: 7).coerceIn(1, 62)
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val granted = HealthConnectClient.getOrCreate(context).permissionController.getGrantedPermissions()
                val payload = readPayload(days, granted)
                withContext(Dispatchers.Main) { call.resolve(payload) }
            } catch (e: Exception) {
                withContext(Dispatchers.Main) { call.reject("Health-Connect-Lesefehler: ${e.message}", e) }
            }
        }
    }

    /** Liest die letzten nDays aggregiert aus Health Connect (suspend, IO-Thread).
     *  Datentypen ohne erteilte Permission (z. B. HRV bei Uhren ohne HRV-Sensor)
     *  werden uebersprungen statt einen SecurityException zu werfen. */
    private suspend fun readPayload(nDays: Int, granted: Set<String>): JSObject {
        val client = HealthConnectClient.getOrCreate(context)
        val zone = ZoneId.systemDefault()
        val now = Instant.now()
        val start = now.minus(nDays - 1L, ChronoUnit.DAYS).truncatedTo(ChronoUnit.DAYS)
        val range = TimeRangeFilter.between(start, now)

        // pro Datum aggregieren
        val sleepH = HashMap<LocalDate, Double>()
        val hrvMs = HashMap<LocalDate, Double>()
        val steps = HashMap<LocalDate, Long>()
        var d = LocalDate.ofInstant(start, zone)
        val last = LocalDate.ofInstant(now, zone)
        while (!d.isAfter(last)) {
            sleepH[d] = 0.0
            steps[d] = 0L
            d = d.plusDays(1)
        }

        // Schlaf: Gesamtdauer aller Sessions pro Tag
        readRecordsSafe(client, SleepSessionRecord::class, range, granted).forEach { s ->
            val day = LocalDate.ofInstant(s.startTime, zone)
            sleepH[day]?.let { sleepH[day] = it + (s.endTime.epochSecond - s.startTime.epochSecond) / 3600.0 }
        }
        // HRV (RMSSD): InstantaneousRecord -> time; letzter Wert des Tages gewinnt (aufsteigend sortiert).
        // Optional — Uhren ohne HRV-Sensor liefern hier nichts; ohne Permission wird uebersprungen.
        readRecordsSafe(client, HeartRateVariabilityRmssdRecord::class, range, granted).forEach { r ->
            hrvMs[LocalDate.ofInstant(r.time, zone)] = r.heartRateVariabilityMillis
        }
        // Schritte: Summe pro Tag (optional)
        readRecordsSafe(client, StepsRecord::class, range, granted).forEach { s ->
            val day = LocalDate.ofInstant(s.startTime, zone)
            steps[day]?.let { steps[day] = it + s.count }
        }
        // Herzfrequenz-Samples für Cardio-Ø (einmalig im Zeitraum lesen)
        val hrRecs = readRecordsSafe(client, HeartRateRecord::class, range, granted)

        // metrics-Array (pro Tag)
        val metrics = JSArray()
        for ((day, h) in sleepH) {
            val m = JSObject()
            m.put("date", day.toString())
            val hours = Math.round(h * 100.0) / 100.0
            if (hours > 0) m.put("schlaf_h", hours)
            hrvMs[day]?.let { m.put("hrv_ms", Math.round(it)) }
            val st = steps[day] ?: 0L
            if (st > 0) m.put("schritte", st)
            metrics.put(m)
        }

        // cardio: Exercise-Sessions mit Dauer + Ø HF im Session-Zeitraum
        val cardio = JSArray()
        readRecordsSafe(client, ExerciseSessionRecord::class, range, granted).forEach { ex ->
            val dauerMin = maxOf(1L, (ex.endTime.epochSecond - ex.startTime.epochSecond) / 60L)
            val hfAvg = avgHeartRate(hrRecs, ex.startTime, ex.endTime)
            val c = JSObject()
            c.put("date", LocalDate.ofInstant(ex.startTime, zone).toString())
            c.put("dauer_min", dauerMin)
            hfAvg?.let { c.put("hf_avg", Math.round(it)) }
            cardio.put(c)
        }

        return JSObject().put("metrics", metrics).put("cardio", cardio)
    }

    /** Liest Records eines Typs nur, wenn die zugehörige Permission erteilt ist;
     *  SecurityException (z. B. nachtraeglich entzogene Permission) -> leere Liste statt Crash. */
    private suspend fun <T : Record> readRecordsSafe(
        client: HealthConnectClient,
        recordClass: KClass<T>,
        range: TimeRangeFilter,
        granted: Set<String>
    ): List<T> {
        val perm = when (recordClass) {
            SleepSessionRecord::class -> PERM_SLEEP
            HeartRateVariabilityRmssdRecord::class -> PERM_HRV
            StepsRecord::class -> PERM_STEPS
            HeartRateRecord::class -> PERM_HEART_RATE
            ExerciseSessionRecord::class -> PERM_EXERCISE
            else -> return emptyList()
        }
        if (perm !in granted) return emptyList()
        return try {
            client.readRecords(ReadRecordsRequest(recordClass, range)).records
        } catch (e: SecurityException) {
            emptyList()
        }
    }

    /** Ø HF (bpm) der Samples im Zeitfenster [from, to]; null wenn keine Samples. */
    private fun avgHeartRate(hrRecs: List<HeartRateRecord>, from: Instant, to: Instant): Double? {
        var sum = 0L
        var n = 0L
        for (rec in hrRecs) {
            for (sample in rec.samples) {
                if (!sample.time.isBefore(from) && !sample.time.isAfter(to)) {
                    sum += sample.beatsPerMinute
                    n++
                }
            }
        }
        return if (n > 0) sum.toDouble() / n else null
    }

    companion object {
        private const val PERM_SLEEP = "android.permission.health.READ_SLEEP"
        private const val PERM_HRV = "android.permission.health.READ_HRV"
        private const val PERM_STEPS = "android.permission.health.READ_STEPS"
        private const val PERM_HEART_RATE = "android.permission.health.READ_HEART_RATE"
        private const val PERM_EXERCISE = "android.permission.health.READ_EXERCISE"

        /** Pflicht — ohne diese Daten kann der Sync nicht sinnvoll laufen (Schlaf + Workouts/TRIMP + HF). */
        private val HC_REQUIRED = setOf(PERM_SLEEP, PERM_HEART_RATE, PERM_EXERCISE)
        /** Optional — z. B. HRV bei Uhren ohne HRV-Sensor; Sync laeuft auch ohne diese Daten. */
        private val HC_OPTIONAL = setOf(PERM_HRV, PERM_STEPS)
        private val HC_PERMISSIONS = HC_REQUIRED + HC_OPTIONAL
    }
}

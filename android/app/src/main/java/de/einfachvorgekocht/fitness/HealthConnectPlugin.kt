package de.einfachvorgekocht.fitness

import androidx.activity.result.ActivityResultLauncher
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.HeartRateVariabilityRmssdRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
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
 *   requestPermissions()     -> { granted: boolean } (HC-Permission-Dialog)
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
            val missing = HC_PERMISSIONS - granted
            call?.resolve(
                JSObject()
                    .put("granted", missing.isEmpty())
                    .put("missing", JSArray().also { a -> missing.forEach { a.put(it) } })
            )
        }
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
            if (granted.containsAll(HC_PERMISSIONS)) {
                withContext(Dispatchers.Main) {
                    call.resolve(JSObject().put("granted", true).put("missing", JSArray()))
                }
                return@launch
            }
            // sonst HC-Permission-Dialog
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
                        .put("missing", JSArray().also { a -> (HC_PERMISSIONS - granted).forEach { a.put(it) } })
                )
            }
        }
    }

    @PluginMethod
    fun readLastNDays(call: PluginCall) {
        val days = (call.getInt("days", 7) ?: 7).coerceIn(1, 62)
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val payload = readPayload(days)
                withContext(Dispatchers.Main) { call.resolve(payload) }
            } catch (e: Exception) {
                withContext(Dispatchers.Main) { call.reject("Health-Connect-Lesefehler: ${e.message}", e) }
            }
        }
    }

    /** Liest die letzten nDays aggregiert aus Health Connect (suspend, IO-Thread). */
    private suspend fun readPayload(nDays: Int): JSObject {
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
        client.readRecords(ReadRecordsRequest(SleepSessionRecord::class, range)).records.forEach { s ->
            val day = LocalDate.ofInstant(s.startTime, zone)
            sleepH[day]?.let { sleepH[day] = it + (s.endTime.epochSecond - s.startTime.epochSecond) / 3600.0 }
        }
        // HRV (RMSSD): InstantaneousRecord -> time; letzter Wert des Tages gewinnt (aufsteigend sortiert)
        client.readRecords(ReadRecordsRequest(HeartRateVariabilityRmssdRecord::class, range)).records.forEach { r ->
            hrvMs[LocalDate.ofInstant(r.time, zone)] = r.heartRateVariabilityMillis
        }
        // Schritte: Summe pro Tag
        client.readRecords(ReadRecordsRequest(StepsRecord::class, range)).records.forEach { s ->
            val day = LocalDate.ofInstant(s.startTime, zone)
            steps[day]?.let { steps[day] = it + s.count }
        }
        // Herzfrequenz-Samples für Cardio-Ø (einmalig im Zeitraum lesen)
        val hrRecs = client.readRecords(ReadRecordsRequest(HeartRateRecord::class, range)).records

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
        client.readRecords(ReadRecordsRequest(ExerciseSessionRecord::class, range)).records.forEach { ex ->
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
        private val HC_PERMISSIONS = setOf(
            "android.permission.health.READ_SLEEP",
            "android.permission.health.READ_HRV",
            "android.permission.health.READ_STEPS",
            "android.permission.health.READ_HEART_RATE",
            "android.permission.health.READ_EXERCISE"
        )
    }
}

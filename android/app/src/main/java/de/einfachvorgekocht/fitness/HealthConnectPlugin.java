package de.einfachvorgekocht.fitness;

import android.Manifest;

import androidx.activity.result.ActivityResultLauncher;
import androidx.health.connect.client.HealthConnectClient;
import androidx.health.connect.client.permission.HealthConnectPermissionRequestContract;
import androidx.health.connect.client.records.ExerciseSessionRecord;
import androidx.health.connect.client.records.HeartRateRecord;
import androidx.health.connect.client.records.HeartRateVariabilityRmssdRecord;
import androidx.health.connect.client.records.SleepSessionRecord;
import androidx.health.connect.client.records.StepsRecord;
import androidx.health.connect.client.request.ReadRecordsRequest;
import androidx.health.connect.client.time.TimeRangeFilter;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Executors;

/**
 * HealthConnectPlugin — kleines eigenes Capacitor-Plugin (Spec §2: Community-Plugin
 * ODER eigenes Kotlin-Modul; hier ~150 Zeilen Java gegen health-connect-client).
 *
 * Datenfluss: Xiaomi-Uhr -> Mi Fitness -> Health Connect -> dieses Plugin ->
 * Web-App (src/healthConnect.ts) -> POST /api/recovery/sync (quelle 'watch').
 * Google Fit REST API wird NICHT verwendet (wird Ende 2026 abgeschaltet).
 *
 * Methoden:
 *   isAvailable()                 -> { available: boolean } (SDK-Status)
 *   requestPermissions()          -> { granted: boolean } (HC-Permission-Dialog)
 *   readLastNDays({ days })       -> { metrics: [{date, schlaf_h, hrv_ms, schritte}],
 *                                      cardio:  [{date, dauer_min, hf_avg}] }
 *                                     metrics = pro Tag aggregiert (Schlaf gesamt, letzter
 *                                     HRV-RMSSD, Schritte-Summe); cardio = Exercise-Sessions
 *                                     (Dauer + Ø HF im Session-Zeitraum, TRIMP serverseitig).
 */
@CapacitorPlugin(
    name = "HealthConnect",
    permissions = {
        // Manifest-Strings der Health-Connect-Datentypen (siehe AndroidManifest.xml)
        @com.getcapacitor.annotation.Permission(alias = "health", strings = {
            "android.permission.health.READ_SLEEP",
            "android.permission.health.READ_HRV",
            "android.permission.health.READ_STEPS",
            "android.permission.health.READ_HEART_RATE",
            "android.permission.health.READ_EXERCISE"
        }),
        @com.getcapacitor.annotation.Permission(alias = "activity", strings = { Manifest.permission.ACTIVITY_RECOGNITION })
    }
)
public class HealthConnectPlugin extends Plugin {

    private static final Set<String> HC_PERMISSIONS = new HashSet<>(Arrays.asList(
        "android.permission.health.READ_SLEEP",
        "android.permission.health.READ_HRV",
        "android.permission.health.READ_STEPS",
        "android.permission.health.READ_HEART_RATE",
        "android.permission.health.READ_EXERCISE"
    ));

    private ActivityResultLauncher<Set<String>> permissionLauncher;
    private PluginCall pendingPermissionCall;

    @Override
    public void load() {
        // Health Connect verlangt seinen eigenen Permission-Contract (kein normales
        // Android-Runtime-Permission): Ergebnis landet im Callback.
        permissionLauncher = registerForActivityResult(new HealthConnectPermissionRequestContract(), granted -> {
            PluginCall call = pendingPermissionCall;
            pendingPermissionCall = null;
            if (call != null) {
                JSObject ret = new JSObject();
                ret.put("granted", granted != null && granted.containsAll(HC_PERMISSIONS));
                call.resolve(ret);
            }
        });
    }

    @PluginMethod
    public void isAvailable(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("available", HealthConnectClient.getSdkStatus(getContext()) == HealthConnectClient.SDK_AVAILABLE);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestPermissions(PluginCall call) {
        if (HealthConnectClient.getSdkStatus(getContext()) != HealthConnectClient.SDK_AVAILABLE) {
            call.reject("Health Connect nicht verfügbar (Android 14+ integriert oder Health-Connect-App installieren)");
            return;
        }
        pendingPermissionCall = call;
        permissionLauncher.launch(HC_PERMISSIONS);
    }

    @PluginMethod
    public void readLastNDays(PluginCall call) {
        Integer days = call.getInt("days", 7);
        if (days == null || days < 1 || days > 62) days = 7;
        final int nDays = days;
        Executors.newSingleThreadExecutor().execute(() -> {
            try {
                JSObject payload = readPayload(nDays);
                getBridge().executeOnMainThread(() -> call.resolve(payload));
            } catch (Exception e) {
                getBridge().executeOnMainThread(() -> call.reject("Health-Connect-Lesefehler: " + e.getMessage(), e));
            }
        });
    }

    /** Liest die letzten nDays aggregiert aus Health Connect. Läuft auf IO-Thread. */
    private JSObject readPayload(int nDays) throws Exception {
        HealthConnectClient client = HealthConnectClient.getOrCreate(getContext());
        ZoneId zone = ZoneId.systemDefault();
        Instant now = Instant.now();
        Instant start = now.minus(nDays - 1L, ChronoUnit.DAYS).truncatedTo(ChronoUnit.DAYS);
        TimeRangeFilter range = TimeRangeFilter.between(start, now);

        // pro Datum aggregieren
        Map<LocalDate, double[]> sleepH = new HashMap<>();   // [0] = Stunden gesamt
        Map<LocalDate, Double> hrvMs = new HashMap<>();       // letzter RMSSD des Tages
        Map<LocalDate, long[]> steps = new HashMap<>();       // [0] = Summe
        for (LocalDate d = LocalDate.ofInstant(start, zone); !d.isAfter(LocalDate.ofInstant(now, zone)); d = d.plusDays(1)) {
            sleepH.put(d, new double[]{0.0});
            steps.put(d, new long[]{0L});
        }

        // Schlaf: Gesamtdauer aller Sessions pro Tag
        List<SleepSessionRecord> sleep = client.readRecords(new ReadRecordsRequest<>(SleepSessionRecord.class, range)).getRecords();
        for (SleepSessionRecord s : sleep) {
            LocalDate d = LocalDate.ofInstant(s.getStartTime(), zone);
            double[] agg = sleepH.get(d);
            if (agg != null) agg[0] += (s.getEndTime().getEpochSecond() - s.getStartTime().getEpochSecond()) / 3600.0;
        }
        // HRV (RMSSD): letzter Wert des Tages gewinnt (readRecords liefert aufsteigend sortiert)
        List<HeartRateVariabilityRmssdRecord> hrv = client.readRecords(new ReadRecordsRequest<>(HeartRateVariabilityRmssdRecord.class, range)).getRecords();
        for (HeartRateVariabilityRmssdRecord r : hrv) {
            hrvMs.put(LocalDate.ofInstant(r.getStartTime(), zone), r.getRmssdMillis());
        }
        // Schritte: Summe pro Tag
        List<StepsRecord> stepRecs = client.readRecords(new ReadRecordsRequest<>(StepsRecord.class, range)).getRecords();
        for (StepsRecord s : stepRecs) {
            LocalDate d = LocalDate.ofInstant(s.getStartTime(), zone);
            long[] agg = steps.get(d);
            if (agg != null) agg[0] += s.getCount();
        }
        // Herzfrequenz-Samples für Cardio-Ø (alle Samples im Zeitraum einmal lesen)
        List<HeartRateRecord> hrRecs = client.readRecords(new ReadRecordsRequest<>(HeartRateRecord.class, range)).getRecords();

        // metrics-Array (pro Tag)
        JSArray metrics = new JSArray();
        for (Map.Entry<LocalDate, double[]> e : sleepH.entrySet()) {
            LocalDate d = e.getKey();
            JSObject m = new JSObject();
            m.put("date", d.toString());
            double h = Math.round(e.getValue()[0] * 100.0) / 100.0;
            if (h > 0) m.put("schlaf_h", h);
            Double rv = hrvMs.get(d);
            if (rv != null) m.put("hrv_ms", Math.round(rv));
            long st = steps.get(d)[0];
            if (st > 0) m.put("schritte", st);
            metrics.put(m);
        }

        // cardio: Exercise-Sessions mit Dauer + Ø HF im Session-Zeitraum
        JSArray cardio = new JSArray();
        List<ExerciseSessionRecord> sessions = client.readRecords(new ReadRecordsRequest<>(ExerciseSessionRecord.class, range)).getRecords();
        for (ExerciseSessionRecord ex : sessions) {
            long dauerMin = Math.max(1L, (ex.getEndTime().getEpochSecond() - ex.getStartTime().getEpochSecond()) / 60L);
            Double hfAvg = avgHeartRate(hrRecs, ex.getStartTime(), ex.getEndTime());
            JSObject c = new JSObject();
            c.put("date", LocalDate.ofInstant(ex.getStartTime(), zone).toString());
            c.put("dauer_min", dauerMin);
            if (hfAvg != null) c.put("hf_avg", Math.round(hfAvg));
            cardio.put(c);
        }

        JSObject payload = new JSObject();
        payload.put("metrics", metrics);
        payload.put("cardio", cardio);
        return payload;
    }

    /** Ø HF (bpm) der Samples im Zeitfenster [from, to]; null wenn keine Samples. */
    private Double avgHeartRate(List<HeartRateRecord> hrRecs, Instant from, Instant to) {
        long sum = 0;
        long n = 0;
        for (HeartRateRecord rec : hrRecs) {
            for (HeartRateRecord.HeartRateSample sample : rec.getSamples()) {
                if (!sample.getTime().isBefore(from) && !sample.getTime().isAfter(to)) {
                    sum += sample.getBeatsPerMinute();
                    n++;
                }
            }
        }
        return n > 0 ? (double) sum / n : null;
    }
}

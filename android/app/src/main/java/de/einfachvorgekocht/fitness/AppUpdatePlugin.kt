package de.einfachvorgekocht.fitness

import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL

/**
 * AppUpdatePlugin — Self-Update der sideload-APK (kein Play Store noetig).
 *
 * Warum: Die APK buendelt die Web-App lokal (cap sync) — Web-Updates kommen in der
 * installierten App sonst nicht an, bisher war Neuinstallation noetig.
 *
 * Ablauf: checkForUpdate() vergleicht /app-version.json auf dem Server mit dem
 * versionCode der installierten App -> bei neueren: downloadAndInstall() laedt die APK
 * nach cacheDir und startet den Android-PackageInstaller (ACTION_VIEW + FileProvider).
 * Gleiche Signatur (Debug-Keystore) => Update OHNE Deinstallation, App-Daten bleiben.
 *
 * Methoden:
 *   checkForUpdate({ baseUrl })  -> { updateAvailable, currentVersionCode, currentVersionName,
 *                                     latestVersionCode, latestVersionName, url }
 *   canInstallPackages()         -> { allowed: boolean }
 *   openInstallPermissionSettings() -> oeffnet Systemeinstellungen "Unbekannte Apps installieren"
 *   downloadAndInstall({ url })  -> { installing: true } | { needsPermission: true }
 *   Events: "apkDownloadProgress" { received, total, percent }
 */
@CapacitorPlugin(name = "AppUpdate")
class AppUpdatePlugin : Plugin() {

    @PluginMethod
    fun checkForUpdate(call: PluginCall) {
        val baseUrl = call.getString("baseUrl") ?: run {
            call.reject("baseUrl fehlt")
            return
        }
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val current = currentVersionCode()
                val currentName = currentVersionName()
                val latest = fetchRemoteVersion(baseUrl.trimEnd('/'))
                withContext(Dispatchers.Main) {
                    call.resolve(
                        JSObject()
                            .put("updateAvailable", latest.getInt("versionCode") > current)
                            .put("currentVersionCode", current)
                            .put("currentVersionName", currentName)
                            .put("latestVersionCode", latest.getInt("versionCode"))
                            .put("latestVersionName", latest.optString("versionName"))
                            .put("url", latest.optString("url", "app-debug.apk"))
                    )
                }
            } catch (e: Exception) {
                withContext(Dispatchers.Main) {
                    call.reject("Update-Check fehlgeschlagen: ${e.message}", e)
                }
            }
        }
    }

    @PluginMethod
    fun canInstallPackages(call: PluginCall) {
        call.resolve(JSObject().put("allowed", context.packageManager.canRequestPackageInstalls()))
    }

    @PluginMethod
    fun openInstallPermissionSettings(call: PluginCall) {
        try {
            val intent = Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:${context.packageName}")
            )
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(intent)
            call.resolve(JSObject().put("opened", true))
        } catch (e: Exception) {
            call.reject("Einstellungen konnten nicht geoeffnet werden: ${e.message}", e)
        }
    }

    @PluginMethod
    fun downloadAndInstall(call: PluginCall) {
        val baseUrl = call.getString("baseUrl") ?: run {
            call.reject("baseUrl fehlt")
            return
        }
        val file = call.getString("file") ?: "app-debug.apk"
        if (!context.packageManager.canRequestPackageInstalls()) {
            call.resolve(JSObject().put("needsPermission", true).put("installing", false))
            return
        }
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val apk = downloadApk("$baseUrl/$file")
                withContext(Dispatchers.Main) {
                    startInstaller(apk)
                    call.resolve(JSObject().put("installing", true).put("needsPermission", false))
                }
            } catch (e: Exception) {
                withContext(Dispatchers.Main) {
                    call.reject("Download/Install fehlgeschlagen: ${e.message}", e)
                }
            }
        }
    }

    /** Laedt die APK ins cacheDir; Fortschritt als Event "apkDownloadProgress". */
    private fun downloadApk(urlStr: String): File {
        val dir = File(context.cacheDir, "apk-update").apply { mkdirs() }
        val out = File(dir, "update.apk")
        val conn = URL(urlStr).openConnection() as HttpURLConnection
        conn.connectTimeout = 10_000
        conn.readTimeout = 60_000
        conn.instanceFollowRedirects = true
        conn.connect()
        try {
            if (conn.responseCode !in 200..299) throw Exception("HTTP ${conn.responseCode} fuer $urlStr")
            val total = conn.contentLengthLong
            conn.inputStream.use { input ->
                FileOutputStream(out).use { fos ->
                    val buf = ByteArray(64 * 1024)
                    var received = 0L
                    var n: Int
                    while (input.read(buf).also { n = it } != -1) {
                        fos.write(buf, 0, n)
                        received += n
                        if (total > 0) {
                            notifyListeners(
                                "apkDownloadProgress",
                                JSObject()
                                    .put("received", received)
                                    .put("total", total)
                                    .put("percent", (received * 100 / total).toInt())
                            )
                        }
                    }
                    fos.flush()
                }
            }
        } finally {
            conn.disconnect()
        }
        if (out.length() < 1_000_000L) throw Exception("APK zu klein (${out.length()} Bytes) — Download unvollstaendig?")
        return out
    }

    /** Startet den Android-PackageInstaller fuer die heruntergeladene APK (Update, keine Deinstallation). */
    private fun startInstaller(apk: File) {
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", apk)
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
    }

    private fun fetchRemoteVersion(baseUrl: String): JSONObject {
        val conn = URL("$baseUrl/app-version.json").openConnection() as HttpURLConnection
        conn.connectTimeout = 8_000
        conn.readTimeout = 8_000
        conn.instanceFollowRedirects = true
        conn.connect()
        try {
            if (conn.responseCode !in 200..299) throw Exception("HTTP ${conn.responseCode} fuer app-version.json")
            return JSONObject(conn.inputStream.bufferedReader().readText())
        } finally {
            conn.disconnect()
        }
    }

    private fun currentVersionCode(): Long {
        val pi = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            context.packageManager.getPackageInfo(context.packageName, 0)
        } else {
            @Suppress("DEPRECATION") context.packageManager.getPackageInfo(context.packageName, 0)
        }
        @Suppress("DEPRECATION")
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) pi.longVersionCode else pi.versionCode.toLong()
    }

    private fun currentVersionName(): String {
        val pi = context.packageManager.getPackageInfo(context.packageName, 0)
        return pi.versionName ?: "?"
    }
}

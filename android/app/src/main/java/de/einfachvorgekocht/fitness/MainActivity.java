package de.einfachvorgekocht.fitness;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }

    @Override
    protected void load() {
        // Eigenes Health-Connect-Plugin (V2: Watch-Daten -> POST /api/recovery/sync)
        // MUSS vor dem Bridge-Bau registriert werden: registerPlugin() nach super.onCreate()
        // wäre zu spät (BridgeActivity.onCreate ruft load() bereits auf) -> "plugin is not implemented".
        initialPlugins.add(HealthConnectPlugin.class);
        // Self-Update der APK (In-App-Update ohne Deinstallation, siehe AppUpdatePlugin)
        initialPlugins.add(AppUpdatePlugin.class);
        super.load();
    }
}

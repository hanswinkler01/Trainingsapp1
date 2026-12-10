# Trainings-App – Spezifikation: Mitlernender Trainingsalgorithmus

Stand: 2026-12-10. Ziel: All-in-One-App (Kraft + Cardio + Mobility), deren Plan sich
laufend an Fortschritt, Regeneration und Alltag des Nutzers anpasst ("lernt den Nutzer kennen").

---

## 1. Stack-Entscheidungen

- Frontend: React oder Vue als Web-App, installierbar als PWA.
- App-Wrapper: **Capacitor** (damit Health Connect aus der App erreichbar ist; reine Browser-App kann das nicht).
- Backend: **Supabase** (Postgres + Auth + Row-Level-Security). Spart egenes Backend.
- Watch-Daten: Xiaomi-Uhr → Mi Fitness App → **Health Connect** → Capacitor-Health-Connect-Plugin → Backend.
  - **Achtung:** Google Fit REST API wird Ende 2026 abgeschaltet – nicht verwenden.
  - Health Connect: Community-Plugin nutzen oder kleines eigenes Kotlin-Modul (~100 Zeilen).
- Fallback (immer Pflicht): manuelles Logging in der App (Gewicht, Wdh, RIR pro Satz).

## 2. Datenfluss

1. Watch zeichnet freies Training auf → Mi Fitness → Health Connect (Schlaf, HRV, HF, Schritte, Cardio-Sessions).
2. In der App trägt der Nutzer pro Satz ein: Übung, Gewicht, Wdh, RIR.
3. Backend berechnet daraus wöchentlich den nächsten Plan (plans / plan_items).

## 3. Datenbankschema (SQL, Supabase)

```sql
users(id uuid pk, ziel text, level text, trainingstage int, chronotyp text, created_at timestamptz)
exercises(id uuid pk, name text, kategorie text,  -- 'kraft' | 'cardio' | 'mobility'
          muskelgruppe text, equipment text)
plans(id uuid pk, user_id fk, woche int, phase text,  -- 'aufbau' | 'deload'
      status text, created_at timestamptz)
plan_items(id uuid pk, plan_id fk, exercise_id fk, tag int,
           satz int, wdh_min int, wdh_max int, gewicht numeric, rir_ziel numeric,
           dauer_min int, hf_ziel int)  -- cardio/mobility: dauer statt sätze
logs(id uuid pk, user_id fk, plan_item_id fk null, exercise_id fk, datum date,
     gewicht numeric, wdh int, rir numeric, rpe numeric,
     dauer_min int, hf_avg int, quelle text)  -- quelle: 'app' | 'watch'
body_metrics(id uuid pk, user_id fk, datum date, schlaf_h numeric, hrv_ms numeric,
             schritte int, gewicht_kg numeric, muskelkater int)  -- 0..3
user_params(user_id uuid pk fk, progressionsrate numeric default 0.025,
            acwr_hoch numeric default 1.3, rpe_limit numeric default 8.5,
            updated_at timestamptz)
```

## 4. Kernformeln

- RIR → RPE: `rpe = 10 - rir`
- Geschätztes 1RM (Brzycki, gültig bis ca. 10 Wdh): `e1rm = gewicht * 36 / (37 - wdh)`
- Satzbelastung (Kraft): `satz_load = gewicht * wdh * rpe / 10`
- Session-Belastung Kraft: Summe aller satz_load
- Cardio (TRIMP): `dauer_min * (hf_avg - hf_ruhe) / (hf_max - hf_ruhe)`
- Mobility: `dauer_min * 2` (niedrige Intensität, eigener Topf)
- Acute = Summe Belastung letzte 7 Tage; Chronic = Ø letzte 28 Tage
  (in den ersten 4 Wochen: Chronic = bisheriger Tages-Ø)
- `ACWR = acute / chronic`  → Sweet Spot 0,8–1,3; > 1,3 = Überlastung

## 5. Algorithmus

### 5.1 Progression pro Übung (nach jedem Satz-Log, „Double Progression")

```ts
const rpe = (rir: number) => 10 - rir;
const e1rm = (g: number, w: number) => g * 36 / (37 - w);

// nach jeder Übungseinheit:
if (alleSätze.imWdhBereich && rir <= rirZiel) {
  gewichtNeu = gewicht * (1 + user.progressionsrate);  // dann Wdh zurück auf wdh_min
} else {
  gewicht bleibt;                                                // nächstes Mal gleicher Versuch
}
```

### 5.2 Wochen-Update (einmal pro abgeschlossener Woche, neuer Plan)

```ts
function updateWeek(user, logs, bodyMetrics): Plan {
  const acwr = acute7d(logs) / chronic28d(logs);
  const rpeAvg = avg(logs.heuteWoche.map(l => l.rpe ?? rpe(l.rir)));
  const schlafAvg = avg(bodyMetrics.heuteWoche.map(b => b.schlaf_h));
  const katerAvg = avg(bodyMetrics.heuteWoche.map(b => b.muskelkater));
  const p = user.params;

  if (acwr > p.acwrHoch || rpeAvg > p.rpeLimit || schlafAvg < 6 || katerAvg > 2) {
    return deload(plan, 0.8);                       // Volumen * 0,8
  }
  if (zieleZweiWochenErreicht && acwr >= 0.8 && acwr <= 1.3) {
    p.progressionsrate = clamp(p.progressionsrate * 1.1, 0.01, 0.05);  // mitlernen
  }
  if (woche % 4 === 0) return deload(plan, 0.8);     // 3+1-Periodisierung, immer
  return plan;                                       // halten
}
```

### 5.3 Personalisierung (die „mitlernende“ Schicht)

`user_params` wird aus den letzten 4–8 Wochen aktualisiert: progressionsrate steigt bei
2+ erfolgreichen Wochen (Ziel erreicht, RPE moderat), sinkt bei Deload-Auslösung.
Persönliche ACWR-/RPE-Schwellen = gleitende Mittelwerte der Werte, bei denen der Nutzer
abbiegt. Kein neuronales Netz nötig.

### 5.4 Guardrails (immer aktiv, vor allem anderen)

- Schmerzen/Verletzung gemeldet → Übung sperren, Volumen halbieren.
- Neue Nutzer / Wiedereinsteiger: progressionsrate startet bei 0,015, erste 2 Wochen
  keine Steigerung bei Muskelkater > 1.
- Nie zwei aufeinanderfolgende Wochen steigern, wenn ACWR > 1,3.

## 6. Phasenplan

| Phase | Umfang | Baustein |
|---|---|---|
| MVP | Profil (Ziel, Level, Tage, Chronotyp) → 3+1-Plan → manuelles Logging → Double Progression | 5.1, 3+1 |
| V1 | Wochenregeln + Auto-Deload + body_metrics (manuell: Schlaf, Kater) | 5.2 |
| V2 | Watch-Daten via Health Connect (Schlaf, HRV, HF, Cardio-TRIMP) | Capacitor-Plugin |
| V3 | user_params-Lernen voll ausgebaut, Cardio/Mobility-Pläne, Gamification | 5.3 |

## 7. Offene Entscheidungen (vor MVP-Start klären)

- Split-Wahl: Ganzkörper (≤3 Tage) vs. Ober-/Unterkörper (≥4 Tage).
- Übungsdatenbank selbst pflegen (Name, Kategorie, Muskelgruppe, Equipment).
- RIR-Skala festlegen: 0–4 (0 = Muskelversagen).

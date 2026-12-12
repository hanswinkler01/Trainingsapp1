-- server/schema.sql — SQLite-Schema der Fitness-App (fitness.db)
-- Wird von server/db.ts beim ersten Start automatisch ausgeführt (CREATE IF NOT EXISTS).
-- Bestehende DBs werden von migrate() in db.ts auf dieses Schema gehoben.

PRAGMA journal_mode = WAL;   -- besseres Lese/Schreib-Verhalten (WAL-Dateien neben fitness.db)
PRAGMA foreign_keys = ON;    -- Referentielle Integrität (z. B. workout_logs.user_id -> users.id)

-- 0) Nutzer (Multi-User-Login wie in der Meal-Prep-App: E-Mail + bcrypt-Hash, JWT-Session)
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,                       -- bcrypt-Hash, nie Klartext
  name          TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 1) Nutzerprofil (ein Datensatz pro User, user_id UNIQUE)
CREATE TABLE IF NOT EXISTS user_profile (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id             INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  meso_cycle_index    INTEGER NOT NULL DEFAULT 1,     -- aktueller Mesozyklus (0-basiert intern, ab 1 = Ziel greift, N2)
  goal                TEXT NOT NULL DEFAULT 'general'
                      CHECK (goal IN ('muscle','fat_loss','general','recomp','maintenance','ausdauer')), -- V2: 'ausdauer' = Ausdauerziel (3x Cardio/Woche)
  sex                 TEXT CHECK (sex IN ('m','w')),
  age                 INTEGER,
  height_cm           REAL,
  weight_kg           REAL NOT NULL,                 -- aktuelles Körpergewicht
  body_fat_pct        REAL,                          -- geschätzt (optional, Katch-McArdle)
  pal                 REAL NOT NULL DEFAULT 1.55,     -- Aktivitätslevel (PAL-Faktor)
  calorie_target_kcal INTEGER NOT NULL,              -- tägliches Kalorienziel
  protein_g           INTEGER NOT NULL,              -- Makro-Ziele pro Tag
  carbs_g             INTEGER NOT NULL,
  fat_g               INTEGER NOT NULL,
  updated_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 1b) Übungs-Anleitungen (global, Seed aus server/exerciseDetails.data.js — Quelle: de.wikipedia.org, CC BY-SA 4.0)
CREATE TABLE IF NOT EXISTS exercise_details (
  exercise_id    TEXT PRIMARY KEY REFERENCES exercises(id) ON DELETE CASCADE,
  muscle_primary TEXT NOT NULL DEFAULT '',        -- Zielmuskelgruppe, z. B. 'Brust'
  howto          TEXT NOT NULL DEFAULT '',        -- Ausführung (Wikipedia-Lead + Abschnitt "Ausführung")
  tips           TEXT NOT NULL DEFAULT '',        -- Worauf achten (cue + ggf. "Häufige Fehler")
  source         TEXT NOT NULL DEFAULT '',        -- Quellen-URL je Übung
  license        TEXT NOT NULL DEFAULT '',        -- z. B. 'CC BY-SA 4.0 (de.wikipedia.org)'
  updated_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 2) Übungsdatenbank (global, wird bei leerer Tabelle von server/seedExercises.js gefüllt)
--    V3: kategorie kraft|cardio|mobility (Spec §3); cardio/mobility haben muscle_group 'cardio'
--    bzw. echte Muskelgruppen mit Zeit-Ziel (target_reps '30-60s')
CREATE TABLE IF NOT EXISTS exercises (
  id            TEXT PRIMARY KEY,                    -- Slug, z. B. 'barbell_bench'
  name          TEXT NOT NULL,                       -- z. B. 'Bankdrücken Langhantel'
  muscle_group  TEXT NOT NULL CHECK (muscle_group IN ('chest','back','legs','shoulders','arms','core','cardio')),
  muscle_secondary TEXT CHECK (muscle_secondary IS NULL OR muscle_secondary IN ('chest','back','legs','shoulders','arms','core','cardio')), -- V2a: sekundär angesprochene Muskelgruppe (für Austauschübungen)
  category      TEXT NOT NULL CHECK (category IN ('compound','isolation')),  -- Grundübung / Isolationsübung
  kategorie     TEXT NOT NULL DEFAULT 'kraft' CHECK (kategorie IN ('kraft','cardio','mobility')),
  equipment     TEXT NOT NULL CHECK (equipment IN ('barbell','dumbbell','machine','cable','bodyweight')),
  default_sets  INTEGER NOT NULL DEFAULT 3,          -- Standard-Satzanzahl
  target_reps   TEXT NOT NULL DEFAULT '8-12',        -- Wdh-Ziel als Bereich, z. B. '8-12' oder '30-60s'
  target_rir    INTEGER NOT NULL DEFAULT 2,          -- Ziel-RIR pro Satz
  cue           TEXT NOT NULL DEFAULT ''             -- 1 kurzer Satz zur sauberen Ausführung
);

-- 3) Workout-Logs: ein Datensatz pro absolviertem Satz (pro User)
--    UNIQUE (user_id, date, exercise_id, set_index): ein Satz = ein Datensatz,
--    POST /api/workouts/logs ist damit ein Upsert (erneutes Loggen korrigiert den Satz).
CREATE TABLE IF NOT EXISTS workout_logs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date        TEXT NOT NULL,                         -- ISO-Datum yyyy-mm-dd
  exercise_id TEXT NOT NULL REFERENCES exercises(id),
  set_index   INTEGER NOT NULL DEFAULT 1,            -- Nummer des Satzes innerhalb der Übung
  weight_kg   REAL NOT NULL DEFAULT 0,               -- 0 = Körpergewichtsübung
  reps        INTEGER NOT NULL,                      -- geschaffte Wiederholungen
  rir         INTEGER,                               -- Reps in Reserve (NULL = nicht erfasst)
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, date, exercise_id, set_index)
);
CREATE INDEX IF NOT EXISTS idx_workout_logs_date ON workout_logs(date);
CREATE INDEX IF NOT EXISTS idx_workout_logs_exercise ON workout_logs(exercise_id);

-- 4) Ernährungs-Logs: ein Datensatz pro Mahlzeit/Eintrag (pro User)
CREATE TABLE IF NOT EXISTS nutrition_logs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date       TEXT NOT NULL,                          -- ISO-Datum yyyy-mm-dd
  meal       TEXT NOT NULL,                          -- z. B. 'Frühstück', 'Abendessen'
  name       TEXT NOT NULL DEFAULT '',               -- Bezeichnung, z. B. 'Hähnchen mit Reis'
  kcal       REAL NOT NULL,
  protein_g  REAL NOT NULL DEFAULT 0,
  carbs_g    REAL NOT NULL DEFAULT 0,
  fat_g      REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_nutrition_logs_date ON nutrition_logs(date);

-- 5) Trainingstage (0 = Montag .. 6 = Sonntag) — pro User in den Einstellungen wählbar
CREATE TABLE IF NOT EXISTS training_days (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  weekday INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  label   TEXT NOT NULL DEFAULT '',            -- z. B. 'Training A'
  PRIMARY KEY (user_id, weekday)
);

-- 6) Verschiebungen: Datum -> weekday des Trainings, das an diesem Tag stattdessen
--    geplant ist (-1 = Ruhetag an diesem Datum) — pro User
CREATE TABLE IF NOT EXISTS training_overrides (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date    TEXT NOT NULL,                       -- ISO yyyy-mm-dd
  weekday INTEGER NOT NULL,                    -- 0..6 = Trainingstag, -1 = Ruhetag
  PRIMARY KEY (user_id, date)
);

-- 7) Equipment-Auswahl pro User — Übungen werden danach gefiltert (leer = alle verfügbar)
CREATE TABLE IF NOT EXISTS user_equipment (
  user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  equipment TEXT NOT NULL CHECK (equipment IN ('barbell','dumbbell','machine','cable','bodyweight')),
  PRIMARY KEY (user_id, equipment)
);

-- 8) Übungs-Tausch an einem Tag (from -> to) — wirkt auf /api/workouts/today
CREATE TABLE IF NOT EXISTS workout_swaps (
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date          TEXT NOT NULL,                       -- ISO yyyy-mm-dd
  from_exercise TEXT NOT NULL REFERENCES exercises(id),
  to_exercise   TEXT NOT NULL REFERENCES exercises(id),
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, date, from_exercise)
);

-- 9) Aus einem Trainingstag entfernte Übungen (pro User + Datum, NICHT aus der DB) — "keine Lust drauf"
CREATE TABLE IF NOT EXISTS workout_drops (
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date        TEXT NOT NULL,                         -- ISO yyyy-mm-dd
  exercise_id TEXT NOT NULL REFERENCES exercises(id),
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, date, exercise_id)
);

-- 10) Wochenplan: Übungen pro User + Trainingstag (Wochentag) — Split aus splitFor() (Push/Pull/Beine/…)
--     wird bei Registrierung, Änderung der Trainingstage oder des Equipments neu generiert
--     V3: dauer_min/hf_ziel für geplante Cardio-Einheiten (sonst NULL)
CREATE TABLE IF NOT EXISTS plan_exercises (
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  weekday     INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  exercise_id TEXT NOT NULL REFERENCES exercises(id),
  position    INTEGER NOT NULL DEFAULT 0,          -- Reihenfolge im Trainingstag
  label       TEXT NOT NULL DEFAULT '',             -- Split-Label, z. B. 'Push' (gleich je weekday)
  dauer_min   INTEGER,                              -- V3 Cardio: geplante Dauer in Minuten
  hf_ziel     INTEGER,                              -- V3 Cardio: Ziel-HF (bpm)
  PRIMARY KEY (user_id, weekday, exercise_id)
);
CREATE INDEX IF NOT EXISTS idx_plan_exercises_user ON plan_exercises(user_id, weekday);

-- 11) Gewichts-Verlauf: ein Datensatz pro User und Tag (Upsert) — tägliches Wiegen
CREATE TABLE IF NOT EXISTS weight_logs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date       TEXT NOT NULL,                    -- ISO yyyy-mm-dd
  weight_kg  REAL NOT NULL CHECK (weight_kg > 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, date)
);

-- 12) Übungs-Reihenfolge pro konkretem Datum (Drag & Drop in der Vorschau) —
--     überschreibt für dieses Datum die Reihenfolge aus plan_exercises.position.
--     Sessionübergreifend gespeichert; ohne Einträge gilt weiterhin plan_exercises.position.
CREATE TABLE IF NOT EXISTS workout_order (
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date        TEXT NOT NULL,                    -- ISO yyyy-mm-dd
  exercise_id TEXT NOT NULL REFERENCES exercises(id),
  position    INTEGER NOT NULL,                -- 0-basiert, Lücken erlaubt
  PRIMARY KEY (user_id, date, exercise_id)
);
CREATE INDEX IF NOT EXISTS idx_workout_order_user ON workout_order(user_id, date);

-- 13) Zusätzliche Splits an einem Datum („Nicht geschafft" legt das Training auf den
--     Folgetag — dort ggf. ZUSÄTZLICH zum ohnehin geplanten Training, nichts geht verloren)
CREATE TABLE IF NOT EXISTS training_extra_days (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date    TEXT NOT NULL,                       -- ISO yyyy-mm-dd
  weekday INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  PRIMARY KEY (user_id, date, weekday)
);

-- 14) body_metrics: tägliche Regenerations-/Belastungs-Metriken pro User (Spec §3).
--     V1: manuell in der App (Schlaf, Muskelkater); V2: zusätzlich via Health Connect
--     (quelle 'watch'). Upsert pro Tag.
CREATE TABLE IF NOT EXISTS body_metrics (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date        TEXT NOT NULL,                       -- ISO yyyy-mm-dd
  schlaf_h    REAL,                                -- Schlafdauer in Stunden
  hrv_ms      REAL,                                -- Herzfrequenzvariabilität in ms
  schritte    INTEGER,                             -- Schritte des Tages
  gewicht_kg  REAL,                                -- Körpergewicht (optional, Spiegel zu weight_logs)
  muskelkater INTEGER CHECK (muskelkater BETWEEN 0 AND 3),  -- 0 = keiner .. 3 = stark
  quelle      TEXT NOT NULL DEFAULT 'app',         -- 'app' (manuell) | 'watch' (V2)
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, date)
);
CREATE INDEX IF NOT EXISTS idx_body_metrics_user ON body_metrics(user_id, date);

-- 15) user_params: mitlernende Parameter pro User (Spec §3 / §5.3) — Defaults aus der Spec
CREATE TABLE IF NOT EXISTS user_params (
  user_id         INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  progressionsrate REAL NOT NULL DEFAULT 0.025,
  acwr_hoch       REAL NOT NULL DEFAULT 1.3,
  rpe_limit       REAL NOT NULL DEFAULT 8.5,
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 16) plan_weeks: Entscheidungen des Wochen-Updates (Spec §5.2 — Gegenstück zur
--     plans-Tabelle der Spec: woche / phase aufbau|deload / status). Eine Zeile pro
--     Woche (week_start = Montag), UNIQUE -> POST /week-update ist idempotent.
CREATE TABLE IF NOT EXISTS plan_weeks (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_start    TEXT NOT NULL,                     -- Montag der Woche, ISO yyyy-mm-dd
  woche         INTEGER NOT NULL,                  -- 1-basierte Wochennummer seit Registrierung
  phase         TEXT NOT NULL CHECK (phase IN ('aufbau','deload')),
  volume_factor REAL NOT NULL DEFAULT 1,           -- Deload: 0,8
  acwr          REAL,                              -- ACWR der Woche (null = keine Last)
  reasons       TEXT NOT NULL DEFAULT '[]',        -- JSON-Array der Deload-/Anpassungs-Gründe
  decision      TEXT NOT NULL DEFAULT '{}',        -- JSON: komplettes updateWeek-Ergebnis
  status        TEXT NOT NULL DEFAULT 'aktiv' CHECK (status IN ('aktiv','archiviert')),
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, week_start)
);
CREATE INDEX IF NOT EXISTS idx_plan_weeks_user ON plan_weeks(user_id, woche);

-- 17) exercise_locks: Guardrail Schmerzen/Verletzung (Spec §5.4) — Übung wird
--     gesperrt (kommt nicht in den Tagesplan) und das Volumen halbiert
CREATE TABLE IF NOT EXISTS exercise_locks (
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  exercise_id TEXT NOT NULL REFERENCES exercises(id),
  reason      TEXT NOT NULL DEFAULT 'Schmerzen/Verletzung',
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, exercise_id)
);

-- 18) muscle_params: per-Muskelgruppen-Lernen (V3) — eigene progressionsrate pro Muskelgruppe,
--     gelernt aus Zielerreichung der letzten Wochen (Spec §5.3 erweitert)
CREATE TABLE IF NOT EXISTS muscle_params (
  user_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  muscle_group     TEXT NOT NULL,
  progressionsrate REAL NOT NULL DEFAULT 0.025,
  success_ratio    REAL,                              -- letzter Stand Zielerreichung 0..1
  sets             INTEGER NOT NULL DEFAULT 0,         -- Sätze im Lernfenster
  updated_at       TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, muscle_group)
);

-- 19) cardio_logs: Cardio-Sessions (V2, Spec §3 logs.dauer_min/hf_avg) — Quelle Watch
--     (Health Connect) oder manuell. Fließt als TRIMP in die Tages-Belastung (ACWR) ein.
CREATE TABLE IF NOT EXISTS cardio_logs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date       TEXT NOT NULL,                       -- ISO yyyy-mm-dd
  dauer_min  REAL NOT NULL CHECK (dauer_min > 0),
  hf_avg     REAL,                                -- Ø Herzfrequenz der Session (null = unbekannt)
  gefuehl    INTEGER CHECK (gefuehl BETWEEN 1 AND 5), -- V2a: Gefühl 1–5 (optional, manuelles Logging)
  quelle     TEXT NOT NULL DEFAULT 'watch',       -- 'watch' (Health Connect) | 'app' (manuell)
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_cardio_logs_user ON cardio_logs(user_id, date);

-- 20) mobility_logs: Mobility-Sessions (V2a, Spec: Logging Dauer + Kater 0–3) — fließen als
--     dauer_min × 2 in die Tages-Belastung (mobilityLoad) ein. Kater wird zusätzlich als
--     body_metrics.muskelkater des Tages gespiegelt (Wochen-Update Deload-Regel Kater-Ø > 2).
CREATE TABLE IF NOT EXISTS mobility_logs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date        TEXT NOT NULL,                      -- ISO yyyy-mm-dd
  exercise_id TEXT REFERENCES exercises(id),      -- geplante Mobility-Übung (null = freie Session)
  dauer_min   REAL NOT NULL CHECK (dauer_min > 0),
  kater       INTEGER CHECK (kater BETWEEN 0 AND 3), -- Muskelkater 0–3 zum Zeitpunkt der Session (optional)
  quelle      TEXT NOT NULL DEFAULT 'app',        -- 'app' (manuell); Watch liefert keine Mobility-Sessions
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_mobility_logs_user ON mobility_logs(user_id, date);

-- 21) workout_adds: ad-hoc zur Trainingseinheit hinzugefügte Übungen (pro User + Datum,
--     z. B. "heute Lust auf …") — wird in dayPlan an den Tagesplan angehängt.
--     Entfernen läuft über die bestehenden workout_drops.
CREATE TABLE IF NOT EXISTS workout_adds (
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date        TEXT NOT NULL,                       -- ISO yyyy-mm-dd
  exercise_id TEXT NOT NULL REFERENCES exercises(id),
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, date, exercise_id)
);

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
                      CHECK (goal IN ('muscle','fat_loss','general','recomp','maintenance')),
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
CREATE TABLE IF NOT EXISTS exercises (
  id            TEXT PRIMARY KEY,                    -- Slug, z. B. 'barbell_bench'
  name          TEXT NOT NULL,                       -- z. B. 'Bankdrücken Langhantel'
  muscle_group  TEXT NOT NULL CHECK (muscle_group IN ('chest','back','legs','shoulders','arms','core')),
  category      TEXT NOT NULL CHECK (category IN ('compound','isolation')),  -- Grundübung / Isolationsübung
  equipment     TEXT NOT NULL CHECK (equipment IN ('barbell','dumbbell','machine','cable','bodyweight')),
  default_sets  INTEGER NOT NULL DEFAULT 3,          -- Standard-Satzanzahl
  target_reps   TEXT NOT NULL DEFAULT '8-12',        -- Wdh-Ziel als Bereich, z. B. '8-12'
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
CREATE TABLE IF NOT EXISTS plan_exercises (
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  weekday     INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  exercise_id TEXT NOT NULL REFERENCES exercises(id),
  position    INTEGER NOT NULL DEFAULT 0,          -- Reihenfolge im Trainingstag
  label       TEXT NOT NULL DEFAULT '',             -- Split-Label, z. B. 'Push' (gleich je weekday)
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

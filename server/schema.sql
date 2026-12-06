-- server/schema.sql — SQLite-Schema der Fitness-App (fitness.db)
-- Wird von server/db.ts beim ersten Start automatisch ausgeführt (CREATE IF NOT EXISTS).

PRAGMA journal_mode = WAL;   -- besseres Lese/Schreib-Verhalten (WAL-Dateien neben fitness.db)
PRAGMA foreign_keys = ON;    -- Referentielle Integrität (workout_logs.exercise_id -> exercises.id)

-- 1) Nutzerprofil (Singleton: genau ein Datensatz, id = 1)
CREATE TABLE IF NOT EXISTS user_profile (
  id                  INTEGER PRIMARY KEY CHECK (id = 1),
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

-- 2) Übungsdatenbank (wird bei leerer Tabelle von server/seedExercises.js gefüllt)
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

-- 3) Workout-Logs: ein Datensatz pro absolviertem Satz
CREATE TABLE IF NOT EXISTS workout_logs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  date        TEXT NOT NULL,                         -- ISO-Datum yyyy-mm-dd
  exercise_id TEXT NOT NULL REFERENCES exercises(id),
  set_index   INTEGER NOT NULL DEFAULT 1,            -- Nummer des Satzes innerhalb der Übung
  weight_kg   REAL NOT NULL DEFAULT 0,               -- 0 = Körpergewichtsübung
  reps        INTEGER NOT NULL,                      -- geschaffte Wiederholungen
  rir         INTEGER,                               -- Reps in Reserve (NULL = nicht erfasst)
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_workout_logs_date ON workout_logs(date);
CREATE INDEX IF NOT EXISTS idx_workout_logs_exercise ON workout_logs(exercise_id);

-- 4) Ernährungs-Logs: ein Datensatz pro Mahlzeit/Eintrag
CREATE TABLE IF NOT EXISTS nutrition_logs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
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

-- 5) Trainingstage (0 = Montag .. 6 = Sonntag) — in den Einstellungen wählbar
CREATE TABLE IF NOT EXISTS training_days (
  weekday INTEGER PRIMARY KEY CHECK (weekday BETWEEN 0 AND 6),
  label   TEXT NOT NULL DEFAULT ''            -- z. B. 'Training A'
);

-- 6) Verschiebungen: Datum -> weekday des Trainings, das an diesem Tag stattdessen
--    geplant ist (-1 = Ruhetag an diesem Datum)
CREATE TABLE IF NOT EXISTS training_overrides (
  date    TEXT PRIMARY KEY,                    -- ISO yyyy-mm-dd
  weekday INTEGER NOT NULL                     -- 0..6 = Trainingstag, -1 = Ruhetag
);

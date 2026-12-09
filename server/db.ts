import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { seedExercisesIfEmpty } from './seedExercises.js';
import { seedExerciseDetailsIfEmpty } from './seedExerciseDetails.js';

/**
 * server/db.ts — SQLite-Datenbank-Setup (fitness.db).
 *
 * - Datenbankdatei liegt im Projekt-Root: <root>/fitness.db
 *   (Pfad per Umgebungsvariable FITNESS_DB überschreibbar, z. B. für Docker-Volumes:
 *    FITNESS_DB=/data/fitness.db)
 * - Schema aus schema.sql wird beim ersten Start automatisch angelegt.
 * - migrate() hebt bestehende (Single-User-)DBs auf das Multi-User-Schema an:
 *   user_id-Spalten werden ergänzt bzw. Tabellen mit Verbund-PK neu aufgebaut,
 *   vorhandene Daten bleiben erhalten (user_id NULL, siehe assignLegacyData).
 * - assignLegacyData(): Sobald der erste User registriert ist, werden alle
 *   legacy Daten (user_id IS NULL) diesem ersten User zugeordnet und er bekommt
 *   Default-Trainingstage (Mo/Mi/Fr), falls er keine hat.
 * - Ist die Tabelle `exercises` leer, seedet server/seedExercises.js automatisch
 *   die 40 Grundübungen (nur bei leerer Tabelle — bestehende Daten bleiben erhalten).
 * - Aufruf allein (`node server/db.ts`) initialisiert nur die Datenbank.
 */

const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SERVER_DIR, '..');

export const DB_PATH = path.resolve(PROJECT_ROOT, process.env.FITNESS_DB ?? 'fitness.db');

let db: DatabaseSync | null = null;

/** Liefert die offene DB-Verbindung (legt Schema + Migration beim ersten Aufruf an). */
export function getDb(): DatabaseSync {
  if (db) return db;
  db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  const schema = readFileSync(path.join(SERVER_DIR, 'schema.sql'), 'utf8');
  db.exec(schema);
  migrate(db);
  seedExercisesIfEmpty(db); // 40 Grundübungen, nur wenn `exercises` leer ist
  seedExerciseDetailsIfEmpty(db); // Übungs-Anleitungen (Wikipedia), nur wenn `exercise_details` leer ist
  assignLegacyData(db); // legacy Daten (user_id NULL) dem ersten User zuordnen
  return db;
}

// ---------------------------------------------------------------------------
// Migration Single-User -> Multi-User
// ---------------------------------------------------------------------------

function hasColumn(database: DatabaseSync, table: string, column: string): boolean {
  const cols = database.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  return cols.some((c) => c.name === column);
}

/**
 * Hebt ein bestehendes Schema auf user_id-Scoping an.
 * - workout_logs / nutrition_logs: Spalte per ALTER TABLE ADD COLUMN ergänzen
 *   (in SQLite erlaubt, wenn DEFAULT NULL und keine PK/UNIQUE an der Spalte).
 * - user_profile / training_days / training_overrides: Tabelle neu aufbauen
 *   (PK um user_id erweitern), Daten übernehmen (user_id = NULL).
 * - Danach die user-Indizes anlegen (für alte DBs erst jetzt möglich).
 */
export function migrate(database: DatabaseSync): void {
  // Einfache Spalten-Ergänzung
  for (const table of ['workout_logs', 'nutrition_logs']) {
    if (!hasColumn(database, table, 'user_id')) {
      database.exec(`ALTER TABLE ${table} ADD COLUMN user_id INTEGER REFERENCES users(id) ON DELETE CASCADE`);
    }
  }
  // Mesozyklus-Index am Profil (Default 1 = Zyklus-Ziel greift sofort, N2)
  if (hasColumn(database, 'user_profile', 'user_id') && !hasColumn(database, 'user_profile', 'meso_cycle_index')) {
    database.exec(`ALTER TABLE user_profile ADD COLUMN meso_cycle_index INTEGER NOT NULL DEFAULT 1`);
  }

  // Tabellen mit Verbund-PK neu aufbauen.
  // user_id in den _new-Tabellen bewusst NULLABLE: Beim Kopieren der Alt-Daten ist
  // user_id noch NULL (NOT NULL würde die Migration abbrechen — Constraint-Fehler);
  // assignLegacyData() füllt die user_id später, sobald der erste User existiert.
  if (!hasColumn(database, 'user_profile', 'user_id')) {
    database.exec(`
      DROP TABLE IF EXISTS user_profile_new;
      CREATE TABLE user_profile_new (
        id                  INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id             INTEGER UNIQUE REFERENCES users(id) ON DELETE CASCADE,
        meso_cycle_index    INTEGER NOT NULL DEFAULT 1,
        goal                TEXT NOT NULL DEFAULT 'general'
                            CHECK (goal IN ('muscle','fat_loss','general','recomp','maintenance')),
        sex                 TEXT CHECK (sex IN ('m','w')),
        age                 INTEGER,
        height_cm           REAL,
        weight_kg           REAL NOT NULL,
        body_fat_pct        REAL,
        pal                 REAL NOT NULL DEFAULT 1.55,
        calorie_target_kcal INTEGER NOT NULL,
        protein_g           INTEGER NOT NULL,
        carbs_g             INTEGER NOT NULL,
        fat_g               INTEGER NOT NULL,
        updated_at          TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO user_profile_new (user_id, meso_cycle_index, goal, sex, age, height_cm, weight_kg, body_fat_pct, pal,
                                    calorie_target_kcal, protein_g, carbs_g, fat_g, updated_at)
      SELECT NULL, 1, goal, sex, age, height_cm, weight_kg, body_fat_pct, pal,
             calorie_target_kcal, protein_g, carbs_g, fat_g, updated_at
      FROM user_profile;
      DROP TABLE user_profile;
      ALTER TABLE user_profile_new RENAME TO user_profile;
    `);
  }

  if (!hasColumn(database, 'training_days', 'user_id')) {
    database.exec(`
      DROP TABLE IF EXISTS training_days_new;
      CREATE TABLE training_days_new (
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        weekday INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
        label   TEXT NOT NULL DEFAULT '',
        PRIMARY KEY (user_id, weekday)
      );
      INSERT INTO training_days_new (user_id, weekday, label) SELECT NULL, weekday, label FROM training_days;
      DROP TABLE training_days;
      ALTER TABLE training_days_new RENAME TO training_days;
    `);
  }

  if (!hasColumn(database, 'training_overrides', 'user_id')) {
    database.exec(`
      DROP TABLE IF EXISTS training_overrides_new;
      CREATE TABLE training_overrides_new (
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        date    TEXT NOT NULL,
        weekday INTEGER NOT NULL,
        PRIMARY KEY (user_id, date)
      );
      INSERT INTO training_overrides_new (user_id, date, weekday) SELECT NULL, date, weekday FROM training_overrides;
      DROP TABLE training_overrides;
      ALTER TABLE training_overrides_new RENAME TO training_overrides;
    `);
  }

  // User-Indizes (erst nach Spalten-Ergänzung möglich)
  database.exec(`
    CREATE INDEX IF NOT EXISTS idx_workout_logs_user ON workout_logs(user_id, date);
    CREATE INDEX IF NOT EXISTS idx_nutrition_logs_user ON nutrition_logs(user_id, date);
    CREATE INDEX IF NOT EXISTS idx_weight_logs_user ON weight_logs(user_id, date);
  `);

  // Doppelte Satz-Logs aus Altbestand entfernen (ältere Versionen hatten keine
  // UNIQUE-Regel), dann eindeutigen Index anlegen — POST /logs ist damit ein Upsert.
  database.exec(`
    DELETE FROM workout_logs WHERE id NOT IN (
      SELECT MIN(id) FROM workout_logs GROUP BY user_id, date, exercise_id, set_index
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_workout_logs_set_unique
      ON workout_logs(user_id, date, exercise_id, set_index);
  `);
}

/**
 * Legacy-Daten (user_id IS NULL) dem ersten registrierten User zuordnen,
 * damit der Besitzer seine bisherigen Daten behält, sobald er sich registriert.
 */
export function assignLegacyData(database: DatabaseSync): void {
  const { n } = database.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number };
  if (n === 0) return;
  const { uid } = database.prepare('SELECT MIN(id) AS uid FROM users').get() as { uid: number };
  for (const table of ['user_profile', 'workout_logs', 'nutrition_logs', 'training_days', 'training_overrides', 'weight_logs']) {
    if (hasColumn(database, table, 'user_id')) {
      database.prepare(`UPDATE ${table} SET user_id = ? WHERE user_id IS NULL`).run(uid);
    }
  }
  ensureTrainingDays(database, uid);
  ensureEquipment(database, uid);
}

/** Alle 5 Equipment-Typen für einen User eintragen — nur wenn noch keine Auswahl existiert. */
export function ensureEquipment(database: DatabaseSync, userId: number): void {
  const { n } = database.prepare('SELECT COUNT(*) AS n FROM user_equipment WHERE user_id = ?').get(userId) as { n: number };
  if (n > 0) return;
  const stmt = database.prepare('INSERT INTO user_equipment (user_id, equipment) VALUES (?, ?)');
  for (const eq of ALL_EQUIPMENT) stmt.run(userId, eq);
}

/** Alle bekannten Equipment-Typen (müssen zum CHECK in schema.sql passen). */
export const ALL_EQUIPMENT = ['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight'] as const;

/** Default-Trainingstage (Mo, Mi, Fr) für einen User — nur wenn er noch keine hat. */
export function ensureTrainingDays(database: DatabaseSync, userId: number): void {
  const { n } = database.prepare('SELECT COUNT(*) AS n FROM training_days WHERE user_id = ?').get(userId) as { n: number };
  if (n > 0) return;
  const stmt = database.prepare('INSERT INTO training_days (user_id, weekday, label) VALUES (?, ?, ?)');
  [0, 2, 4].forEach((wd, i) => stmt.run(userId, wd, `Training ${'ABCDEFG'[i]}`));
}

/** Alle Tabellennamen der DB (z. B. für den Health-Check). */
export function listTables(database: DatabaseSync): string[] {
  const rows = database
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
    .all() as { name: string }[];
  return rows.map((r) => r.name);
}

// Direkt aufgerufen (`node server/db.ts`): DB anlegen + migrieren + seeded, dann Ende.
if (process.argv[1] != null && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const database = getDb();
  console.log(`fitness.db initialisiert: ${DB_PATH}`);
  console.log(`Tabellen: ${listTables(database).join(', ')}`);
  const count = database.prepare('SELECT COUNT(*) AS n FROM exercises').get() as { n: number };
  console.log(`exercises geseedet: ${count.n} Übungen`);
}

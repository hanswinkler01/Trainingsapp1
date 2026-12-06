import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { seedExercisesIfEmpty } from './seedExercises.js';

/**
 * server/db.ts — SQLite-Datenbank-Setup (fitness.db).
 *
 * - Datenbankdatei liegt im Projekt-Root: <root>/fitness.db
 *   (Pfad per Umgebungsvariable FITNESS_DB überschreibbar, z. B. für Docker-Volumes:
 *    FITNESS_DB=/data/fitness.db)
 * - Schema aus schema.sql wird beim ersten Start automatisch angelegt.
 * - Ist die Tabelle `exercises` leer, seedet server/seedExercises.js automatisch
 *   die 40 Grundübungen (nur bei leerer Tabelle — bestehende Daten bleiben erhalten).
 * - Aufruf allein (`node server/db.ts`) initialisiert nur die Datenbank.
 */

const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SERVER_DIR, '..');

export const DB_PATH = path.resolve(PROJECT_ROOT, process.env.FITNESS_DB ?? 'fitness.db');

let db: DatabaseSync | null = null;

/** Liefert die offene DB-Verbindung (legt Schema beim ersten Aufruf an). */
export function getDb(): DatabaseSync {
  if (db) return db;
  db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  const schema = readFileSync(path.join(SERVER_DIR, 'schema.sql'), 'utf8');
  db.exec(schema);
  seedExercisesIfEmpty(db); // 40 Grundübungen, nur wenn `exercises` leer ist
  seedTrainingDays(db); // Default-Trainingstage Mo/Mi/Fr, nur wenn leer
  return db;
}

/** Default-Trainingstage (Mo, Mi, Fr) — nur wenn `training_days` leer ist. */
export function seedTrainingDays(database: DatabaseSync): void {
  const { n } = database.prepare('SELECT COUNT(*) AS n FROM training_days').get() as { n: number };
  if (n > 0) return;
  const stmt = database.prepare('INSERT INTO training_days (weekday, label) VALUES (?, ?)');
  [0, 2, 4].forEach((wd, i) => stmt.run(wd, `Training ${'ABCDEFG'[i]}`));
}

/** Alle Tabellennamen der DB (z. B. für den Health-Check). */
export function listTables(database: DatabaseSync): string[] {
  const rows = database
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
    .all() as { name: string }[];
  return rows.map((r) => r.name);
}

// Direkt aufgerufen (`node server/db.ts`): DB anlegen + seeded, dann Ende.
if (process.argv[1] != null && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const database = getDb();
  console.log(`fitness.db initialisiert: ${DB_PATH}`);
  console.log(`Tabellen: ${listTables(database).join(', ')}`);
  const count = database.prepare('SELECT COUNT(*) AS n FROM exercises').get() as { n: number };
  console.log(`exercises geseedet: ${count.n} Übungen`);
}

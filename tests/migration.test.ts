import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { migrate } from '../server/db.ts';
import { seedCardioMobilityIfMissing, seedMissingExercises, CARDIO_MOBILITY_SEED, EXERCISES_SEED } from '../server/seedExercises.js';

/**
 * Migrationstest: Alte DBs (ohne UNIQUE-Regel auf workout_logs) werden von
 * migrate() bereinigt — doppelte Satz-Logs fliegen raus, danach ist
 * (user_id, date, exercise_id, set_index) eindeutig, damit POST /logs ein
 * sauberer Upsert sein kann.
 */

function oldSchemaDb(file: string): DatabaseSync {
  const db = new DatabaseSync(file);
  // Minimaler "Altbestand": Tabellen ohne user_id bzw. ohne UNIQUE wie vor der Migration
  db.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, name TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE TABLE exercises (id TEXT PRIMARY KEY, name TEXT NOT NULL, muscle_group TEXT NOT NULL, category TEXT NOT NULL, equipment TEXT NOT NULL, default_sets INTEGER NOT NULL DEFAULT 3, target_reps TEXT NOT NULL DEFAULT '8-12', target_rir INTEGER NOT NULL DEFAULT 2, cue TEXT NOT NULL DEFAULT '');
    CREATE TABLE workout_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, date TEXT NOT NULL, exercise_id TEXT NOT NULL, set_index INTEGER NOT NULL DEFAULT 1, weight_kg REAL NOT NULL DEFAULT 0, reps INTEGER NOT NULL, rir INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE TABLE nutrition_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT NOT NULL, meal TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', kcal REAL NOT NULL, protein_g REAL NOT NULL DEFAULT 0, carbs_g REAL NOT NULL DEFAULT 0, fat_g REAL NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE TABLE user_profile (id INTEGER PRIMARY KEY AUTOINCREMENT, goal TEXT NOT NULL DEFAULT 'general', sex TEXT, age INTEGER, height_cm REAL, weight_kg REAL NOT NULL, body_fat_pct REAL, pal REAL NOT NULL DEFAULT 1.55, calorie_target_kcal INTEGER NOT NULL, protein_g INTEGER NOT NULL, carbs_g INTEGER NOT NULL, fat_g INTEGER NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE TABLE training_days (weekday INTEGER PRIMARY KEY, label TEXT NOT NULL DEFAULT '');
    CREATE TABLE training_overrides (date TEXT PRIMARY KEY, weekday INTEGER NOT NULL);
    CREATE TABLE weight_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, date TEXT NOT NULL, weight_kg REAL NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE (user_id, date));
  `);
  db.prepare("INSERT INTO users (email, password_hash, name) VALUES ('a@b.de', 'x', 'A')").run();
  db.prepare("INSERT INTO exercises (id, name, muscle_group, category, equipment) VALUES ('ex1', 'Test', 'chest', 'compound', 'barbell')").run();
  const ins = db.prepare('INSERT INTO workout_logs (user_id, date, exercise_id, set_index, weight_kg, reps, rir) VALUES (?, ?, ?, ?, ?, ?, ?)');
  // Duplikat: derselbe Satz zweimal geloggt (passierte vor dem UNIQUE-Upsert)
  ins.run(1, '2026-12-01', 'ex1', 1, 60, 10, 2);
  ins.run(1, '2026-12-01', 'ex1', 1, 62.5, 8, 2);
  ins.run(1, '2026-12-01', 'ex1', 2, 60, 10, 2);
  ins.run(1, '2026-12-02', 'ex1', 1, 60, 9, 2);
  return db;
}

describe('migrate(): workout_logs UNIQUE-Upsert', () => {
  it('entfernt doppelte Satz-Logs und legt den Unique-Index an', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'fitness-migration-test-'));
    try {
      const db = oldSchemaDb(path.join(dir, 'old.db'));
      migrate(db);
      const rows = db.prepare('SELECT date, set_index, weight_kg, reps FROM workout_logs ORDER BY date, set_index').all() as {
        date: string;
        set_index: number;
        weight_kg: number;
        reps: number;
      }[];
      // 4 eingefügt, 1 Duplikat entfernt -> 3 Zeilen; kleinster id bleibt (60 kg / 10 Wdh)
      expect(rows).toHaveLength(3);
      expect(rows[0]).toMatchObject({ date: '2026-12-01', set_index: 1, weight_kg: 60, reps: 10 });
      const idx = db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_workout_logs_set_unique'")
        .all();
      expect(idx).toHaveLength(1);
      // erneutes Einfügen desselben Satzes darf jetzt fehlschlagen (Upsert-Regel greift)
      expect(() =>
        db.prepare('INSERT INTO workout_logs (user_id, date, exercise_id, set_index, weight_kg, reps) VALUES (1, ?, ?, 1, 70, 5)').run('2026-12-01', 'ex1'),
      ).toThrow();
      db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

// V3: exercises-Migration (kategorie + muscle_group 'cardio') + Cardio/Mobility-Seed
describe('migrate(): V3 exercises kategorie + seedCardioMobilityIfMissing', () => {
  it('alte exercises-Tabelle wird um kategorie erweitert, Altbestand bleibt kraft', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'fitness-v3-test-'));
    try {
      const db = oldSchemaDb(path.join(dir, 'old.db'));
      migrate(db);
      // Spalte da, Altbestand kategorie='kraft'
      const cols = (db.prepare('PRAGMA table_info(exercises)').all() as { name: string }[]).map((c) => c.name);
      expect(cols).toContain('kategorie');
      const row = db.prepare("SELECT id, kategorie FROM exercises WHERE id = 'ex1'").get() as { kategorie: string };
      expect(row.kategorie).toBe('kraft');
      // CHECK erlaubt jetzt muscle_group 'cardio'
      db.prepare(
        "INSERT INTO exercises (id, name, muscle_group, category, kategorie, equipment) VALUES ('run', 'Laufen', 'cardio', 'isolation', 'cardio', 'bodyweight')",
      ).run();
      // Seed fügt Cardio/Mobility per INSERT OR IGNORE nach, ohne Duplikate
      const r1 = seedCardioMobilityIfMissing(db);
      expect(r1.inserted).toBe(CARDIO_MOBILITY_SEED.length - 1); // 'run' existiert schon
      const r2 = seedCardioMobilityIfMissing(db); // idempotent
      expect(r2.inserted).toBe(0);
      const { n } = db.prepare('SELECT COUNT(*) AS n FROM exercises').get() as { n: number };
      expect(n).toBe(1 + CARDIO_MOBILITY_SEED.length);
      db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('plan_exercises bekommt dauer_min/hf_ziel (wenn Tabelle existiert)', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'fitness-v3b-test-'));
    try {
      const db = oldSchemaDb(path.join(dir, 'old.db'));
      db.exec(
        'CREATE TABLE plan_exercises (user_id INTEGER, weekday INTEGER, exercise_id TEXT, position INTEGER DEFAULT 0, label TEXT DEFAULT \'\', PRIMARY KEY (user_id, weekday, exercise_id))',
      );
      migrate(db);
      const cols = (db.prepare('PRAGMA table_info(plan_exercises)').all() as { name: string }[]).map((c) => c.name);
      expect(cols).toContain('dauer_min');
      expect(cols).toContain('hf_ziel');
      db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

// V2a: cardio_logs.gefuehl + user_profile goal 'ausdauer'
describe('migrate(): V2a cardio_logs.gefuehl + user_profile goal ausdauer', () => {
  it('cardio_logs bekommt gefuehl (1–5), user_profile erlaubt goal=ausdauer, Altbestand bleibt erhalten', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'fitness-v2a-test-'));
    try {
      const db = oldSchemaDb(path.join(dir, 'old.db'));
      // Altstände: cardio_logs ohne gefuehl, user_profile mit alter CHECK (ohne 'ausdauer')
      db.exec(`
        CREATE TABLE cardio_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, date TEXT NOT NULL, dauer_min REAL NOT NULL, hf_avg REAL, quelle TEXT NOT NULL DEFAULT 'watch', created_at TEXT NOT NULL DEFAULT (datetime('now')));
        INSERT INTO cardio_logs (user_id, date, dauer_min, hf_avg, quelle) VALUES (1, '2026-12-10', 30, 140, 'watch');
      `);
      migrate(db);
      // gefuehl-Spalte da, Alt-Zeile erhalten
      const cols = (db.prepare('PRAGMA table_info(cardio_logs)').all() as { name: string }[]).map((c) => c.name);
      expect(cols).toContain('gefuehl');
      const row = db.prepare('SELECT dauer_min, hf_avg, gefuehl FROM cardio_logs').get() as { dauer_min: number; gefuehl: unknown };
      expect(row.dauer_min).toBe(30);
      expect(row.gefuehl).toBeNull();
      // gefuehl 1–5 geht, 0/6 nicht
      db.prepare("INSERT INTO cardio_logs (user_id, date, dauer_min, gefuehl, quelle) VALUES (1, '2026-12-11', 25, 4, 'app')").run();
      expect(() =>
        db.prepare("INSERT INTO cardio_logs (user_id, date, dauer_min, gefuehl, quelle) VALUES (1, '2026-12-12', 25, 6, 'app')").run(),
      ).toThrow();
      // user_profile: alter CHECK ohne 'ausdauer' -> Rebuild; danach geht goal='ausdauer'
      const sql = (db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='user_profile'").get() as { sql: string }).sql;
      expect(sql).toContain('ausdauer');
      db.prepare(
        "INSERT INTO user_profile (user_id, meso_cycle_index, goal, weight_kg, calorie_target_kcal, protein_g, carbs_g, fat_g) VALUES (1, 1, 'ausdauer', 80, 2500, 130, 300, 80)",
      ).run();
      const prof = db.prepare("SELECT goal FROM user_profile WHERE user_id = 1").get() as { goal: string };
      expect(prof.goal).toBe('ausdauer');
      db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

// V2a Mobility-Ausbau: Seed-Daten der Mobility-Übungen valide
describe('CARDIO_MOBILITY_SEED (V2a Mobility-Ausbau)', () => {
  it('alle Einträge haben eindeutige ids, gültige kategorie/muscle_group; Mobility ist zeitbasiert', () => {
    const ids = CARDIO_MOBILITY_SEED.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length); // keine Duplikate im Seed
    const kraftIds = new Set(EXERCISES_SEED.map((e) => e.id));
    const MG = ['chest', 'back', 'legs', 'shoulders', 'arms', 'core', 'cardio'];
    for (const e of CARDIO_MOBILITY_SEED) {
      expect(['cardio', 'mobility']).toContain(e.kategorie);
      expect(MG).toContain(e.muscle_group);
      expect(e.cue.length).toBeGreaterThan(10);
      if (e.kategorie === 'mobility') {
        expect(e.target_reps).toMatch(/s$/); // Zeit-Ziel ('30-60s')
      }
    }
    // neue Mobility-Übungen kollidieren nicht mit Kraft-Ids (plank ist historisch in beiden Seeds,
    // in frischen DBs gewinnt der Kraft-Seed — INSERT OR IGNORE)
    const mobilityIds = CARDIO_MOBILITY_SEED.filter((e) => e.kategorie === 'mobility').map((e) => e.id);
    const newOnes = mobilityIds.filter((id) => id !== 'plank');
    for (const id of newOnes) expect(kraftIds.has(id)).toBe(false);
    // Ausbau tatsächlich da: deutlich mehr Mobility-Übungen als die ursprünglichen 8
    expect(mobilityIds.length).toBeGreaterThanOrEqual(20);
  });
});

// V2a: muscle_secondary + seedMissingExercises (neue Übungen in bestehende DBs nachziehen)
describe('migrate(): V2a muscle_secondary + seedMissingExercises', () => {
  it('exercises bekommt muscle_secondary; seedMissingExercises zieht neue Kraftübungen idempotent nach und füllt sekundäre Muskelgruppen', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'fitness-v2b-test-'));
    try {
      const db = oldSchemaDb(path.join(dir, 'old.db'));
      migrate(db);
      // Spalte da
      const cols = (db.prepare('PRAGMA table_info(exercises)').all() as { name: string }[]).map((c) => c.name);
      expect(cols).toContain('muscle_secondary');
      // Altbestand ex1 (chest) hat secondary NULL; SECONDARY_OVERRIDES greift nicht (id unbekannt)
      const r1 = seedMissingExercises(db);
      expect(r1.inserted).toBeGreaterThan(0); // alle Seed-Übungen außer ex1 neu
      expect(db.prepare("SELECT id FROM exercises WHERE id = 'incline_dumbbell_rear_delt_row'").get()).toBeTruthy();
      const rear = db.prepare("SELECT muscle_group, muscle_secondary, equipment FROM exercises WHERE id = 'incline_dumbbell_rear_delt_row'").get() as {
        muscle_group: string;
        muscle_secondary: string | null;
        equipment: string;
      };
      expect(rear).toMatchObject({ muscle_group: 'shoulders', muscle_secondary: 'back', equipment: 'dumbbell' });
      // idempotent: zweiter Lauf fügt nichts ein
      const r2 = seedMissingExercises(db);
      expect(r2.inserted).toBe(0);
      // SECONDARY_OVERRIDES: sekundäre Muskelgruppe gesetzt, nie überschrieben
      db.prepare("UPDATE exercises SET muscle_secondary = 'legs' WHERE id = 'barbell_bench'").run();
      const r3 = seedMissingExercises(db);
      const bench = db.prepare('SELECT muscle_secondary FROM exercises WHERE id = ?').get('barbell_bench') as { muscle_secondary: string };
      expect(bench.muscle_secondary).toBe('legs'); // manueller Wert bleibt
      db.prepare("UPDATE exercises SET muscle_secondary = NULL WHERE id = 'barbell_bench'").run();
      seedMissingExercises(db);
      const bench2 = db.prepare('SELECT muscle_secondary FROM exercises WHERE id = ?').get('barbell_bench') as { muscle_secondary: string };
      expect(bench2.muscle_secondary).toBe('shoulders'); // Override greift bei NULL
      db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

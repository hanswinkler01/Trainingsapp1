import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * server/seedExercises.js — Seed-Skript für die Übungsdatenbank.
 *
 * Füllt die Tabelle `exercises` mit den 40 wichtigsten Kraftübungen
 * (Brust, Rücken, Beine, Schultern, Arme, Core) auf Deutsch — ABER nur,
 * wenn die Tabelle noch leer ist (idempotent, bestehende Daten bleiben erhalten).
 *
 * Aufruf: `node server/seedExercises.js` (npm run db:seed)
 * Wird außerdem beim ersten Server-Start automatisch aus server/db.ts ausgeführt.
 */

const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SERVER_DIR, '..');
const DB_PATH = path.resolve(PROJECT_ROOT, process.env.FITNESS_DB ?? 'fitness.db');

/**
 * Die 40 Grundübungen.
 * Felder pro Übung: id, name, muscle_group, category (compound|isolation),
 * equipment (barbell|dumbbell|machine|cable|bodyweight), default_sets,
 * target_reps ('8-12'), target_rir, cue (Ausführungs-Hinweis).
 */
export const EXERCISES_SEED = [
  // --- Brust (chest) ---
  { id: 'barbell_bench', name: 'Bankdrücken Langhantel', muscle_group: 'chest', category: 'compound', equipment: 'barbell', default_sets: 4, target_reps: '6-10', target_rir: 2, cue: 'Brust raus, Schulterblätter zusammen, Stange kontrolliert zur unteren Brust.' },
  { id: 'dumbbell_bench', name: 'Bankdrücken Kurzhantel', muscle_group: 'chest', category: 'compound', equipment: 'dumbbell', default_sets: 3, target_reps: '8-12', target_rir: 2, cue: 'Rücken flach auf der Bank, Kurzhanteln kontrolliert bis über die Brust.' },
  { id: 'incline_dumbbell_press', name: 'Schrägbankdrücken Kurzhantel', muscle_group: 'chest', category: 'compound', equipment: 'dumbbell', default_sets: 3, target_reps: '8-12', target_rir: 2, cue: 'Bank auf 30–45°, Ellbogen ca. 45° vom Körper weg.' },
  { id: 'pushup', name: 'Liegestütz', muscle_group: 'chest', category: 'compound', equipment: 'bodyweight', default_sets: 3, target_reps: '10-15', target_rir: 2, cue: 'Körper wie eine Planke, Brust kontrolliert fast bis zum Boden.' },
  { id: 'cable_fly', name: 'Cable Flys', muscle_group: 'chest', category: 'isolation', equipment: 'cable', default_sets: 3, target_reps: '12-15', target_rir: 2, cue: 'Leichter Zug im Ellbogen halten, in der Mitte kurz zusammenführen.' },
  { id: 'machine_chest_press', name: 'Brustpresse (Maschine)', muscle_group: 'chest', category: 'compound', equipment: 'machine', default_sets: 3, target_reps: '10-12', target_rir: 2, cue: 'Rücken flach an der Lehne, kontrolliert drücken und halten.' },

  // --- Rücken (back) ---
  { id: 'deadlift', name: 'Kreuzheben Langhantel', muscle_group: 'back', category: 'compound', equipment: 'barbell', default_sets: 4, target_reps: '5-8', target_rir: 2, cue: 'Rücken gerade, Stange nah am Körper, Hüfte oben durchstrecken.' },
  { id: 'barbell_row', name: 'Langhantel Rudern vorgebeugt', muscle_group: 'back', category: 'compound', equipment: 'barbell', default_sets: 4, target_reps: '8-10', target_rir: 2, cue: 'Oberkörper ca. 45° nach vorne, Ellbogen eng am Körper zur Hüfte.' },
  { id: 'pullup', name: 'Klimmzug', muscle_group: 'back', category: 'compound', equipment: 'bodyweight', default_sets: 4, target_reps: '6-10', target_rir: 2, cue: 'Schulterblätter zuerst aktivieren, Kinn über die Stange ziehen.' },
  { id: 'lat_pulldown', name: 'Latzug zur Brust', muscle_group: 'back', category: 'compound', equipment: 'cable', default_sets: 3, target_reps: '10-12', target_rir: 2, cue: 'Brust raus, Stange kontrolliert zur oberen Brust ziehen.' },
  { id: 'dumbbell_row', name: 'Einarmiges Kurzhantelrudern', muscle_group: 'back', category: 'compound', equipment: 'dumbbell', default_sets: 3, target_reps: '10-12', target_rir: 2, cue: 'Rücken gerade, Ellbogen nah am Körper nach oben ziehen.' },
  { id: 'cable_row', name: 'Kabelrudern sitzend', muscle_group: 'back', category: 'compound', equipment: 'cable', default_sets: 3, target_reps: '10-12', target_rir: 2, cue: 'Schultern aktiv zurücknehmen, nicht nach vorne rollen lassen.' },
  { id: 'face_pull', name: 'Face Pulls am Kabel', muscle_group: 'back', category: 'isolation', equipment: 'cable', default_sets: 3, target_reps: '15-20', target_rir: 2, cue: 'Seil zu den Schläfen ziehen, am Ende Außenrotation der Arme.' },

  // --- Beine (legs) ---
  { id: 'barbell_squat', name: 'Kniebeuge Langhantel', muscle_group: 'legs', category: 'compound', equipment: 'barbell', default_sets: 4, target_reps: '6-10', target_rir: 2, cue: 'Hüfte hinten, Knie zeigen in Fußrichtung, kontrollierte Tiefe.' },
  { id: 'romanian_deadlift', name: 'Kreuzheben rumänisch', muscle_group: 'legs', category: 'compound', equipment: 'barbell', default_sets: 3, target_reps: '8-10', target_rir: 2, cue: 'Beine leicht gebeugt, Hüfte nach hinten, Dehnung in den Beinbeugern.' },
  { id: 'leg_press', name: 'Beinpresse', muscle_group: 'legs', category: 'compound', equipment: 'machine', default_sets: 4, target_reps: '10-12', target_rir: 2, cue: 'Fersen bleiben auf der Platte, volle kontrollierte Tiefe.' },
  { id: 'lunge', name: 'Ausfallschritt mit Kurzhanteln', muscle_group: 'legs', category: 'compound', equipment: 'dumbbell', default_sets: 3, target_reps: '10-12', target_rir: 2, cue: 'Vorderes Knie bleibt über der Fußspitze, Oberkörper aufrecht.' },
  { id: 'goblet_squat', name: 'Goblet-Kniebeuge', muscle_group: 'legs', category: 'compound', equipment: 'dumbbell', default_sets: 3, target_reps: '10-12', target_rir: 2, cue: 'Gewicht vor der Brust halten, aufrechte Haltung, Knie nach außen.' },
  { id: 'leg_curl', name: 'Beinbeuger liegend', muscle_group: 'legs', category: 'isolation', equipment: 'machine', default_sets: 3, target_reps: '12-15', target_rir: 2, cue: 'Hüfte nicht von der Polsterung heben, Fersen Richtung Gesäß.' },
  { id: 'leg_extension', name: 'Beinstrecker', muscle_group: 'legs', category: 'isolation', equipment: 'machine', default_sets: 3, target_reps: '12-15', target_rir: 2, cue: 'Kontrolliert strecken, oben 1 Sekunde halten.' },
  { id: 'calf_raise', name: 'Wadenheben stehend', muscle_group: 'legs', category: 'isolation', equipment: 'machine', default_sets: 4, target_reps: '12-15', target_rir: 2, cue: 'Oben 1 Sekunde halten, Fersen kontrolliert senken.' },

  // --- Schultern (shoulders) ---
  { id: 'barbell_overhead_press', name: 'Schulterdrücken Langhantel stehend', muscle_group: 'shoulders', category: 'compound', equipment: 'barbell', default_sets: 4, target_reps: '6-10', target_rir: 2, cue: 'Core anspannen, Stange geradlinig über den Kopf drücken.' },
  { id: 'dumbbell_shoulder_press', name: 'Schulterdrücken Kurzhantel sitzend', muscle_group: 'shoulders', category: 'compound', equipment: 'dumbbell', default_sets: 3, target_reps: '8-12', target_rir: 2, cue: 'Rücken an die Lehne, nicht ins Hohlkreuz fallen.' },
  { id: 'lateral_raise', name: 'Seitheben mit Kurzhanteln', muscle_group: 'shoulders', category: 'isolation', equipment: 'dumbbell', default_sets: 3, target_reps: '12-15', target_rir: 2, cue: 'Leichter Ellbogenwinkel, Arme bis auf Schulterhöhe führen.' },
  { id: 'rear_delt_fly', name: 'Reverse Flys am Kabel', muscle_group: 'shoulders', category: 'isolation', equipment: 'cable', default_sets: 3, target_reps: '15-20', target_rir: 2, cue: 'Oberkörper leicht vorgebeugt, Ellbogen leicht gebeugt halten.' },
  { id: 'arnold_press', name: 'Arnold-Press', muscle_group: 'shoulders', category: 'compound', equipment: 'dumbbell', default_sets: 3, target_reps: '10-12', target_rir: 2, cue: 'Handflächen beim Hochdrücken nach außen drehen.' },

  // --- Arme (arms) ---
  { id: 'barbell_curl', name: 'Langhantel-Curls stehend', muscle_group: 'arms', category: 'isolation', equipment: 'barbell', default_sets: 3, target_reps: '8-12', target_rir: 2, cue: 'Oberarme fixiert am Körper, nur der Unterarm bewegt.' },
  { id: 'dumbbell_curl', name: 'Kurzhantel-Curls stehend', muscle_group: 'arms', category: 'isolation', equipment: 'dumbbell', default_sets: 3, target_reps: '10-12', target_rir: 2, cue: 'Ellbogen hinten fixiert, ohne Schwung curlen.' },
  { id: 'hammer_curl', name: 'Hammer-Curls', muscle_group: 'arms', category: 'isolation', equipment: 'dumbbell', default_sets: 3, target_reps: '10-12', target_rir: 2, cue: 'Neutraler Griff, schont die Handgelenke.' },
  { id: 'triceps_pushdown', name: 'Trizepsdrücken am Kabel', muscle_group: 'arms', category: 'isolation', equipment: 'cable', default_sets: 3, target_reps: '10-12', target_rir: 2, cue: 'Ellbogen am Körper fixiert, Unterarm vollständig strecken.' },
  { id: 'overhead_triceps_extension', name: 'Trizepsdrücken über Kopf', muscle_group: 'arms', category: 'isolation', equipment: 'dumbbell', default_sets: 3, target_reps: '10-12', target_rir: 2, cue: 'Ellbogen zeigen nach oben, nur der Unterarm bewegt sich.' },
  { id: 'close_grip_pushup', name: 'Enge Liegestütze (Trizeps)', muscle_group: 'arms', category: 'compound', equipment: 'bodyweight', default_sets: 3, target_reps: '8-12', target_rir: 2, cue: 'Hände schulterbreit, Ellbogen eng am Körper führen.' },
  { id: 'dips', name: 'Barren-Dips', muscle_group: 'arms', category: 'compound', equipment: 'bodyweight', default_sets: 3, target_reps: '8-12', target_rir: 2, cue: 'Oberkörper leicht nach vorne neigen, kontrolliert ablassen.' },
  { id: 'skull_crusher', name: 'Trizepsdrücken liegend (Skullcrusher)', muscle_group: 'arms', category: 'isolation', equipment: 'barbell', default_sets: 3, target_reps: '8-10', target_rir: 2, cue: 'Ellbogen zeigen nach oben, Stange kontrolliert zur Stirn führen.' },

  // --- Core ---
  { id: 'plank', name: 'Unterarmstütz (Plank)', muscle_group: 'core', category: 'isolation', equipment: 'bodyweight', default_sets: 3, target_reps: '30-60s', target_rir: 2, cue: 'Körper wie eine Planke, Bauch und Gesäß durchgehend anspannen.' },
  { id: 'crunch', name: 'Crunches', muscle_group: 'core', category: 'isolation', equipment: 'bodyweight', default_sets: 3, target_reps: '15-20', target_rir: 2, cue: 'Unteren Rücken am Boden lassen, Nacken entspannt halten.' },
  { id: 'hanging_leg_raise', name: 'Hängende Beinhebung', muscle_group: 'core', category: 'compound', equipment: 'bodyweight', default_sets: 3, target_reps: '10-12', target_rir: 2, cue: 'Kein Schwung, Beine kontrolliert bis über Hüfthöhe anheben.' },
  { id: 'russian_twist', name: 'Russische Drehung', muscle_group: 'core', category: 'isolation', equipment: 'bodyweight', default_sets: 3, target_reps: '20', target_rir: 2, cue: 'Oberkörper drehen, Blick folgt den Händen, Fersen am Boden.' },
  { id: 'ab_wheel_rollout', name: 'Ab-Rollout mit dem Rad', muscle_group: 'core', category: 'compound', equipment: 'bodyweight', default_sets: 3, target_reps: '8-12', target_rir: 2, cue: 'Rücken neutral halten, nur so weit rollen wie kontrollierbar.' },
  { id: 'cable_crunch', name: 'Crunches am Kabelzug', muscle_group: 'core', category: 'isolation', equipment: 'cable', default_sets: 3, target_reps: '12-15', target_rir: 2, cue: 'Hüfte fixiert, mit den Bauchmuskeln nach unten ziehen.' },
];

/**
 * Seedet `exercises` mit EXERCISES_SEED — nur wenn die Tabelle leer ist.
 * @returns {{ inserted: number, skipped: boolean, existing?: number }}
 */
export function seedExercisesIfEmpty(db) {
  const row = db.prepare('SELECT COUNT(*) AS n FROM exercises').get();
  if (row.n > 0) return { inserted: 0, skipped: true, existing: row.n };
  const stmt = db.prepare(
    `INSERT INTO exercises (id, name, muscle_group, category, equipment, default_sets, target_reps, target_rir, cue)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  let inserted = 0;
  for (const ex of EXERCISES_SEED) {
    stmt.run(ex.id, ex.name, ex.muscle_group, ex.category, ex.equipment, ex.default_sets, ex.target_reps, ex.target_rir, ex.cue);
    inserted += 1;
  }
  return { inserted, skipped: false };
}

// Direkt aufgerufen (`node server/seedExercises.js`): Schema sicherstellen, dann seeden.
if (process.argv[1] != null && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec(readFileSync(path.join(SERVER_DIR, 'schema.sql'), 'utf8'));
  const result = seedExercisesIfEmpty(db);
  if (result.skipped) {
    console.log(`exercises ist nicht leer (${result.existing} Einträge) — Seed übersprungen.`);
  } else {
    console.log(`${result.inserted} Übungen nach ${DB_PATH} geseedet.`);
  }
}

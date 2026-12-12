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

  // --- V2a Erweiterung: weitere Übungen (inkl. Schrägbank-Rear-Delt) mit muscle_secondary ---
  { id: 'incline_dumbbell_rear_delt_row', name: 'Rudern Kurzhantel an der Schrägbank (hintere Schulter)', muscle_group: 'shoulders', muscle_secondary: 'back', category: 'isolation', equipment: 'dumbbell', default_sets: 3, target_reps: '12-15', target_rir: 2, cue: 'Brust auf die Schrägbank (30–45°), Arme hängen nicht ganz gestreckt — Ellbogen im Bogen nach hinten oben ziehen.' },
  { id: 'dumbbell_rear_delt_fly', name: 'Reverse Flys Kurzhantel (vorgebeugt)', muscle_group: 'shoulders', muscle_secondary: 'back', category: 'isolation', equipment: 'dumbbell', default_sets: 3, target_reps: '12-15', target_rir: 2, cue: 'Oberkörper nach vorne auf die Oberschenkel, Arme leicht gebeugt nach hinten oben führen.' },
  { id: 'cable_lateral_raise', name: 'Seitheben am Kabel (einarmig)', muscle_group: 'shoulders', category: 'isolation', equipment: 'cable', default_sets: 3, target_reps: '12-15', target_rir: 2, cue: 'Kabel seitlich unten, Arm bis Schulterhöhe heben, Ellbogenwinkel halten.' },
  { id: 'landmine_press', name: 'Landmine-Press', muscle_group: 'shoulders', muscle_secondary: 'chest', category: 'compound', equipment: 'barbell', default_sets: 3, target_reps: '8-10', target_rir: 2, cue: 'Stange in der Landmine, schräg nach oben drücken, Core anspannen.' },
  { id: 'upright_row', name: 'Aufrechtes Rudern (Langhantel)', muscle_group: 'shoulders', muscle_secondary: 'back', category: 'compound', equipment: 'barbell', default_sets: 3, target_reps: '10-12', target_rir: 2, cue: 'Stange eng am Körper bis Brusthöhe ziehen, Ellbogen führen.' },
  { id: 'dumbbell_fly', name: 'Fliegende Bewegung Kurzhantel (flach)', muscle_group: 'chest', muscle_secondary: 'shoulders', category: 'isolation', equipment: 'dumbbell', default_sets: 3, target_reps: '12-15', target_rir: 2, cue: 'Leichter Ellbogenwinkel, bis zur Dehnung öffnen, oben kurz zusammenführen.' },
  { id: 'machine_fly', name: 'Butterfly (Maschine)', muscle_group: 'chest', muscle_secondary: 'shoulders', category: 'isolation', equipment: 'machine', default_sets: 3, target_reps: '12-15', target_rir: 2, cue: 'Polster auf Brusthöhe, Arme gestreckt zur Mitte führen.' },
  { id: 'chest_supported_row', name: 'Rudern brustgestützt (Maschine)', muscle_group: 'back', muscle_secondary: 'arms', category: 'compound', equipment: 'machine', default_sets: 3, target_reps: '10-12', target_rir: 2, cue: 'Brust auf dem Polster, Ellbogen eng am Körper nach hinten ziehen.' },
  { id: 'straight_arm_pulldown', name: 'Gerade-Arm-Latzug (Kabel)', muscle_group: 'back', muscle_secondary: 'core', category: 'isolation', equipment: 'cable', default_sets: 3, target_reps: '12-15', target_rir: 2, cue: 'Arme gestreckt vor dem Körper bis zu den Oberschenkeln ziehen, Rücken gerade.' },
  { id: 'seal_row', name: 'Seal Row (Bank + Kurzhantel)', muscle_group: 'back', muscle_secondary: 'arms', category: 'compound', equipment: 'dumbbell', default_sets: 3, target_reps: '10-12', target_rir: 2, cue: 'Brust auf der Bank, Kurzhanteln senkrecht zur Hüfte ziehen.' },
  { id: 'hip_thrust', name: 'Hip Thrust (Langhantel)', muscle_group: 'legs', muscle_secondary: 'core', category: 'compound', equipment: 'barbell', default_sets: 4, target_reps: '8-12', target_rir: 2, cue: 'Schultern auf der Bank, Stange auf der Hüfte, Hüfte oben durchstrecken.' },
  { id: 'bulgarian_split_squat', name: 'Bulgarian Split Squat (Kurzhantel)', muscle_group: 'legs', muscle_secondary: 'core', category: 'compound', equipment: 'dumbbell', default_sets: 3, target_reps: '8-10', target_rir: 2, cue: 'Hinterer Fuß erhöht, vorderes Knie kontrolliert in Richtung Fußspitze.' },
  { id: 'good_morning', name: 'Good Morning (Langhantel)', muscle_group: 'legs', muscle_secondary: 'back', category: 'compound', equipment: 'barbell', default_sets: 3, target_reps: '8-10', target_rir: 2, cue: 'Stange auf dem Rücken, Hüfte nach hinten schieben, Oberkörper kontrolliert kippen.' },
  { id: 'hack_squat', name: 'Hackenschmidt-Kniebeuge (Maschine)', muscle_group: 'legs', category: 'compound', equipment: 'machine', default_sets: 3, target_reps: '10-12', target_rir: 2, cue: 'Schultern an die Polster, Knie kontrolliert in Fußrichtung führen.' },
  { id: 'step_up', name: 'Step-Up (Kurzhantel)', muscle_group: 'legs', muscle_secondary: 'core', category: 'compound', equipment: 'dumbbell', default_sets: 3, target_reps: '10-12', target_rir: 2, cue: 'Ganze Fußfläche auf die Bank, kontrolliert hochdrücken ohne Schwung.' },
  { id: 'preacher_curl', name: 'Preacher-Curls (Maschine)', muscle_group: 'arms', muscle_secondary: 'chest', category: 'isolation', equipment: 'machine', default_sets: 3, target_reps: '10-12', target_rir: 2, cue: 'Oberarme auf dem Polster, nur der Unterarm bewegt sich.' },
  { id: 'concentration_curl', name: 'Konzentrations-Curl (Kurzhantel)', muscle_group: 'arms', category: 'isolation', equipment: 'dumbbell', default_sets: 3, target_reps: '10-12', target_rir: 2, cue: 'Sitzend, Ellbogen innen am Oberschenkel, ohne Schwung curlen.' },
  { id: 'close_grip_bench', name: 'Enges Bankdrücken (Langhantel)', muscle_group: 'arms', muscle_secondary: 'chest', category: 'compound', equipment: 'barbell', default_sets: 3, target_reps: '8-10', target_rir: 2, cue: 'Hände schulterbreit, Ellbogen eng am Körper zur Brust führen.' },
  { id: 'diamond_pushup', name: 'Diamant-Liegestütz', muscle_group: 'arms', muscle_secondary: 'chest', category: 'compound', equipment: 'bodyweight', default_sets: 3, target_reps: '8-15', target_rir: 2, cue: 'Hände bilden eine Raute unter der Brust, Ellbogen eng am Körper.' },
  { id: 'dead_bug', name: 'Dead Bug', muscle_group: 'core', category: 'isolation', equipment: 'bodyweight', default_sets: 3, target_reps: '8-12', target_rir: 2, cue: 'Rücken flach am Boden, gegengleich Arm und Bein strecken, Bauch anspannen.' },
  { id: 'pallof_press', name: 'Pallof-Press (Kabel)', muscle_group: 'core', muscle_secondary: 'shoulders', category: 'isolation', equipment: 'cable', default_sets: 3, target_reps: '10-12', target_rir: 2, cue: 'Seitlich zum Kabel stehen, Arme gestreckt nach vorne drücken, Drehung widerstehen.' },
];

/**
 * V2a: Sekundär-Muskelgruppe für bestehende Seed-Übungen (Austauschübungen sollen auch
 * Übungen mit sekundärer Muskelgruppe anbieten). Wird per UPDATE nachgezogen, wenn null.
 */
export const SECONDARY_OVERRIDES = {
  barbell_bench: 'shoulders',
  dumbbell_bench: 'shoulders',
  incline_dumbbell_press: 'shoulders',
  pushup: 'shoulders',
  barbell_row: 'arms',
  dumbbell_row: 'arms',
  pullup: 'arms',
  lat_pulldown: 'arms',
  barbell_squat: 'core',
  deadlift: 'core',
  romanian_deadlift: 'core',
  barbell_overhead_press: 'arms',
};

/**
 * V3: Cardio- & Mobility-Übungen (Spec §3 kategorie kraft|cardio|mobility).
 * Cardio: muscle_group 'cardio', 1 "Satz" = dauer_min (in plan_exercises), target_reps = Minutenbereich.
 * Mobility: Zeit-Ziele ('30-60s') — werden wie Zeit-Übungen geloggt (RIR null).
 */
export const CARDIO_MOBILITY_SEED = [
  // --- Cardio (kategorie 'cardio', muscle_group 'cardio') ---
  { id: 'run', name: 'Laufen (draußen)', muscle_group: 'cardio', category: 'isolation', kategorie: 'cardio', equipment: 'bodyweight', default_sets: 1, target_reps: '20-30', target_rir: 0, cue: 'Gleichmäßiges Tempo, HF im Zielbereich halten.' },
  { id: 'bike', name: 'Radfahren (Ergometer)', muscle_group: 'cardio', category: 'isolation', kategorie: 'cardio', equipment: 'machine', default_sets: 1, target_reps: '20-30', target_rir: 0, cue: 'Widerstand moderat, Trittfrequenz 80–90.' },
  { id: 'rower', name: 'Rudergometer', muscle_group: 'cardio', category: 'isolation', kategorie: 'cardio', equipment: 'machine', default_sets: 1, target_reps: '15-25', target_rir: 0, cue: 'Beine drücken, dann Oberkörper, Arme ziehen — 2:1 Rhythmus.' },
  { id: 'elliptical', name: 'Crosstrainer', muscle_group: 'cardio', category: 'isolation', kategorie: 'cardio', equipment: 'machine', default_sets: 1, target_reps: '20-30', target_rir: 0, cue: 'Aufrechte Haltung, gleichmäßiger Rhythmus.' },
  { id: 'swim', name: 'Schwimmen', muscle_group: 'cardio', category: 'isolation', kategorie: 'cardio', equipment: 'bodyweight', default_sets: 1, target_reps: '20-40', target_rir: 0, cue: 'Gleichmäßige Bahnen, ruhige Atmung.' },
  // --- Mobility (kategorie 'mobility', Zeit-Ziele in Sekunden) ---
  { id: 'plank', name: 'Plank (Unterarmstütz)', muscle_group: 'core', category: 'isolation', kategorie: 'mobility', equipment: 'bodyweight', default_sets: 2, target_reps: '30-60s', target_rir: 0, cue: 'Körper wie eine Planke, Bauch anspannen, Hüfte nicht durchhängen.' },
  { id: 'hip_flexor_stretch', name: 'Hüftbeuger-Dehnung', muscle_group: 'legs', category: 'isolation', kategorie: 'mobility', equipment: 'bodyweight', default_sets: 2, target_reps: '30-45s', target_rir: 0, cue: 'Knie im 90°-Winkel, Becken nach vorne kippen, Gesäß anspannen.' },
  { id: 'hamstring_stretch', name: 'Beinbeuger-Dehnung (stehend)', muscle_group: 'legs', category: 'isolation', kategorie: 'mobility', equipment: 'bodyweight', default_sets: 2, target_reps: '30-45s', target_rir: 0, cue: 'Oberkörper langsam nach vorne, Rücken gerade, Dehnung im hinteren Oberschenkel.' },
  { id: 'thoracic_rotation', name: 'Brustwirbel-Rotation', muscle_group: 'back', category: 'isolation', kategorie: 'mobility', equipment: 'bodyweight', default_sets: 2, target_reps: '10-12s', target_rir: 0, cue: 'Im Vierfüßlerstand Ellbogen zur Decke öffnen, Brustwirbelsäule mitdrehen.' },
  { id: 'shoulder_disloc', name: 'Schulter-Dislokation (mit Stock)', muscle_group: 'shoulders', category: 'isolation', kategorie: 'mobility', equipment: 'bodyweight', default_sets: 2, target_reps: '10-15s', target_rir: 0, cue: 'Stock mit breitem Griff langsam von vorne über den Kopf nach hinten führen.' },
  { id: 'cat_cow', name: 'Katze-Kuh (Rückenmobilität)', muscle_group: 'back', category: 'isolation', kategorie: 'mobility', equipment: 'bodyweight', default_sets: 2, target_reps: '30-45s', target_rir: 0, cue: 'Im Vierfüßlerstand abwechselnd Rücken rund (Katze) und durchhängen (Kuh).' },
  { id: 'worlds_greatest_stretch', name: "World's Greatest Stretch", muscle_group: 'legs', category: 'isolation', kategorie: 'mobility', equipment: 'bodyweight', default_sets: 2, target_reps: '30-45s', target_rir: 0, cue: 'Ausfallschritt, hinteres Knie absetzen, Ellbogen zum vorderen Fuß, Drehung öffnen.' },
  { id: 'child_pose', name: 'Kindhaltung (Dehnung unterer Rücken)', muscle_group: 'back', category: 'isolation', kategorie: 'mobility', equipment: 'bodyweight', default_sets: 2, target_reps: '30-60s', target_rir: 0, cue: 'Fersen ans Gesäß, Arme nach vorne ausgestreckt, ruhig atmen.' },
  // --- Mobility-Ausbau (V2a): weitere Dehn-/Mobilitätsübungen, alle Zeit-basiert ---
  { id: 'doorway_pec_stretch', name: 'Türrahmen-Dehnung (Brust)', muscle_group: 'chest', category: 'isolation', kategorie: 'mobility', equipment: 'bodyweight', default_sets: 1, target_reps: '45-60s', target_rir: 0, cue: 'Unterarm am Türrahmen abstützen, Oberkörper nach vorne drehen, Brust dehnen.' },
  { id: 'lat_stretch', name: 'Lat-Dehnung (kniend)', muscle_group: 'back', category: 'isolation', kategorie: 'mobility', equipment: 'bodyweight', default_sets: 1, target_reps: '30-45s', target_rir: 0, cue: 'Kniend, ein Arm gestreckt nach vorne auf die Matte, Hüfte nach hinten — Seite dehnen.' },
  { id: 'pigeon_pose', name: 'Pigeon Pose (Taube)', muscle_group: 'legs', category: 'isolation', kategorie: 'mobility', equipment: 'bodyweight', default_sets: 1, target_reps: '60-90s', target_rir: 0, cue: 'Vorderes Knie zur Seite abwinkeln, Oberkörper nach vorne über das Bein legen.' },
  { id: 'frog_stretch', name: 'Frosch-Dehnung (Hüfte)', muscle_group: 'legs', category: 'isolation', kategorie: 'mobility', equipment: 'bodyweight', default_sets: 1, target_reps: '60-90s', target_rir: 0, cue: 'Bauchlage, Knie weit öffnen, Unterarme stützen, Hüfte dehnen.' },
  { id: 'couch_stretch', name: 'Couch Stretch (Hüftbeuger)', muscle_group: 'legs', category: 'isolation', kategorie: 'mobility', equipment: 'bodyweight', default_sets: 1, target_reps: '45-60s', target_rir: 0, cue: 'Halbkniend vor Sofa/Bett, hinteres Knie aufgestellt, Becken nach vorne schieben.' },
  { id: 'ninety_ninety', name: '90/90 Hüftwechsel', muscle_group: 'legs', category: 'isolation', kategorie: 'mobility', equipment: 'bodyweight', default_sets: 1, target_reps: '45-60s', target_rir: 0, cue: 'Sitzend beide Beine im 90°-Winkel, Oberkörper zur vorderen Seite drehen.' },
  { id: 'butterfly_stretch', name: 'Schmetterling (Adduktoren)', muscle_group: 'legs', category: 'isolation', kategorie: 'mobility', equipment: 'bodyweight', default_sets: 1, target_reps: '45-60s', target_rir: 0, cue: 'Fußsohlen zusammen, Knie seitlich sinken lassen, Rücken gerade.' },
  { id: 'calf_stretch_wall', name: 'Waden-Dehnung an der Wand', muscle_group: 'legs', category: 'isolation', kategorie: 'mobility', equipment: 'bodyweight', default_sets: 1, target_reps: '30-45s', target_rir: 0, cue: 'Schrittstellung an der Wand, hintere Ferse fest am Boden, Wade dehnen.' },
  { id: 'ankle_dorsiflexion', name: 'Sprunggelenk-Mobilität', muscle_group: 'legs', category: 'isolation', kategorie: 'mobility', equipment: 'bodyweight', default_sets: 1, target_reps: '30-45s', target_rir: 0, cue: 'Kniend, vorderes Knie über die Zehenspitzen hinaus, Ferse bleibt am Boden.' },
  { id: 'thread_the_needle', name: 'Thread the Needle (BWS)', muscle_group: 'back', category: 'isolation', kategorie: 'mobility', equipment: 'bodyweight', default_sets: 1, target_reps: '30-45s', target_rir: 0, cue: 'Vierfüßlerstand, einen Arm unter dem stützenden durchziehen, Schulter zur Matte.' },
  { id: 'seated_spinal_twist', name: 'Drehsitz (Wirbelsäule)', muscle_group: 'back', category: 'isolation', kategorie: 'mobility', equipment: 'bodyweight', default_sets: 1, target_reps: '30-45s', target_rir: 0, cue: 'Sitzend ein Bein überschlagen, Ellbogen außen am Knie, Oberkörper in die Drehung.' },
  { id: 'thoracic_bridge', name: 'Brustwirbel-Brücke', muscle_group: 'back', category: 'isolation', kategorie: 'mobility', equipment: 'bodyweight', default_sets: 1, target_reps: '30-45s', target_rir: 0, cue: 'Rückenlage, Füße hüftbreit aufgestellt, Hüfte heben, Brustkorb öffnen.' },
  { id: 'eagle_arms', name: 'Adlerarme (Schulter)', muscle_group: 'shoulders', category: 'isolation', kategorie: 'mobility', equipment: 'bodyweight', default_sets: 1, target_reps: '30-45s', target_rir: 0, cue: 'Arme vor der Brust verschränken, Ellbogen anheben und gegeneinander drücken.' },
  { id: 'scapular_wall_slide', name: 'Schulterblatt-Slide an der Wand', muscle_group: 'shoulders', category: 'isolation', kategorie: 'mobility', equipment: 'bodyweight', default_sets: 1, target_reps: '30-45s', target_rir: 0, cue: 'Rücken und Arme an der Wand, Unterarme hoch und kontrolliert runter gleiten.' },
  { id: 'wrist_extension', name: 'Handgelenk-Dehnung', muscle_group: 'arms', category: 'isolation', kategorie: 'mobility', equipment: 'bodyweight', default_sets: 1, target_reps: '30-45s', target_rir: 0, cue: 'Handfläche nach unten, mit der anderen Hand die Finger zurückziehen.' },
];

/**
 * Seedet `exercises` mit EXERCISES_SEED — nur wenn die Tabelle leer ist.
 * @returns {{ inserted: number, skipped: boolean, existing?: number }}
 */
export function seedExercisesIfEmpty(db) {
  const row = db.prepare('SELECT COUNT(*) AS n FROM exercises').get();
  if (row.n > 0) return { inserted: 0, skipped: true, existing: row.n };
  const stmt = db.prepare(
    `INSERT INTO exercises (id, name, muscle_group, category, kategorie, equipment, default_sets, target_reps, target_rir, cue)
     VALUES (?, ?, ?, ?, 'kraft', ?, ?, ?, ?, ?)`,
  );
  let inserted = 0;
  for (const ex of EXERCISES_SEED) {
    stmt.run(ex.id, ex.name, ex.muscle_group, ex.category, ex.equipment, ex.default_sets, ex.target_reps, ex.target_rir, ex.cue);
    inserted += 1;
  }
  return { inserted, skipped: false };
}

/**
 * V2a: Fehlende Kraftübungen nachziehen — idempotent (INSERT OR IGNORE), bestehende DBs
 * bekommen neue Seed-Einträge dazu (z. B. Schrägbank-Rear-Delt), ohne bestehende zu ändern.
 * muscle_secondary wird per UPDATE nachgezogen, solange noch NULL (nie überschrieben).
 * @returns {{ inserted: number, updatedSecondary: number }}
 */
export function seedMissingExercises(db) {
  const ins = db.prepare(
    `INSERT OR IGNORE INTO exercises (id, name, muscle_group, muscle_secondary, category, kategorie, equipment, default_sets, target_reps, target_rir, cue)
     VALUES (?, ?, ?, ?, ?, 'kraft', ?, ?, ?, ?, ?)`,
  );
  let inserted = 0;
  for (const ex of EXERCISES_SEED) {
    const info = ins.run(ex.id, ex.name, ex.muscle_group, ex.muscle_secondary ?? null, ex.category, ex.equipment, ex.default_sets, ex.target_reps, ex.target_rir, ex.cue);
    if (Number(info.changes) > 0) inserted += 1;
  }
  const upd = db.prepare('UPDATE exercises SET muscle_secondary = ? WHERE id = ? AND muscle_secondary IS NULL');
  let updatedSecondary = 0;
  for (const [id, sec] of Object.entries(SECONDARY_OVERRIDES)) {
    if (Number(upd.run(sec, id).changes) > 0) updatedSecondary += 1;
  }
  for (const ex of EXERCISES_SEED) {
    if (ex.muscle_secondary && Number(upd.run(ex.muscle_secondary, ex.id).changes) > 0) updatedSecondary += 1;
  }
  return { inserted, updatedSecondary };
}

/**
 * V3: Cardio-/Mobility-Übungen nachziehen — idempotent (INSERT OR IGNORE),
 * bestehende DBs bekommen die neuen Übungen, ohne dass User-Daten angefasst werden.
 * @returns {{ inserted: number }}
 */
export function seedCardioMobilityIfMissing(db) {
  const stmt = db.prepare(
    `INSERT OR IGNORE INTO exercises (id, name, muscle_group, category, kategorie, equipment, default_sets, target_reps, target_rir, cue)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  let inserted = 0;
  for (const ex of CARDIO_MOBILITY_SEED) {
    const info = stmt.run(ex.id, ex.name, ex.muscle_group, ex.category, ex.kategorie, ex.equipment, ex.default_sets, ex.target_reps, ex.target_rir, ex.cue);
    if (Number(info.changes) > 0) inserted += 1;
  }
  return { inserted };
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

import type { Exercise } from '../src/domain/types';

/**
 * Kuratierte Übungsdatenbank. Equipment-Filterung erfolgt im Plan-Generator
 * anhand des Profils (Location + verfügbare Geräte).
 */
export const EXERCISES: Exercise[] = [
  // Brust
  { id: 'pushup', name: 'Liegestütz', muscleGroups: ['chest', 'arms'], equipment: ['bodyweight'], difficulty: 'beginner', note: 'Körper bleibt gespannt, Ellbogen ca. 45°.' },
  { id: 'db_press', compound: true, name: 'Kurzhantel-Druck liegend', muscleGroups: ['chest'], equipment: ['dumbbells', 'bench'], difficulty: 'intermediate', note: 'Schultern zurück, kontrolliert ablassen.' },
  { id: 'barbell_bench', compound: true, name: 'Langhantel Bankdrücken', muscleGroups: ['chest', 'arms'], equipment: ['barbell', 'bench'], difficulty: 'intermediate', note: 'Griff etwas breiter als schulterbreit.' },
  { id: 'cable_fly', name: 'Cable Flys', muscleGroups: ['chest'], equipment: ['cable'], difficulty: 'intermediate', note: 'Leichter Zug in den Armen halten.' },
  { id: 'machine_chest_press', name: 'Brustpresse (Maschine)', muscleGroups: ['chest'], equipment: ['machine'], difficulty: 'beginner', note: 'Rücken flach an der Lehne.' },

  // Rücken
  { id: 'pullup', compound: true, name: 'Klimmzug', muscleGroups: ['back', 'arms'], equipment: ['pullup_bar'], difficulty: 'advanced', note: 'Schulterblätter vor dem Zug aktivieren.' },
  { id: 'db_row', compound: true, name: 'Einarmiges Kurzhantelrudern', muscleGroups: ['back'], equipment: ['dumbbells', 'bench'], difficulty: 'beginner', note: 'Rücken gerade, Ellbogen nah am Körper.' },
  { id: 'barbell_row', compound: true, name: 'Langhantel Rudern vorgebeugt', muscleGroups: ['back'], equipment: ['barbell'], difficulty: 'intermediate', note: 'Oberkörper ca. 45°, Blick nach vorn.' },
  { id: 'cable_row', name: 'Kabelrudern sitzend', muscleGroups: ['back'], equipment: ['cable'], difficulty: 'beginner', note: 'Schultern nicht nach vorne fallen lassen.' },
  { id: 'lat_pulldown', compound: true, name: 'Latzug', muscleGroups: ['back'], equipment: ['machine', 'cable'], difficulty: 'beginner', note: 'Brust raus, Stange kontrolliert zur oberen Brust.' },

  // Schultern
  { id: 'db_shoulder_press', name: 'Kurzhantel Schulterdrücken', muscleGroups: ['shoulders'], equipment: ['dumbbells'], difficulty: 'beginner', note: 'Core anspannen, nicht ins Hohlkreuz fallen.' },
  { id: 'lateral_raise', name: 'Seitheben', muscleGroups: ['shoulders'], equipment: ['dumbbells'], difficulty: 'beginner', note: 'Leichter Ellbogenwinkel, bis auf Schulterhöhe.' },
  { id: 'face_pull', name: 'Face Pulls am Kabel', muscleGroups: ['shoulders', 'back'], equipment: ['cable'], difficulty: 'intermediate', note: 'Zu den Schläfen ziehen, Außenrotation am Ende.' },

  // Beine
  { id: 'squat', compound: true, name: 'Kniebeuge (Körpergewicht)', muscleGroups: ['legs'], equipment: ['bodyweight'], difficulty: 'beginner', note: 'Hüfte hinten, Knie zeigen in Fußrichtung.' },
  { id: 'goblet_squat', compound: true, name: 'Goblet-Kniebeuge', muscleGroups: ['legs'], equipment: ['dumbbells'], difficulty: 'beginner', note: 'Gewicht vor der Brust, aufrechte Haltung.' },
  { id: 'barbell_squat', compound: true, name: 'Langhantel Kniebeuge', muscleGroups: ['legs'], equipment: ['barbell'], difficulty: 'intermediate', note: 'Stange auf dem oberen Rücken, Tiefe kontrollieren.' },
  { id: 'romanian_deadlift', compound: true, name: 'Kreuzheben rumänisch', muscleGroups: ['legs', 'back'], equipment: ['dumbbells', 'barbell'], difficulty: 'intermediate', note: 'Beine leicht gebeugt, Hüftstreckung betont.' },
  { id: 'lunge', compound: true, name: 'Ausfallschritt', muscleGroups: ['legs'], equipment: ['bodyweight', 'dumbbells'], difficulty: 'beginner', note: 'Vorderes Knie bleibt über der Fußspitze.' },
  { id: 'leg_press', compound: true, name: 'Beinpresse', muscleGroups: ['legs'], equipment: ['machine'], difficulty: 'beginner', note: 'Tiefe Amplitude, Fersen bleiben auf der Platte.' },
  { id: 'leg_curl', name: 'Beinbeuger liegend', muscleGroups: ['legs'], equipment: ['machine'], difficulty: 'beginner', note: 'Hüfte nicht von der Polsterung heben.' },
  { id: 'calf_raise', name: 'Wadenheben', muscleGroups: ['legs'], equipment: ['bodyweight', 'machine', 'dumbbells'], difficulty: 'beginner', note: 'Oben 1 Sekunde halten, kontrolliert senken.' },

  // Arme
  { id: 'biceps_curl', name: 'Bizeps-Curls (Kurzhantel)', muscleGroups: ['arms'], equipment: ['dumbbells'], difficulty: 'beginner', note: 'Oberarm fixiert, nur der Unterarm bewegt.' },
  { id: 'hammer_curl', name: 'Hammer-Curls', muscleGroups: ['arms'], equipment: ['dumbbells'], difficulty: 'beginner', note: 'Neutraler Griff schont die Handgelenke.' },
  { id: 'triceps_pushdown', name: 'Trizepsdrücken am Kabel', muscleGroups: ['arms'], equipment: ['cable'], difficulty: 'beginner', note: 'Ellbogen bleiben am Körper fixiert.' },
  { id: 'overhead_triceps', name: 'Trizeps über Kopf', muscleGroups: ['arms'], equipment: ['dumbbells'], difficulty: 'beginner', note: 'Ellbogen zeigen nach oben, kontrolliert senken.' },

  // Core
  { id: 'plank', name: 'Unterarmstütz', muscleGroups: ['core'], equipment: ['bodyweight'], difficulty: 'beginner', note: 'Körper bildet eine Linie, Gesäß nicht durchhängen.' },
  { id: 'crunch', name: 'Crunch', muscleGroups: ['core'], equipment: ['bodyweight'], difficulty: 'beginner', note: 'Nacken entspannt, Ausatmung nach oben.' },
  { id: 'leg_raise', name: 'Beinheben liegend', muscleGroups: ['core'], equipment: ['bodyweight'], difficulty: 'intermediate', note: 'Lendenwirbel bleiben am Boden.' },
  { id: 'russian_twist', name: 'Russian Twist', muscleGroups: ['core'], equipment: ['bodyweight', 'dumbbells'], difficulty: 'beginner', note: 'Fersen am Boden lassen für mehr Stabilität.' },

  // Cardio
  { id: 'burpees', name: 'Burpees', muscleGroups: ['cardio', 'legs'], equipment: ['bodyweight'], difficulty: 'intermediate', note: 'Sauberer Liegestütz, explosiv hochspringen.' },
  { id: 'jumping_jacks', name: 'Hampelmann', muscleGroups: ['cardio'], equipment: ['bodyweight'], difficulty: 'beginner', note: 'Lockeres Tempo, gleichmäßige Atmung.' },
];

import { CFG } from './config.ts';

/**
 * shared/algorithm.js — komplette Trainings- & Ernährungslogik, ohne UI-Code.
 *
 * Reine Berechnungsfunktionen (plus dünne SQL-Leseadapter für workout_logs).
 * Alle Schwellenwerte kommen aus shared/config.ts (CFG) — dort anpassbar.
 * Spec-Referenzen (T1–T18, N1–N10) beziehen sich auf den MCI-Re-Engineering-Brief.
 *
 * Nutzung serverseitig: `import { ... } from './shared/algorithm.js'`
 */

// ============================================================================
// Hilfsfunktionen
// ============================================================================

/** Parst eine Wdh-Vorgabe wie '8-12' oder '30-60s' zu [min, max] (Sekunden-Angaben -> Sekunden). */
export function parseRepsRange(targetReps) {
  const m = /^(\d+)\s*-\s*(\d+)\s*(s)?$/.exec(String(targetReps ?? '').trim());
  if (m) return [Number(m[1]), Number(m[2])];
  const n = Number(targetReps);
  return Number.isFinite(n) && n > 0 ? [n, n] : [8, 12];
}

/** Rundet ein Gewicht auf die nächste Gewichtsstufe (z. B. 2,5 kg bei Langhantel). */
export function roundToStep(weightKg, stepKg) {
  if (stepKg <= 0) return Math.round(weightKg * 2) / 2;
  return Math.round(weightKg / stepKg) * stepKg;
}

// ============================================================================
// 1. GEWICHTS-PROGRESSION (Spec T3–T7)
// ============================================================================

/** Epley-Formel: geschätztes 1RM aus einem Satz (valide bis CFG.STRENGTH_TEST.epleyMaxReps Wdh). */
export function epley1RM(weightKg, reps) {
  if (reps <= 0 || reps > CFG.STRENGTH_TEST.epleyMaxReps) return weightKg;
  return weightKg * (1 + reps / 30);
}

/**
 * Gewichts-Schrittweite in kg je Equipment (CFG.WEIGHT_STEP_KG);
 * Beinübungen steigern doppelt so schnell (CFG.LEGS_STEP_MULTIPLIER).
 * Alias: DB-Equipment heißt 'dumbbell', CFG heißt es 'dumbbells'.
 */
export function progressionStepKg(equipment, muscleGroup) {
  const key = equipment === 'dumbbell' ? 'dumbbells' : equipment;
  const base = CFG.WEIGHT_STEP_KG[key] ?? 0;
  return muscleGroup === 'legs' ? base * CFG.LEGS_STEP_MULTIPLIER : base;
}

/**
 * T3–T5: Sofortige Satz-Reaktion für den NÄCHSTEN Satz.
 * planned: { weightKg, repsPlanned, rirPlanned } — actual: { weightKg, repsActual, rirActual }
 * - rirActual < rirPlanned (härter als gedacht) ODER repsActual < repsPlanned -> Gewicht senken
 * - rirActual > rirPlanned UND repsActual >= repsPlanned -> Gewicht erhöhen
 * - sonst halten. stepKg = progressionStepKg(...); bei 0 (Körpergewicht) -> Wdh anpassen.
 */
export function recommendNextSet(planned, actual, stepKg) {
  let deltaKg = 0;
  let deltaReps = 0;
  let action = 'hold';
  if (actual.rirActual < planned.rirPlanned || actual.repsActual < planned.repsPlanned) {
    action = 'decrease';
    if (stepKg > 0) deltaKg = -stepKg;
    else deltaReps = -CFG.RIR.repsStepBodyweight;
  } else if (actual.rirActual > planned.rirPlanned && actual.repsActual >= planned.repsPlanned) {
    action = 'increase';
    if (stepKg > 0) deltaKg = stepKg;
    else deltaReps = CFG.RIR.repsStepBodyweight;
  }
  return {
    weightKg: Math.max(CFG.MIN_WEIGHT_KG, planned.weightKg + deltaKg),
    repsPlanned: Math.max(1, planned.repsPlanned + deltaReps),
    rirPlanned: planned.rirPlanned,
    deltaKg,
    action,
    ungenau: actual.rirActual > CFG.RIR.ungenauAb, // RIR > 5 = grobe Schätzung (Spec T2)
  };
}

/**
 * T6: Empfehlung fürs HEUTIGE Training anhand des letzten workout_logs-Eintrags
 * (geschaffte Wdh + eingetragenes RIR je Satz):
 * - alle Sätze über der oberen Ziel-Wdh bei gleicher RIR -> Gewicht um Stufe ERHÖHEN
 * - deutlich unter Ziel (>= CFG.PROGRESSION.decreaseIfRepsBelow) -> SENKEN
 * - sonst halten. Basisgewicht = höchste Gewichtsstufe des letzten Eintrags.
 */
export function recommendForToday(exercise, lastSets) {
  const [, hi] = parseRepsRange(exercise.target_reps);
  const [lo] = parseRepsRange(exercise.target_reps);
  const rirTarget = exercise.target_rir ?? 2;
  const step = progressionStepKg(exercise.equipment, exercise.muscle_group);
  if (!lastSets || lastSets.length === 0) {
    return { weightKg: null, baseWeightKg: null, deltaKg: 0, action: 'hold', note: 'Noch keine Logs — starte konservativ (ca. 75 % des geschätzten 1RM).' };
  }
  const baseWeight = Math.max(...lastSets.map((s) => Number(s.weight_kg) || 0));
  const allAboveSameRir = lastSets.every((s) => s.reps > hi && (s.rir ?? rirTarget) === rirTarget);
  const wayBelow = lastSets.some((s) => s.reps <= lo - CFG.PROGRESSION.decreaseIfRepsBelow);
  let deltaKg = 0;
  let action = 'hold';
  if (allAboveSameRir && step > 0) {
    deltaKg = step;
    action = 'increase';
  } else if (wayBelow && step > 0) {
    deltaKg = -step;
    action = 'decrease';
  }
  const weightKg = Math.max(CFG.MIN_WEIGHT_KG, roundToStep(baseWeight + deltaKg, step));
  const note =
    action === 'increase'
      ? `Letztes Training: alle Sätze über ${hi} Wdh bei RIR ${rirTarget} — heute +${step} kg (${weightKg} kg).`
      : action === 'decrease'
        ? `Letztes Training: Ziel-Wdh deutlich verfehlt — heute ${weightKg} kg (−${step} kg).`
        : `Letztes Training solide — heute ${weightKg} kg halten.`;
  return { weightKg, baseWeightKg: baseWeight, deltaKg, action, note };
}

// --- Dünne SQL-Leseadapter (db = node:sqlite DatabaseSync) ---

/** Liefert die Sätze des letzten workout_logs-Eintrags einer Übung (neuestes Datum).
 *  Mit userId (Multi-User) werden nur die Logs dieses Users berücksichtigt.
 *  @param {any} db @param {string} exerciseId @param {number|null} [userId] */
export function lastSetsForExercise(db, exerciseId, userId = null) {
  const userFilter = userId != null ? 'AND user_id = ?' : '';
  // Platzhalter-Reihenfolge: erst Subquery (exercise_id, user_id), dann outer WHERE (exercise_id, user_id)
  const params = userId != null ? [exerciseId, userId, exerciseId, userId] : [exerciseId, exerciseId];
  return db
    .prepare(
      `SELECT w.set_index, w.weight_kg, w.reps, w.rir, w.date
       FROM workout_logs w
       JOIN (SELECT MAX(date) AS d FROM workout_logs WHERE exercise_id = ? ${userFilter}) t ON w.date = t.d
       WHERE w.exercise_id = ? ${userFilter}
       ORDER BY w.set_index`,
    )
    .all(...params);
}

/** Komplett-Empfehlung fürs heutige Training: Übung aus DB laden + último Log -> Progression.
 *  @param {any} db @param {string} exerciseId @param {number|null} [userId] */
export function todayRecommendation(db, exerciseId, userId = null) {
  const exercise = db.prepare('SELECT * FROM exercises WHERE id = ?').get(exerciseId);
  if (!exercise) return null;
  const lastSets = lastSetsForExercise(db, exerciseId, userId);
  return { exercise, ...recommendForToday(exercise, lastSets) };
}

// ============================================================================
// 2. TAGES-ANPASSUNG / CHECK-IN (Spec T13–T18)
// ============================================================================

/** Geschätzte Dauer einer Übung in Minuten (Spec T18: secPerRep + Satzpausen). */
export function estimateExerciseMinutes(exercise, sets) {
  const [lo, hi] = parseRepsRange(exercise.target_reps);
  const avgReps = (lo + hi) / 2;
  const workS = sets * avgReps * CFG.DAY_FORM.secPerRep;
  const restS = Math.max(0, sets - 1) * CFG.DAY_FORM.defaultRestS;
  return (workS + restS) / 60;
}

/**
 * T13–T18: Passt eine Übungsliste an den Tages-Check-in an.
 *   adjustWorkout(exercises, availableMinutes, energyLevel, soreness)
 * - exercises: Zeilen aus der Tabelle `exercises` (id, name, muscle_group, category, equipment, default_sets, target_reps, target_rir, cue)
 * - availableMinutes: verfügbare Zeit heute (Minuten)
 * - energyLevel: 1–5 (unter CFG.DAY_FORM.energieDropBelow -> 1 Satz weniger pro Übung)
 * - soreness: Muskelkater 1–5 (ab CFG.DAY_FORM.sorenessHighAbove -> Satzzahl reduziert, mind. 1)
 * - Zeitmangel: zuerst werden ISOLATIONSÜBUNGEN gestrichen (Grundübungen/compound bleiben),
 *   reicht das nicht, werden bei den übrigen Übungen Sätze reduziert.
 * Rückgabe: { exercises: [...mit sets/dropped/note], totalMinutes, droppedIds }
 */
export function adjustWorkout(exercises, availableMinutes, energyLevel, soreness) {
  const list = exercises.map((ex) => ({ ...ex, sets: ex.default_sets, dropped: false, note: '' }));

  // Niedrige Energie -> 1 Satz weniger pro Übung (mind. 1)
  if (energyLevel < CFG.DAY_FORM.energieDropBelow) {
    for (const ex of list) {
      ex.sets = Math.max(1, ex.sets - 1);
      ex.note = 'Niedrige Energie — ein Satz weniger.';
    }
  }
  // Hoher Muskelkater -> Satzzahl reduzieren (mind. 1 Satz bleibt)
  if (soreness >= CFG.DAY_FORM.sorenessHighAbove) {
    for (const ex of list) {
      ex.sets = Math.max(1, ex.sets - 1);
      ex.note = (ex.note ? ex.note + ' ' : '') + 'Muskelkater — Satzzahl reduziert.';
    }
  }

  const activeTotal = () =>
    Math.round(list.filter((e) => !e.dropped).reduce((sum, e) => sum + estimateExerciseMinutes(e, e.sets), 0) * 10) / 10;

  // Zeitmangel: zuerst Isolationsübungen streichen (von hinten, Grundübungen bleiben vorne)
  while (activeTotal() > availableMinutes) {
    let idx = -1;
    for (let i = list.length - 1; i >= 0; i--) {
      if (!list[i].dropped && list[i].category === 'isolation') {
        idx = i;
        break;
      }
    }
    if (idx === -1) break; // keine Isolation mehr übrig
    list[idx].dropped = true;
    list[idx].note = 'Zeitmangel — Isolationsübung gestrichen.';
  }
  // Reicht die Zeit immer noch nicht: bei den verbleibenden Übungen Sätze reduzieren
  // (von hinten nach vorne, nie unter 1 Satz pro Übung)
  while (activeTotal() > availableMinutes) {
    const candidates = list.filter((e) => !e.dropped && e.sets > 1);
    if (candidates.length === 0) break;
    const last = candidates[candidates.length - 1];
    last.sets -= 1;
    last.note = (last.note ? last.note + ' ' : '') + 'Zeitmangel — ein Satz weniger.';
  }

  return {
    exercises: list,
    totalMinutes: activeTotal(),
    droppedIds: list.filter((e) => e.dropped).map((e) => e.id),
  };
}

// ============================================================================
// 3. KALORIEN- & MAKRO-ANPASSUNG (Spec N1–N8)
// ============================================================================

/**
 * N1: Grundumsatz in kcal — Katch-McArdle mit Körperfettanteil (370 + 21,6 × Magermasse),
 * sonst Mifflin-St.Jeor (10×Gewicht + 6,25×Größe − 5×Alter ± Geschlecht).
 * Profil: { sex: 'm'|'w', age, heightCm, weightKg, bodyFatPct? }
 */
export function bmrKcal(profile) {
  const { sex, age, heightCm, weightKg, bodyFatPct } = profile;
  if (bodyFatPct != null && bodyFatPct > 0 && bodyFatPct < 100) {
    const leanMass = weightKg * (1 - bodyFatPct / 100);
    return 370 + 21.6 * leanMass;
  }
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age;
  return sex === 'm' ? base + 5 : base - 161;
}

/**
 * N2: Täglicher Kalorienbedarf.
 * mesoCycleIndex 0 (erster 6-Wochen-Zyklus): ERHALTUNGSkalorien (BMR × PAL).
 * Ab Zyklus 1: fat_loss -> sanftes Defizit (CFG.NUTRITION.DEFICIT_PCT_AFTER_MESO1,
 * gedeckelt auf DEFICIT_MAX_KCAL, Floor MIN_KCAL); muscle -> SURPLUS_KCAL.
 */
export function dailyCalorieTarget(profile, mesoCycleIndex) {
  const tdee = bmrKcal(profile) * profile.pal;
  if (mesoCycleIndex < 1) return Math.round(tdee);
  if (profile.goal === 'fat_loss') {
    const deficit = Math.min(tdee * CFG.NUTRITION.DEFICIT_PCT_AFTER_MESO1, CFG.NUTRITION.DEFICIT_MAX_KCAL);
    return Math.max(CFG.NUTRITION.MIN_KCAL, Math.round(tdee - deficit));
  }
  const surplus = CFG.NUTRITION.SURPLUS_KCAL[profile.goal] ?? 0;
  return Math.round(tdee + surplus);
}

/**
 * N8: Makro-Split — Protein priorisiert in g/kg (zielabhängig, CFG.NUTRITION.PROTEIN_G_PER_KG),
 * Fett mindestens FAT_MIN_PCT der Kalorien, Kohlenhydrate = Restkalorien.
 * Rückgabe: { kcal, proteinG, carbsG, fatG }
 */
export function macrosFor(kcalTarget, weightKg, goal) {
  const proteinG = Math.round(weightKg * (CFG.NUTRITION.PROTEIN_G_PER_KG[goal] ?? 1.6));
  const proteinKcal = proteinG * CFG.NUTRITION.KCAL_PRO_G.protein;
  let fatG = Math.round((kcalTarget * CFG.NUTRITION.FAT_MIN_PCT) / CFG.NUTRITION.KCAL_PRO_G.fat);
  const fatMax = Math.floor(Math.max(0, kcalTarget - proteinKcal) / CFG.NUTRITION.KCAL_PRO_G.fat);
  fatG = Math.min(fatG, fatMax);
  const restKcal = Math.max(0, kcalTarget - proteinKcal - fatG * CFG.NUTRITION.KCAL_PRO_G.fat);
  const carbsG = Math.round(restKcal / CFG.NUTRITION.KCAL_PRO_G.carbs);
  return { kcal: Math.round(kcalTarget), proteinG, carbsG, fatG };
}

/**
 * N7: Sport-Kompensation — Cardio-Einheiten werden voll angerechnet,
 * Schritte anteilig (CFG.NUTRITION.SPORT.schritteAnrechnung × kcalProSchritt).
 */
export function dailyTargetWithActivity(kcalTarget, cardioKcal, steps) {
  const s = CFG.NUTRITION.SPORT;
  return Math.round(kcalTarget + cardioKcal * s.cardioAnrechnung + steps * s.kcalProSchritt * s.schritteAnrechnung);
}

/**
 * N4/N5: Wöchentlicher Gewichtstrend in kg/Woche per Kleinstquadrate über die
 * Gewichtshistorie (measurements: [{ date: 'yyyy-mm-dd', weightKg }]).
 * null, bis mindestens 2 Messungen vorliegen.
 */
export function weeklyWeightTrend(measurements) {
  if (!measurements || measurements.length < 2) return null;
  const sorted = [...measurements].sort((a, b) => a.date.localeCompare(b.date));
  const t0 = new Date(sorted[0].date).getTime();
  const weekMs = 7 * 24 * 60 * 60 * 1000;
  const xs = sorted.map((m) => (new Date(m.date).getTime() - t0) / weekMs);
  const ys = sorted.map((m) => m.weightKg);
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    num += dx * (ys[i] - my);
    den += dx * dx;
  }
  return den === 0 ? null : num / den;
}

/**
 * N6: Wöchentliche automatische Kalorien-Korrektur (Ernährungs-Check-in).
 * Vergleicht den tatsächlichen Gewichtstrend mit dem Zieltempo
 * (CFG.NUTRITION.TARGET_TEMPO_PCT[goal] × weightKg, ± TEMPO_TOLERANCE_PCT):
 * - Trend über Zielkurs (zu wenig Abnahme / zu viel Zunahme) -> Ziel − ADJUST_STEP_KCAL
 * - Trend unter Zielkurs (zu schnell ab-/zugenommen)         -> Ziel + ADJUST_STEP_KCAL
 * - im Korridor                                               -> keine Änderung
 * Ergebnis wird auf MIN_KCAL begrenzt.
 */
export function weeklyCalorieAdjustment({ currentTargetKcal, goal, weightKg, trendKgPerWeek }) {
  if (trendKgPerWeek == null) {
    return { checkinNeeded: false, newTargetKcal: currentTargetKcal, deltaKcal: 0, note: 'Zu wenig Gewichtsdaten — weiter täglich eintragen.' };
  }
  const targetTempo = CFG.NUTRITION.TARGET_TEMPO_PCT[goal] * weightKg; // kg/Woche (negativ bei fat_loss)
  const tolerance = CFG.NUTRITION.TEMPO_TOLERANCE_PCT * weightKg;
  const deviation = trendKgPerWeek - targetTempo;
  let deltaKcal = 0;
  if (deviation > tolerance) deltaKcal = -CFG.NUTRITION.ADJUST_STEP_KCAL;
  else if (deviation < -tolerance) deltaKcal = CFG.NUTRITION.ADJUST_STEP_KCAL;
  const newTargetKcal = Math.max(CFG.NUTRITION.MIN_KCAL, currentTargetKcal + deltaKcal);
  const note =
    deltaKcal < 0
      ? `Trend ${trendKgPerWeek.toFixed(2)} kg/Woche über Zielkurs — Defizit um ${CFG.NUTRITION.ADJUST_STEP_KCAL} kcal verschärft.`
      : deltaKcal > 0
        ? `Trend ${trendKgPerWeek.toFixed(2)} kg/Woche unter Zielkurs — Ziel um ${CFG.NUTRITION.ADJUST_STEP_KCAL} kcal erhöht.`
        : 'Gewichtstrend im Zielkorridor — Kalorienziel bleibt.';
  return { checkinNeeded: deltaKcal !== 0, newTargetKcal, deltaKcal: newTargetKcal - currentTargetKcal, note };
}

// ============================================================================
// 8. WOCHENSPLIT — welcher Trainingstag trainiert welche Muskelgruppen (Spec: Split je Trainingstagen)
// ============================================================================

/** Split-Typen je Anzahl Trainingstage pro Woche. */
export const SPLIT_MUSCLES = {
  full_body: ['legs', 'chest', 'back', 'shoulders', 'arms', 'core'],
  upper: ['chest', 'back', 'shoulders', 'arms'],
  lower: ['legs', 'core'],
  push: ['chest', 'shoulders', 'arms'],
  pull: ['back', 'arms'],
  legs: ['legs', 'core'],
};

export const SPLIT_LABELS = {
  full_body: 'Ganzkörper',
  upper: 'Oberkörper',
  lower: 'Unterkörper',
  push: 'Push',
  pull: 'Pull',
  legs: 'Beine',
};

/** Max. Übungen pro Tag — ein Tag soll nicht vollgepackt sein. */
export const MAX_EXERCISES_PER_DAY = { full_body: 6, upper: 5, lower: 5, push: 5, pull: 5, legs: 5 };

/**
 * Split-Struktur je Anzahl Trainingstage (genau n Einträge, in Wochenordnung):
 * 1–3 Tage Ganzkörper, 4 Tage Ober/Unter alternating, 5–6 Tage Push/Pull/Beine/…
 */
export function splitFor(daysPerWeek) {
  const n = Math.max(1, Math.min(6, daysPerWeek));
  if (n <= 3) return Array(n).fill('full_body');
  if (n === 4) return ['upper', 'lower', 'upper', 'lower'];
  return ['push', 'pull', 'legs', 'upper', 'lower', 'full_body'].slice(0, n);
}

/**
 * Wählt die Übungen für einen Split-Tag: pro Muskelgruppe round-robin, Grundübungen (compound)
 * zuerst, Deckel MAX_EXERCISES_PER_DAY. dayIndex rotiert die Muskelgruppen-Reihenfolge, damit
 * gleiche Splits (z. B. 3× Ganzkörper) nicht jeden Tag dieselben Übungen liefern.
 * @param {Array} exercises alle verfügbaren Übungen (mit muscle_group, category, id, name)
 * @param {string} split Split-Typ @param {number} dayIndex 0-basierter Index des Trainingstags
 * @returns {Array} gewählte Übungen (max. Deckel), Reihenfolge = Trainingsreihenfolge
 */
export function pickExercisesForDay(exercises, split, dayIndex = 0) {
  const muscles = SPLIT_MUSCLES[split] ?? SPLIT_MUSCLES.full_body;
  const cap = MAX_EXERCISES_PER_DAY[split] ?? 6;
  const rot = muscles.length > 0 ? dayIndex % muscles.length : 0;
  const orderedMuscles = [...muscles.slice(rot), ...muscles.slice(0, rot)];
  const candidates = exercises.filter((e) => orderedMuscles.includes(e.muscle_group));
  const byMuscle = new Map(
    orderedMuscles.map((m) => {
      const list = candidates
        .filter((e) => e.muscle_group === m)
        .sort((a, b) => (a.category === 'compound' ? 0 : 1) - (b.category === 'compound' ? 0 : 1) || String(a.name).localeCompare(String(b.name)));
      // pro Muskelgruppe um dayIndex rotieren -> gleiche Splits liefern nicht dieselben Übungen
      const off = list.length > 0 ? dayIndex % list.length : 0; // nur dayIndex — Muscle-Order rotiert schon separat
      return [m, [...list.slice(off), ...list.slice(0, off)]];
    }),
  );
  const chosen = [];
  let added = true;
  while (chosen.length < cap && added) {
    added = false;
    for (const m of orderedMuscles) {
      if (chosen.length >= cap) break;
      const next = (byMuscle.get(m) ?? []).find((e) => !chosen.includes(e));
      if (next) {
        chosen.push(next);
        added = true;
      }
    }
  }
  return chosen;
}

/**
 * Wettkampf-Lifts -> Übungs-IDs in der Datenbank (für die Kraftlevel-Anzeige).
 * Pro Lift wird das höchste e1RM (Epley) über die zugehörigen Übungen ermittelt.
 */
export const LIFT_EXERCISE_IDS = {
  Bench: ['barbell_bench', 'dumbbell_bench'],
  Squat: ['barbell_squat'],
  Deadlift: ['deadlift', 'romanian_deadlift'],
};

/**
 * Perzentil des e1RM innerhalb der Körpergewichts-Klasse (OpenPowerlifting,
 * public/opl-percentiles.json — Form: { lift: { sex: { bucket: { n, p50, p75, p90 } } } }).
 * Liefert 25/50/75/90 oder null (keine Daten). bucket = Körpergewicht auf 10 kg gerundet;
 * bei fehlendem Bucket wird der nächstkleinere genommen.
 */
export function percentileOf(lift, sex, e1rmKg, bodyweightKg, table) {
  if (!table || bodyweightKg <= 0 || e1rmKg <= 0) return null;
  const bySex = table[lift]?.[sex] ?? table[lift]?.M;
  if (!bySex) return null;
  const bucket = String(Math.floor(bodyweightKg / 10) * 10);
  const entry = bySex[bucket] ?? bySex[String(Math.floor(bodyweightKg / 10) * 10 - 10)];
  if (!entry) return null;
  if (e1rmKg >= entry.p90) return 90;
  if (e1rmKg >= entry.p75) return 75;
  if (e1rmKg >= entry.p50) return 50;
  return 25;
}

/**
 * Wendet eine gespeicherte Drag&Drop-Reihenfolge (workout_order: [{exercise_id, position}])
 * auf eine Übungsliste an. IDs ohne Eintrag behalten ihre bisherige relative Reihenfolge
 * und wandern ans Ende. Array.prototype.sort ist stabil -> Fallback-Reihenfolge bleibt.
 */
export function applyStoredOrder(items, orderRows) {
  if (!Array.isArray(orderRows) || orderRows.length === 0) return items;
  const posOf = new Map(orderRows.map((r) => [String(r.exercise_id), r.position]));
  return [...items].sort((a, b) => {
    const pa = posOf.get(String(a.id));
    const pb = posOf.get(String(b.id));
    if (pa != null && pb != null) return pa - pb;
    if (pa != null) return -1;
    if (pb != null) return 1;
    return 0;
  });
}

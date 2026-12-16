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

/** Zeit-Übung? target_reps endet auf 's' (z. B. '30-60s') -> Sekunden statt Wdh, RIR = null. */
export function isTimedReps(targetReps) {
  return /s\s*$/.test(String(targetReps ?? ''));
}

/**
 * Satzpause nach Übungstyp — evidenzbasiert (Quellen via PubMed):
 * - Grgic et al. 2018, Sports Med 48(1):137-151, DOI 10.1007/s40279-017-0788-x (PMID 28933024):
 *   bei Trainierten sind >2 min Rest nötig für maximale Kraftzuwächse (Untrainierte 60-120 s)
 * - Schoenfeld et al. 2016, J Strength Cond Res 30(7):1805-1812, DOI 10.1519/JSC.0000000000001272
 *   (PMID 26605807): 8-Wochen-RCT, 3 min vs. 1 min Rest -> signifikant mehr Kraft UND Hypertrophie
 * - Meta-Analyse RCTs, Front Physiol 2026, DOI 10.3389/fphys.2026.2032957 (PMID 43194899):
 *   längere Interset-Pausen -> stärkere Kraftadaptation
 * - NSCA/ACSM-Leitlinien: Kraft/Power (Mehrgelenker, 1-6 Wdh) 2-5 min; Hypertrophie Mehrgelenker
 *   1,5-3 min; Einzelgelenker/Isolation 30-90 s; muskuläre Ausdauer 30-60 s
 * - 3 min = 5 min leistungsgleich bei 5×5 schweren Sätzen (IJSPP 2019, DOI 10.1123/ijspp.2018-0480,
 *   PMID 30676141); perzeptiv geregelte Pausen gleichwertig (JSCR 2024, DOI 10.1519/JSC.0000000000004649,
 *   PMID 38088894) -> Grundübungen ≤6 Wdh bekommen eine RIR-adaptive Pause: Satz am Limit
 *   (RIR ≤ hardRirMax) -> 5 min, RIR 2 -> 4 min, locker (RIR ≥ easyRirMin) -> 3 min.
 * lastSet: { rir } des soeben geloggten Satzes (null = unbekannt -> heavyFallback 4 min).
 * Rückgabe: { seconds, reason } — reason ist der UI-Hinweis im Pausen-Timer.
 */
export function restInfoFor(exercise, lastSet) {
  const R = CFG.DAY_FORM.restS;
  const kat = String(exercise?.kategorie ?? 'kraft');
  if (kat === 'cardio' || kat === 'mobility') return { seconds: R.cardio, reason: 'Cardio/Mobility' };
  if (isTimedReps(exercise?.target_reps)) return { seconds: R.timed, reason: 'Zeitübung' };
  if (String(exercise?.category ?? '') === 'compound') {
    const [, hi] = parseRepsRange(exercise?.target_reps);
    if (Number(hi) <= CFG.DAY_FORM.heavyRepsMax) {
      const rir = lastSet?.rir;
      const seconds =
        rir == null ? R.heavyFallback : rir <= CFG.DAY_FORM.restS.hardRirMax ? R.heavyByRir.hard : rir >= CFG.DAY_FORM.restS.easyRirMin ? R.heavyByRir.easy : R.heavyByRir.mid;
      return { seconds, reason: `Grundübung (schwer${rir != null ? `, RIR ${rir}` : ''})` };
    }
    return { seconds: R.compound, reason: 'Grundübung' };
  }
  return { seconds: R.isolation, reason: 'Isolationsübung' };
}

/** Satzpause in Sekunden für eine Übung (siehe restInfoFor). */
export function restSecondsFor(exercise, lastSet) {
  return restInfoFor(exercise, lastSet).seconds;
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

/** Geschätzte Dauer einer Übung in Minuten (Spec T18: secPerRep + typabhängige Satzpausen). */
export function estimateExerciseMinutes(exercise, sets) {
  const [lo, hi] = parseRepsRange(exercise.target_reps);
  const avgReps = (lo + hi) / 2;
  const workS = sets * avgReps * CFG.DAY_FORM.secPerRep;
  const restS = Math.max(0, sets - 1) * restSecondsFor(exercise);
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

/**
 * Bündelt doppelte Übungen einer Tagesliste: exakt gleiche exercise_id (gleiche
 * Ausführung) kommt nur einmal vor — default_sets/sets werden summiert, position
 * bleibt die des ersten Vorkommens. Verschiedene Varianten (andere id, z. B.
 * „Klimmzug eng“) bleiben getrennte Einträge. Dadurch kollidieren auch die
 * Satz-Keys (exercise_id#set_index) nicht und workout_logs bleibt eindeutig.
 * Originalliste wird nicht mutiert.
 */
export function bundleDuplicateExercises(items) {
  const out = [];
  const idxOf = new Map();
  for (const ex of items ?? []) {
    const id = String(ex.id);
    const i = idxOf.get(id);
    if (i != null) {
      const b = out[i];
      if (b.default_sets != null || ex.default_sets != null) {
        b.default_sets = Number(b.default_sets ?? 0) + Number(ex.default_sets ?? 0);
      }
      if (b.sets != null || ex.sets != null) {
        b.sets = Number(b.sets ?? 0) + Number(ex.sets ?? 0);
      }
      if (Number(ex.position ?? Infinity) < Number(b.position ?? Infinity)) b.position = ex.position;
      continue;
    }
    idxOf.set(id, out.length);
    out.push({ ...ex });
  }
  return out;
}

// ============================================================================
// 9. ADAPTATION — mitlernender Algorithmus (Spec §4–5: ACWR, Deload, Double
//    Progression, Guardrails, user_params-Lernen). Reine Funktionen + dünne
//    SQL-Leseadapter (workout_logs / body_metrics / user_params / plan_weeks).
// ============================================================================

const clampNum = (v, min, max) => Math.min(max, Math.max(min, v));

/** ISO-Datum (yyyy-mm-dd) um n Tage verschieben — ohne Zeitzonen-Falle. */
export function shiftDateISO(dateISO, days) {
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${dt.getFullYear()}-${mm}-${dd}`;
}

/** Montag der Woche eines ISO-Datums (yyyy-mm-dd). */
export function mondayOfISO(dateISO) {
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return shiftDateISO(dateISO, -((dt.getDay() + 6) % 7));
}

/** 1-basierte Wochennummer seit Startdatum (created_at), heute = Woche 1. */
export function weekIndexOf(createdAtISO, todayISO) {
  const a = new Date(String(createdAtISO).slice(0, 10) + 'T12:00:00').getTime();
  const b = new Date(todayISO + 'T12:00:00').getTime();
  return Math.max(1, Math.floor((b - a) / (7 * 24 * 60 * 60 * 1000)) + 1);
}

// --- 9.1 Kernformeln (Spec §4) ---

/** RIR → RPE: rpe = 10 - rir (rir null -> null, nicht erfasst). */
export function rirToRpe(rir) {
  return rir == null ? null : 10 - Number(rir);
}

/** Geschätztes 1RM nach Brzycki: e1rm = gewicht * 36 / (37 - wdh), gültig bis ca. 10 Wdh. */
export function brzycki1RM(weightKg, reps) {
  if (reps <= 0 || reps > CFG.ADAPTATION.brzyckiMaxReps) return weightKg;
  return (weightKg * 36) / (37 - reps);
}

/**
 * Satzbelastung Kraft: satz_load = gewicht * wdh * rpe / 10.
 * RIR nicht erfasst (null) -> RPE 10 annehmen (konservativ, Satz bis zum Versagen).
 * set: { weightKg|weight_kg, reps, rir }
 */
export function setLoad(set) {
  const weight = Number(set.weightKg ?? set.weight_kg ?? 0);
  const reps = Number(set.reps ?? 0);
  const rpe = rirToRpe(set.rir) ?? 10;
  return (weight * reps * rpe) / 10;
}

/** Session-Belastung Kraft: Summe aller satz_load. */
export function sessionLoad(sets) {
  return (sets ?? []).reduce((sum, s) => sum + setLoad(s), 0);
}

/** Cardio-TRIMP: dauer_min * (hf_avg - hf_ruhe) / (hf_max - hf_ruhe). */
export function trimpLoad(dauerMin, hfAvg, hfRuhe, hfMax) {
  const den = hfMax - hfRuhe;
  if (den <= 0 || hfAvg == null || dauerMin <= 0) return 0;
  return (dauerMin * (hfAvg - hfRuhe)) / den;
}

/** Mobility: dauer_min * 2 (eigener Topf, niedrige Intensität). */
export function mobilityLoad(dauerMin) {
  return dauerMin * CFG.ADAPTATION.mobilityLoadPerMin;
}

/**
 * ACWR aus chronologischen Tageslasten (älteste zuerst, Resttage = 0):
 * Acute = Summe letzte 7 Tage; Chronic = Ø letzte 28 Tage als Wochenlast (× 7);
 * in den ersten 4 Wochen (weniger als 28 Tage) ist Chronic = bisheriger Tages-Ø × 7.
 * acwr = acute / chronic (null, wenn noch keine Belastung geloggt).
 */
export function acwrFromDailyLoads(dailyLoads) {
  const n = dailyLoads.length;
  if (n === 0) return { acute: 0, chronic: 0, acwr: null };
  const acute = dailyLoads.slice(-CFG.ADAPTATION.acuteDays).reduce((a, b) => a + b, 0);
  const window = dailyLoads.slice(-CFG.ADAPTATION.chronicDays); // < 28 Tage -> alle bisherigen
  const chronicDaily = window.reduce((a, b) => a + b, 0) / window.length;
  const chronic = chronicDaily * 7;
  return { acute, chronic, acwr: chronic > 0 ? acute / chronic : null };
}

// --- 9.2 Double Progression + Guardrails (Spec §5.1, §5.4) ---

/**
 * Guardrails für eine Steigerung (immer zuerst, Spec §5.4):
 * - ACWR > acwr_hoch -> nie steigern (und nie 2 Wochen in Folge bei ACWR > 1,3,
 *   wird über lastWeekProgressed abgebildet)
 * - Neueinsteiger (erste 2 Wochen) + Muskelkater-Ø > 1 -> keine Steigerung
 * Rückgabe: { allow, reasons }
 */
export function progressionGuards({ acwr, params, wochenAlt, katerAvg, lastWeekProgressed = false }) {
  const reasons = [];
  if (acwr != null && acwr > params.acwr_hoch) {
    reasons.push(`ACWR ${acwr.toFixed(2)} > ${params.acwr_hoch} — nie steigern bei ACWR > 1,3`);
  }
  if (lastWeekProgressed && acwr != null && acwr > params.acwr_hoch) {
    reasons.push('nie zwei aufeinanderfolgende Wochen steigern bei ACWR > 1,3');
  }
  if (wochenAlt < CFG.ADAPTATION.newUserWeeks && katerAvg != null && katerAvg > CFG.ADAPTATION.newUserKaterMax) {
    reasons.push(`Neueinsteiger: erste ${CFG.ADAPTATION.newUserWeeks} Wochen keine Steigerung bei Muskelkater > ${CFG.ADAPTATION.newUserKaterMax}`);
  }
  return { allow: reasons.length === 0, reasons };
}

/**
 * Double Progression nach einer Übungseinheit (Spec §5.1):
 * alle Sätze im Wdh-Bereich [wdhMin, wdhMax] UND rir <= rirZiel (rir null gilt als ok)
 * -> gewichtNeu = gewicht * (1 + progressionsrate), Wdh zurück auf wdhMin.
 * Sonst Gewicht halten. Guardrails (allow=false) -> blockiert, Gewicht halten.
 */
export function doubleProgression({ sets, wdhMin, wdhMax, rirZiel, gewicht, progressionsrate, guard }) {
  const g = guard ?? { allow: true, reasons: [] };
  if (!g.allow) {
    return { action: 'blocked', reasons: g.reasons ?? [], gewichtNeu: gewicht, wdhNeu: wdhMax };
  }
  const inRange = sets.length > 0 && sets.every((s) => s.reps >= wdhMin && s.reps <= wdhMax);
  const rirOk = sets.every((s) => s.rir == null || s.rir <= rirZiel);
  if (inRange && rirOk) {
    return {
      action: 'progress',
      gewichtNeu: gewicht * (1 + progressionsrate),
      wdhNeu: wdhMin,
      reasons: [`Alle ${sets.length} Sätze im Bereich ${wdhMin}–${wdhMax} bei RIR ≤ ${rirZiel} — Gewicht × (1 + ${progressionsrate})`],
    };
  }
  return { action: 'hold', gewichtNeu: gewicht, wdhNeu: wdhMax, reasons: ['Ziel noch nicht in allen Sätzen erreicht — Gewicht halten'] };
}

/**
 * Guardrail Schmerzen/Verletzung (Spec §5.4): gesperrte Übungen werden entfernt,
 * solange eine Sperre aktiv ist, wird das Volumen halbiert (painVolumeFactor).
 * items: [{ id, sets, ... }]
 */
export function applyPainGuard(items, lockedExerciseIds) {
  const locked = new Set((lockedExerciseIds ?? []).map(String));
  const kept = items.filter((it) => !locked.has(String(it.id)));
  const volumeFactor = locked.size > 0 ? CFG.ADAPTATION.painVolumeFactor : 1;
  const out = kept.map((it) => (volumeFactor < 1 ? { ...it, sets: Math.max(1, Math.round((it.sets ?? 1) * volumeFactor)) } : { ...it }));
  return { items: out, lockedIds: [...locked], volumeFactor };
}

// --- 9.3 Wochen-Update (Spec §5.2) + Mitlernen (Spec §5.3) ---

/**
 * Wochen-Update (einmal pro abgeschlossener Woche, Spec §5.2).
 * input: {
 *   woche,               // 1-basierte Wochennummer
 *   dailyLoads,          // chronologische Tageslasten (letzte 28+ Tage, Resttage 0)
 *   rpeAvg,              // Ø RPE diese Woche (null = keine Logs)
 *   schlafAvg,           // Ø Schlaf diese Woche in h (null = keine Daten)
 *   katerAvg,            // Ø Muskelkater diese Woche 0–3 (null = keine Daten)
 *   zieleZweiWochenErreicht, // boolean — 2 Wochen in Folge Ziele erreicht
 *   lastWeekProgressed,  // boolean — letzte Woche gesteigert (Guardrail ACWR > 1,3)
 *   params,              // { progressionsrate, acwr_hoch, rpe_limit }
 *   wochenAlt,           // Wochen seit Registrierung (Guardrail Neueinsteiger)
 * }
 * Rückgabe: { woche, phase: 'aufbau'|'deload', volumeFactor, kraftFactor, cardioDauerFactor,
 *             mobilityDauerMin, dauerProgressionMin, acwr, acute, chronic,
 *             rpeAvg, schlafAvg, katerAvg, reasons, progressed, paramsNeu }
 * V2: kraftFactor/cardioDauerFactor = 0,8 im Deload (Kraft-Volumen + Cardio-Dauer),
 *     mobilityDauerMin = 10 bei Deload + Kater-Ø > 2 (sonst null = Mobility konstant),
 *     dauerProgressionMin = +5 min alle 2 Wochen bei ACWR < 1,0 (nur Aufbau).
 */
export function updateWeek(input) {
  const p = input.params;
  const { acute, chronic, acwr: acwrVal } = acwrFromDailyLoads(input.dailyLoads ?? []);
  const A = CFG.ADAPTATION;

  const reasons = [];
  let deload = false;
  if (acwrVal != null && acwrVal > p.acwr_hoch) {
    deload = true;
    reasons.push(`ACWR ${acwrVal.toFixed(2)} > ${p.acwr_hoch} (Überlastung)`);
  }
  if (input.rpeAvg != null && input.rpeAvg > p.rpe_limit) {
    deload = true;
    reasons.push(`RPE-Ø ${input.rpeAvg.toFixed(1)} > ${p.rpe_limit}`);
  }
  if (input.schlafAvg != null && input.schlafAvg < A.schlafMinH) {
    deload = true;
    reasons.push(`Schlaf-Ø ${input.schlafAvg.toFixed(1)} h < ${A.schlafMinH} h`);
  }
  if (input.katerAvg != null && input.katerAvg > A.katerMaxAvg) {
    deload = true;
    reasons.push(`Muskelkater-Ø ${input.katerAvg.toFixed(1)} > ${A.katerMaxAvg}`);
  }
  if (input.woche % A.deloadEveryNWeeks === 0) {
    deload = true;
    reasons.push(`Jede ${A.deloadEveryNWeeks}. Woche — 3+1-Periodisierung (immer Deload)`);
  }

  // progressionsrate mitlernen (Spec §5.2 + §5.3)
  let progressionsrate = p.progressionsrate;
  const isNew = input.wochenAlt < A.newUserWeeks;
  if (isNew) {
    progressionsrate = A.progressionsrate.newUser; // Neueinsteiger starten bei 0,015 (keine Steigerung in den ersten 2 Wochen)
  }
  const sweet = acwrVal != null && acwrVal >= A.sweetSpot[0] && acwrVal <= A.sweetSpot[1];
  const guard = progressionGuards({ acwr: acwrVal, params: p, wochenAlt: input.wochenAlt, katerAvg: input.katerAvg, lastWeekProgressed: input.lastWeekProgressed });
  let progressed = false;
  if (!isNew && !deload && input.zieleZweiWochenErreicht && sweet && guard.allow) {
    progressionsrate = clampNum(progressionsrate * A.progressionsrate.learnFactor, A.progressionsrate.min, A.progressionsrate.max);
    progressed = progressionsrate > p.progressionsrate;
  }
  if (deload) {
    progressionsrate = clampNum(progressionsrate * A.progressionsrate.deloadFactor, A.progressionsrate.min, A.progressionsrate.max); // §5.3: sinkt bei Deload
  }

  // V2: typ-getrennte Deload-Faktoren (Spec V2 §3): Kraft × 0,8 UND Cardio-Dauer × 0,8,
  // Mobility bleibt konstant (außer Kater-Ø > 2 -> mobilityDeloadMin 10 min)
  const kraftFactor = deload ? A.deloadVolumeFactor : 1;
  const cardioDauerFactor = deload ? A.deloadVolumeFactor : 1;
  const mobilityDauerMin = deload && input.katerAvg != null && input.katerAvg > A.katerMaxAvg ? A.mobilityDeloadMin : null;
  // V2: Progression von Cardio/Mobility nur über Dauer: +5 min alle 2 Wochen bei ACWR < 1,0 (nur Aufbau)
  const dauerProgressionMin =
    !deload && input.woche % A.dauerProgressionEveryNWeeks === 0 && acwrVal != null && acwrVal < A.dauerProgressionAcwrBelow
      ? A.dauerProgressionMin
      : 0;
  if (dauerProgressionMin > 0) {
    reasons.push(`Dauer-Progression: Cardio/Mobility +${dauerProgressionMin} min (ACWR ${acwrVal.toFixed(2)} < ${A.dauerProgressionAcwrBelow}, alle ${A.dauerProgressionEveryNWeeks} Wochen)`);
  }

  return {
    woche: input.woche,
    phase: deload ? 'deload' : 'aufbau',
    volumeFactor: deload ? A.deloadVolumeFactor : 1,
    kraftFactor,
    cardioDauerFactor,
    mobilityDauerMin,
    dauerProgressionMin,
    acwr: acwrVal,
    acute,
    chronic,
    rpeAvg: input.rpeAvg ?? null,
    schlafAvg: input.schlafAvg ?? null,
    katerAvg: input.katerAvg ?? null,
    reasons,
    progressed,
    paramsNeu: { ...p, progressionsrate },
  };
}

/**
 * Mitlernende Schicht (Spec §5.3): user_params aus den letzten 4–8 Wochen.
 * weekHistory: chronologisch [{ zieleErreicht, acwr, rpeAvg, deload }].
 * - progressionsrate steigt bei 2+ erfolgreichen Wochen, sinkt bei Deload
 * - persönliche Schwellen acwr_hoch / rpe_limit = gleitende Mittel der Werte,
 *   bei denen der Nutzer "abbiegt" (Deload ausgelöst); ohne Daten: Default behalten
 */
export function learnUserParams(weekHistory, params) {
  const A = CFG.ADAPTATION;
  const weeks = (weekHistory ?? []).slice(-A.learnWeeks[1]);
  if (weeks.length === 0) return { ...params };
  const successes = weeks.filter((w) => w.zieleErreicht).length;
  let progressionsrate = params.progressionsrate;
  if (successes >= 2) {
    progressionsrate = clampNum(progressionsrate * A.progressionsrate.learnSuccessFactor, A.progressionsrate.min, A.progressionsrate.max);
  }
  if (weeks.some((w) => w.deload)) {
    progressionsrate = clampNum(progressionsrate * A.progressionsrate.deloadFactor, A.progressionsrate.min, A.progressionsrate.max);
  }
  const bendAcwr = weeks.filter((w) => w.deload && w.acwr != null).map((w) => w.acwr);
  const acwr_hoch =
    bendAcwr.length > 0 ? clampNum(bendAcwr.reduce((a, b) => a + b, 0) / bendAcwr.length, 1.0, 1.6) : params.acwr_hoch;
  const bendRpe = weeks.filter((w) => w.deload && w.rpeAvg != null).map((w) => w.rpeAvg);
  const rpe_limit =
    bendRpe.length > 0 ? clampNum(bendRpe.reduce((a, b) => a + b, 0) / bendRpe.length, 7, 10) : params.rpe_limit;
  return { ...params, progressionsrate, acwr_hoch, rpe_limit };
}

// --- 9.4 SQL-Leseadapter (db = node:sqlite DatabaseSync) ---

/**
 * Tages-Belastungen für die letzten `days` Kalendertage bis `todayISO`, chronologisch
 * (älteste zuerst, Resttage = 0) — gemeinsamer Tages-Load aller Typen (Spec V2 §2):
 * Kraft-Satzloads (workout_logs) + Cardio-TRIMP (cardio_logs, V2) + Mobility
 * (mobility_logs, dauer_min × 2, V2a). hf = { rest, max } — Default aus CFG.ADAPTATION.
 */
export function dailyLoads(db, userId, days, todayISO, hf) {
  const start = shiftDateISO(todayISO, -(days - 1));
  const h = hf ?? { rest: CFG.ADAPTATION.hfRestDefault, max: 190 };
  const byDate = new Map();
  const add = (date, load) => byDate.set(date, (byDate.get(date) ?? 0) + load);
  const rows = db
    .prepare('SELECT date, weight_kg, reps, rir FROM workout_logs WHERE user_id = ? AND date >= ? AND date <= ? ORDER BY date')
    .all(userId, start, todayISO);
  for (const r of rows) {
    add(r.date, setLoad({ weight_kg: r.weight_kg, reps: r.reps, rir: r.rir }));
  }
  // V2: Cardio-Sessions als TRIMP dazu (Spec §4)
  const cardio = db
    .prepare('SELECT date, dauer_min, hf_avg FROM cardio_logs WHERE user_id = ? AND date >= ? AND date <= ?')
    .all(userId, start, todayISO);
  for (const c of cardio) {
    add(c.date, trimpLoad(Number(c.dauer_min), c.hf_avg != null ? Number(c.hf_avg) : null, h.rest, h.max));
  }
  // V2a: Mobility-Sessions als dauer_min × 2 dazu (eigener Topf, niedrige Intensität)
  const mobility = db
    .prepare('SELECT date, dauer_min FROM mobility_logs WHERE user_id = ? AND date >= ? AND date <= ?')
    .all(userId, start, todayISO);
  for (const m of mobility) {
    add(m.date, mobilityLoad(Number(m.dauer_min)));
  }
  const out = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = shiftDateISO(todayISO, -i);
    out.push(byDate.get(d) ?? 0);
  }
  return out;
}

/** HF-Zonen aus dem Profil: hf_max = 220 − Alter (Spec §4), hf_ruhe = Default. */
export function hfZonesForUser(db, userId) {
  const p = db.prepare('SELECT age FROM user_profile WHERE user_id = ?').get(userId);
  const age = p && p.age != null ? Number(p.age) : null;
  return { rest: CFG.ADAPTATION.hfRestDefault, max: age ? CFG.ADAPTATION.hfMaxFromAge(age) : 190 };
}

/**
 * V2-Sync (quelle 'watch'): Watch-Wert wird pro Feld nur übernommen, wenn dort
 * noch nichts eingetragen ist — manuelle App-Einträge gewinnen. quelle bleibt 'app',
 * solange ein manueller Eintrag existiert, sonst 'watch'.
 */
export function mergeWatchMetric(existing, incoming) {
  const pick = (k) => (existing && existing[k] != null ? existing[k] : (incoming[k] ?? null));
  const quelle = !existing || existing.quelle === 'watch' ? 'watch' : existing.quelle;
  return {
    schlaf_h: pick('schlaf_h'),
    hrv_ms: pick('hrv_ms'),
    schritte: pick('schritte'),
    gewicht_kg: pick('gewicht_kg'),
    muskelkater: pick('muskelkater'),
    quelle,
  };
}

/** Ø RPE der Logs seit fromISO (rpe-Spalte, sonst 10 - rir); null ohne Logs. */
export function rpeAvgFromLogs(db, userId, fromISO, toISO) {
  const rows = db
    .prepare('SELECT rir FROM workout_logs WHERE user_id = ? AND date >= ? AND date <= ? AND rir IS NOT NULL')
    .all(userId, fromISO, toISO);
  if (rows.length === 0) return null;
  const sum = rows.reduce((a, r) => a + (rirToRpe(r.rir) ?? 0), 0);
  return sum / rows.length;
}

/** Ø-Werte der body_metrics seit fromISO (bis toISO): { schlafAvg, hrvAvg, schritteAvg, katerAvg } — null je Feld ohne Daten. */
export function bodyAverages(db, userId, fromISO, toISO) {
  const rows = db
    .prepare('SELECT schlaf_h, hrv_ms, schritte, muskelkater FROM body_metrics WHERE user_id = ? AND date >= ? AND date <= ?')
    .all(userId, fromISO, toISO);
  const avg = (key) => {
    const vals = rows.map((r) => r[key]).filter((v) => v != null);
    return vals.length === 0 ? null : vals.reduce((a, b) => a + Number(b), 0) / vals.length;
  };
  return { schlafAvg: avg('schlaf_h'), hrvAvg: avg('hrv_ms'), schritteAvg: avg('schritte'), katerAvg: avg('muskelkater') };
}

/** user_params-Zeile des Users — legt Defaults an, falls noch nicht vorhanden (Spec §3). */
export function ensureUserParams(db, userId) {
  const row = db.prepare('SELECT * FROM user_params WHERE user_id = ?').get(userId);
  if (row) return row;
  db.prepare('INSERT INTO user_params (user_id) VALUES (?)').run(userId);
  return db.prepare('SELECT * FROM user_params WHERE user_id = ?').get(userId);
}

/**
 * Zielerreichung einer Woche (Spec §5.2 "Ziele erreicht"): Anteil der geloggten
 * Sätze im Wdh-Zielbereich der Übung mit rir <= Ziel-RIR. erreicht = Anteil >= 0,8
 * und mindestens 3 Sätze (sonst nicht bewertbar).
 */
export function goalAttainment(db, userId, fromISO, toISO) {
  const rows = db
    .prepare(
      `SELECT w.reps, w.rir, e.target_reps, e.target_rir FROM workout_logs w
       JOIN exercises e ON e.id = w.exercise_id
       WHERE w.user_id = ? AND w.date >= ? AND w.date <= ?`,
    )
    .all(userId, fromISO, toISO);
  if (rows.length === 0) return { sets: 0, successRatio: null, erreicht: false };
  let ok = 0;
  for (const r of rows) {
    const [lo, hi] = parseRepsRange(r.target_reps);
    const rirZiel = r.target_rir ?? 2;
    if (r.reps >= lo && r.reps <= hi && (r.rir == null || r.rir <= rirZiel)) ok++;
  }
  const successRatio = ok / rows.length;
  return { sets: rows.length, successRatio, erreicht: rows.length >= 3 && successRatio >= 0.8 };
}

// ============================================================================
// 10. V2/V3 — Cardio-/Mobility-Pläne + Gamification
// ============================================================================

// Rotation der geplanten Dauer innerhalb der CFG-Bereiche (V2: Cardio 20–45 min, Mobility 10–15 min)
const CARDIO_DAUER_ROT = [20, 30, 45, 25, 35, 40];
const MOBILITY_DAUER_ROT = [10, 15, 12];

/**
 * Verteilt `count` Einheiten gleichmäßig auf `total` Tage (0-basierte Indizes).
 * count wird auf total gedeckelt; total <= 0 -> [].
 * Beispiele: (4, 2) -> [0, 2]; (5, 3) -> [0, 1, 3]; (3, 2) -> [0, 1].
 */
export function spreadIndices(total, count) {
  const t = Math.max(0, Math.floor(total));
  const c = Math.max(0, Math.min(Math.floor(count), t));
  if (t === 0 || c === 0) return [];
  const out = new Set();
  for (let k = 0; k < c; k++) out.add(Math.floor((k * t) / c));
  return [...out].sort((a, b) => a - b);
}

/**
 * V2: Wählt die Cardio-/Mobility-Einheiten für einen Trainingstag (Spec §6 V2a).
 * - Cardio 2x/Woche (3x bei Ausdauerziel, opts.cardioSessions), gleichmäßig auf die
 *   Trainingstage verteilt (spreadIndices); Dauer rotiert innerhalb 20–45 min,
 *   hf_ziel = Mitte der HF-Zone 2 (60–70 % HFmax -> CFG.ADAPTATION.hfZielPct)
 * - Mobility 3x/Woche (min(3, totalDays)), Dauer rotiert innerhalb 10–15 min
 * - Mobility-Vorschlag (V2a): opts.preferredMuscles (Muskelgruppen des heutigen Splits)
 *   werden im Pool vorne einsortiert — nach einem Beintag z. B. Hüft-/Beinbeuger-Dehnung
 * - plan_items: Cardio/Mobility mit dauer_min + hf_ziel (satz = 0 -> eigene Session-Logik)
 * exercises: Cardio-/Mobility-Pool (kategorie-Spalte, NICHT equipment-gefiltert).
 * Rückgabe: { mobility: { exercise, dauerMin } | null, cardio: { exercise, dauerMin, hfZiel } | null }
 */
export function pickCardioMobility(exercises, dayIndex, totalDays, hfMax, opts = {}) {
  const A = CFG.ADAPTATION;
  const cardioPool = exercises.filter((e) => e.kategorie === 'cardio');
  // V2a: Mobility-Pool split-gesteuert sortieren — Übungen der heute trainierten
  // Muskelgruppen zuerst (stabile Reihenfolge), dann der Rest; Rotation per dayIndex
  const preferred = new Set(opts.preferredMuscles ?? []);
  const mobilityPool = exercises
    .filter((e) => e.kategorie === 'mobility')
    .sort((a, b) => (preferred.has(b.muscle_group) ? 1 : 0) - (preferred.has(a.muscle_group) ? 1 : 0));
  const cardioSessions = Math.max(1, Math.floor(opts.cardioSessions ?? A.cardioSessionsPerWeek));
  const mobilitySessions = Math.max(1, Math.floor(opts.mobilitySessions ?? A.mobilitySessionsPerWeek));
  const cardioDays = new Set(spreadIndices(totalDays, cardioSessions));
  const mobilityDays = new Set(spreadIndices(totalDays, mobilitySessions));

  let mobility = null;
  if (mobilityPool.length > 0 && mobilityDays.has(dayIndex)) {
    const ex = mobilityPool[dayIndex % mobilityPool.length];
    const [lo, hi] = A.mobilityDauerRange;
    const dauer = Math.min(hi, Math.max(lo, MOBILITY_DAUER_ROT[dayIndex % MOBILITY_DAUER_ROT.length] ?? lo));
    mobility = { exercise: ex, dauerMin: dauer };
  }
  let cardio = null;
  if (cardioPool.length > 0 && cardioDays.has(dayIndex)) {
    const ex = cardioPool[dayIndex % cardioPool.length];
    const [lo, hi] = A.cardioDauerRange;
    const dauer = Math.min(hi, Math.max(lo, CARDIO_DAUER_ROT[dayIndex % CARDIO_DAUER_ROT.length] ?? lo));
    cardio = {
      exercise: ex,
      dauerMin: dauer,
      hfZiel: Math.round((hfMax ?? 190) * A.hfZielPct), // Mitte Zone 2 (60–70 % HFmax)
    };
  }
  return { mobility, cardio };
}

/**
 * V2: Effektive geplante Dauer eines plan_items aus der Wochen-Entscheidung (plan_weeks).
 * - Cardio: basis × cardioDauerFactor (Deload × 0,8) + akkumulierter dauerBonusMin, gedeckelt
 * - Mobility: Deload + Kater-Ø > 2 -> mobilityDauerMin (konstant 10 min), sonst basis + dauerBonusMin
 *   (Deload skaliert Mobility NICHT — Spec V2 §3); dauerBonusMin = +5 min alle 2 Wochen bei ACWR < 1,0
 * decision: geparste plan_weeks.decision-Zeile (oder updateWeek-Ergebnis + dauerBonusMin).
 */
export function effectiveDauerMin(baseMin, kategorie, decision) {
  const A = CFG.ADAPTATION;
  const base = Number(baseMin ?? 0);
  if (base <= 0) return base;
  const bonus = Math.min(Math.max(0, Number(decision?.dauerBonusMin ?? 0)), A.dauerBonusMax);
  if (kategorie === 'cardio') {
    const factor = Number(decision?.cardioDauerFactor ?? 1);
    return clampNum(Math.round(base * factor) + bonus, 5, A.cardioDauerMax);
  }
  if (kategorie === 'mobility') {
    if (decision?.mobilityDauerMin != null) return Number(decision.mobilityDauerMin);
    return clampNum(base + bonus, 5, A.mobilityDauerMax);
  }
  return base;
}

/**
 * V3 Gamification — reine Stats-Funktion (einfach testbar).
 * xp = Sätze × 10 + Trainingstage × 100; Level = floor(sqrt(xp/100)) + 1,
 * xp für Level L = 100·(L−1)². Badges mit Fortschritt [cur, target].
 */
export function gamificationStats({ totalDates, totalSets, streak, bestE1rmKg, deloadWeeks, totalWeeks }) {
  const xp = totalSets * 10 + totalDates * 100;
  const level = Math.floor(Math.sqrt(xp / 100)) + 1;
  const levelBaseXp = 100 * (level - 1) * (level - 1);
  const nextLevelXp = 100 * level * level;
  const badges = [
    { id: 'first_workout', label: 'Erstes Training', desc: '1 Trainingstag geloggt', target: 1, cur: totalDates, earned: totalDates >= 1 },
    { id: 'streak_7', label: 'Serie 7', desc: '7 geplante Trainingstage in Folge', target: 7, cur: streak, earned: streak >= 7 },
    { id: 'streak_30', label: 'Serie 30', desc: '30 geplante Trainingstage in Folge', target: 30, cur: streak, earned: streak >= 30 },
    { id: 'sets_100', label: '100 Sätze', desc: '100 Sätze gesamt geloggt', target: 100, cur: totalSets, earned: totalSets >= 100 },
    { id: 'sets_500', label: '500 Sätze', desc: '500 Sätze gesamt geloggt', target: 500, cur: totalSets, earned: totalSets >= 500 },
    { id: 'e1rm_100', label: 'e1RM 100 kg', desc: 'Geschätztes 1RM ≥ 100 kg (Brzycki)', target: 100, cur: Math.round(bestE1rmKg ?? 0), earned: (bestE1rmKg ?? 0) >= 100 },
    { id: 'deload_master', label: 'Deload gemeistert', desc: 'Deload-Woche überstanden, danach Aufbau', target: 1, cur: deloadWeeks >= 1 && totalWeeks >= 2 ? 1 : 0, earned: deloadWeeks >= 1 && totalWeeks >= 2 },
  ].map((b) => ({ ...b, progress: [Math.min(b.cur, b.target), b.target] }));
  return { xp, level, levelBaseXp, nextLevelXp, badges, stats: { totalDates, totalSets, streak, bestE1rmKg } };
}

/**
 * V3 Gamification — SQL-Adapter: Stats aus workout_logs / training_days / plan_weeks.
 * Streak = aufeinanderfolgende GEPLANTE Trainingstage mit Log (heute offen bricht nicht),
 * analog zur Dashboard-Anzeige.
 */
export function gamification(db, userId) {
  const { n: totalDates } = db.prepare('SELECT COUNT(DISTINCT date) AS n FROM workout_logs WHERE user_id = ?').get(userId);
  const { n: totalSets } = db.prepare('SELECT COUNT(*) AS n FROM workout_logs WHERE user_id = ?').get(userId);
  // bestes e1RM (Brzycki, bis 10 Wdh)
  const rows = db.prepare('SELECT weight_kg, reps FROM workout_logs WHERE user_id = ? AND weight_kg > 0 AND reps > 0').all(userId);
  let bestE1rmKg = 0;
  for (const r of rows) bestE1rmKg = Math.max(bestE1rmKg, brzycki1RM(Number(r.weight_kg), Number(r.reps)));
  // Streak über geplante Trainingstage (wie Dashboard): 400 Tage rückwärts
  const days = db.prepare('SELECT weekday FROM training_days WHERE user_id = ?').all(userId).map((r) => r.weekday);
  const overrides = new Map(db.prepare('SELECT date, weekday FROM training_overrides WHERE user_id = ?').all(userId).map((r) => [r.date, r.weekday]));
  const logDates = new Set(db.prepare('SELECT DISTINCT date FROM workout_logs WHERE user_id = ?').all(userId).map((r) => r.date));
  const trainingWds = new Set(days);
  const planned = new Set();
  const today = new Date();
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  for (let i = 0; i < 400; i++) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const dayIso = iso(d);
    const wd = (d.getDay() + 6) % 7;
    const eff = overrides.get(dayIso) ?? wd;
    if (eff >= 0 && trainingWds.has(eff)) planned.add(dayIso);
  }
  let streak = 0;
  const todayIso = iso(today);
  for (const p of [...planned].sort().reverse()) {
    if (p === todayIso && !logDates.has(p)) continue;
    if (logDates.has(p)) streak += 1;
    else break;
  }
  const { d: deloadWeeks } = db.prepare("SELECT COUNT(*) AS d FROM plan_weeks WHERE user_id = ? AND phase = 'deload'").get(userId);
  const { w: totalWeeks } = db.prepare('SELECT COUNT(*) AS w FROM plan_weeks WHERE user_id = ?').get(userId);
  return gamificationStats({
    totalDates: Number(totalDates),
    totalSets: Number(totalSets),
    streak,
    bestE1rmKg,
    deloadWeeks: Number(deloadWeeks),
    totalWeeks: Number(totalWeeks),
  });
}

// ============================================================================
// 11. V3 — per-Muskelgruppen-Lernen (user_params je Muskelgruppe, Spec §5.3)
// ============================================================================

/**
 * Zielerreichung pro Muskelgruppe über einen Zeitraum (logs joined mit exercises).
 * successRatio = Anteil Sätze im Wdh-Zielbereich mit rir <= ziel.
 * Rückgabe: { [muscle_group]: { sets, successRatio, avgRir } }
 */
export function muscleGroupAttainment(db, userId, fromISO, toISO) {
  const rows = db
    .prepare(
      `SELECT e.muscle_group, w.reps, w.rir, e.target_reps, e.target_rir FROM workout_logs w
       JOIN exercises e ON e.id = w.exercise_id
       WHERE w.user_id = ? AND w.date >= ? AND w.date <= ?`,
    )
    .all(userId, fromISO, toISO);
  const groups = new Map();
  for (const r of rows) {
    const [lo, hi] = parseRepsRange(r.target_reps);
    const rirZiel = r.target_rir ?? 2;
    const g = groups.get(r.muscle_group) ?? { sets: 0, ok: 0, rirSum: 0, rirN: 0 };
    g.sets += 1;
    if (r.reps >= lo && r.reps <= hi && (r.rir == null || r.rir <= rirZiel)) g.ok += 1;
    if (r.rir != null) {
      g.rirSum += r.rir;
      g.rirN += 1;
    }
    groups.set(r.muscle_group, g);
  }
  /** @type {Record<string, {sets:number, successRatio:number|null, avgRir:number|null}>} */
  const out = {};
  for (const [mg, g] of groups) {
    out[mg] = { sets: g.sets, successRatio: g.sets > 0 ? g.ok / g.sets : null, avgRir: g.rirN > 0 ? g.rirSum / g.rirN : null };
  }
  return out;
}

/**
 * Lernt pro Muskelgruppe eine eigene progressionsrate (V3, Erweiterung von §5.3):
 * nur Gruppen mit genug Sätzen (minSets) werden angepasst; clamp wie user_params.
 * ratio >= highAt (0,8) -> base × 1,1; ratio <= lowAt (0,5) -> base × 0,9; sonst base.
 */
export function learnMuscleRates(attainmentByGroup, baseRate, opts = {}) {
  const minSets = opts.minSets ?? 6;
  const highAt = opts.highAt ?? 0.8;
  const lowAt = opts.lowAt ?? 0.5;
  const min = CFG.ADAPTATION.progressionsrate.min;
  const max = CFG.ADAPTATION.progressionsrate.max;
  /** @type {Record<string, {rate:number, sets:number, successRatio:number|null, changed:boolean}>} */
  const out = {};
  for (const [mg, g] of Object.entries(attainmentByGroup ?? {})) {
    if (!g || g.sets < minSets || g.successRatio == null) {
      out[mg] = { rate: baseRate, sets: g?.sets ?? 0, successRatio: g?.successRatio ?? null, changed: false };
      continue;
    }
    let rate = baseRate;
    let changed = false;
    if (g.successRatio >= highAt) {
      rate = clampNum(baseRate * CFG.ADAPTATION.progressionsrate.learnFactor, min, max);
      changed = rate !== baseRate;
    } else if (g.successRatio <= lowAt) {
      rate = clampNum(baseRate * CFG.ADAPTATION.progressionsrate.deloadFactor, min, max);
      changed = rate !== baseRate;
    }
    out[mg] = { rate, sets: g.sets, successRatio: g.successRatio, changed };
  }
  return out;
}

/** progressionsrate für eine Muskelgruppe: gelernter Wert aus muscle_params, sonst user_params. */
export function rateForMuscleGroup(db, userId, muscleGroup, fallbackRate) {
  try {
    const row = db.prepare('SELECT progressionsrate FROM muscle_params WHERE user_id = ? AND muscle_group = ?').get(userId, muscleGroup);
    if (row && Number(row.progressionsrate) > 0) return Number(row.progressionsrate);
  } catch {
    // Tabelle existiert noch nicht (frische DB ohne Schema-Reload) -> fallback
  }
  return fallbackRate;
}

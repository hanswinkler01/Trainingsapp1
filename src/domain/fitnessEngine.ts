import { EXERCISES } from './exercises';
import type {
  Equipment,
  Experience,
  Goal,
  MuscleGroup,
  NutritionGoals,
  PlanDay,
  PlanExercise,
} from './types';

/**
 * fitnessEngine.ts — Zentrale Berechnungs-Engine der App.
 *
 * ALLE Rechen- und Algorithmus-Regeln (Kalorien, Makros, Gewichtssteigerung,
 * RIR-Anpassung, Zeit-/Wellness-Filter, Mesozyklus) leben in dieser einen Datei.
 * Alle Schwellenwerte und Formeln stehen ganz oben in `CFG` und sind dort
 * zentral anpassbar.
 *
 * Reaktivität: Jede Funktion ist eine REINE Funktion ohne Seiteneffekte.
 * Übergibt die UI bei jeder Eingabe (Slider, Häkchen, Gewicht, Wdh.) die neuen
 * Werte, wird das Ergebnis sofort live neu berechnet.
 */

/** Ziele inkl. Spec-Erweiterung (MCI: MUSCLE_GAIN | FAT_LOSS | RECOMP | MAINTENANCE). */
export type EngineGoal = Goal | 'recomp' | 'maintenance';
export type Sex = 'm' | 'w';

// ============================================================================
// 0. KONFIGURATION — ALLE SCHWELLENWERTE & FORMELN (hier zentral anpassbar)
// ============================================================================
export const CFG = {
  // --- RIR-Steuerung (Spec T1–T7) ---
  RIR: {
    /** Ziel-RIR-Band pro Erfahrungslevel [min, max] pro Satz (Spec: NOVICE 2–3, INTERMEDIATE 2, ADVANCED 1–2). */
    defaultBand: { beginner: [2, 3], intermediate: [2, 2], advanced: [1, 2] } as Record<Experience, [number, number]>,
    /** Der letzte Satz einer Übung wird um diese RIR-Stufe härter geplant. */
    lastSetBonus: 1,
    /** RIR > maxInput ist keine valide Eingabe mehr. */
    maxInput: 10,
    /** RIR > ungenauAb gilt als zu ungenau (Spec: Werte über RIR 5). */
    ungenauAb: 5,
    /** Statt Gewicht: Wdh-Schritt bei Körpergewichtsübungen (Spec: KÖRPERGEWICHT -> reps). */
    repsStepBodyweight: 2,
  },
  // --- Gewichts-Schritte in kg (Spec CFG.WEIGHT_STEP) ---
  WEIGHT_STEP_KG: {
    barbell: 2.5, // Langhantel: kleinster sinnvoller Schritt 2,5 kg
    dumbbells: 2, // Kurzhantel
    bench: 2,
    machine: 1, // Maschine: 1 Stufe
    cable: 1,
    bodyweight: 0, // Körpergewicht -> über Wdh steigern (siehe RIR.repsStepBodyweight)
    pullup_bar: 0,
  } as Record<Equipment, number>,
  /** Beinübungen dürfen doppelt so schnell steigern (Daten: Beine +7–10 % e1RM in 8 Wochen). */
  LEGS_STEP_MULTIPLIER: 2,
  /** Unteres Gewichts-Limit (nie negativ). */
  MIN_WEIGHT_KG: 0,
  // --- Krafttest (Spec T7) ---
  STRENGTH_TEST: {
    maxSets: 3, // max. 3 Testsätze nach dem Aufwärmen
    restS: 120, // 2 Minuten Pause zwischen den Testsätzen
    epleyMaxReps: 12, // Epley-Formel nur bis 12 Wdh valide
    trainWeightPctOf1RM: 0.75, // Trainingsgewicht = Anteil des geschätzten 1RM
  },
  // --- Mesozyklus (Spec T9) ---
  MESO: {
    weeks: 6, // ein Mesozyklus dauert 6 Wochen
    deloadWeek: 6, // Woche 6 = Deload
    deloadSetFactor: 0.6, // Deload: Sätze × Faktor (reduziertes Volumen)
    deloadRirBonus: 1, // Deload: +1 RIR (geringere Intensität)
  },
  // --- Progression fürs nächste Training (Spec T6) ---
  PROGRESSION: {
    /** Wdh deutlich unter Ziel, ab denen das Gewicht gesenkt wird. */
    decreaseIfRepsBelow: 2,
  },
  // --- Volumen-Anpassung bei Stagnation (Spec T8) ---
  VOLUME: {
    stagnationWeeks: 3, // nach soviel Wochen ohne Fortschritt wird Volumen erhöht
    extraSets: 1, // +1 Satz pro Stagnation-Schritt
    maxSetsPerMusclePerWeek: 20, // Obergrenze (Schoenfeld: 10–20 Sätze/Muskel/Woche)
  },
  // --- Tagesform / Check-in / Zeitfilter (Spec T13–T18) ---
  DAY_FORM: {
    reduceBelow: 100, // Wellbeing-Slider unter 100 -> Volumen reduzieren
    dropSetBelow: 60, // Slider unter diesem Wert -> zusätzlicher Satz weg
    energieDropBelow: 3, // Energie-Level (1–5) unter diesem Wert -> 1 Satz weniger
    muskelkaterPenalty: 10, // Abzug vom Tagesform-Score bei Muskelkater (Punkte)
    shortSessionBelowMin: 30, // Zeitfilter-Schwelle in Minuten
    maxExercisesShortSession: 3, // max. Übungen bei kurzer Session (nur Grundübungen)
    secPerRep: 3, // Sekunden pro Wiederholung (Zeitschätzung)
    defaultRestS: 90, // Standard-Satzpause in Sekunden (Zeitschätzung)
  },
  // --- Ernährung & Kalorien (Spec N1–N8) ---
  NUTRITION: {
    PAL_LEVELS: [1.2, 1.375, 1.55, 1.725, 1.9], // PAL-Stufen nach DGE
    KCAL_PER_KG: 7700, // Energiegehalt von 1 kg Körperfett
    /** Protein-Ziel in g/kg Körpergewicht, je nach Trainingsziel (Spec N8). */
    PROTEIN_G_PER_KG: { muscle: 2.15, fat_loss: 1.9, recomp: 1.8, general: 1.6, maintenance: 1.4 } as Record<EngineGoal, number>,
    FAT_MIN_PCT: 0.2, // Fett mindestens 20 % der Zielkalorien (Spec N8)
    KCAL_PRO_G: { protein: 4, carbs: 4, fat: 9 }, // Atwater-Faktoren
    /** Zieltempo in % Körpergewicht pro Woche (Spec N6: 0,25–0,5 %). Negativ = Abnahme. */
    TARGET_TEMPO_PCT: { fat_loss: -0.005, muscle: 0.0025, recomp: 0.001, general: 0.002, maintenance: 0 } as Record<EngineGoal, number>,
    TEMPO_TOLERANCE_PCT: 0.0025, // Toleranzband um das Zieltempo (± % Körpergewicht/Woche)
    ADJUST_STEP_KCAL: 150, // Anpassungsschritt bei Kursabweichung (Spec N6: 100–200 kcal)
    DEFICIT_PCT_AFTER_MESO1: 0.15, // sanftes Defizit erst nach dem 1. Mesozyklus (Spec N2)
    DEFICIT_MAX_KCAL: 500, // Defizit-Deckel
    SURPLUS_KCAL: { muscle: 300, general: 150, fat_loss: 0, recomp: 0, maintenance: 0 } as Record<EngineGoal, number>, // Überschuss je Ziel
    MIN_KCAL: 1200, // absolutes Kalorien-Floor
    SPORT: {
      cardioAnrechnung: 1.0, // Cardio-Einheiten werden voll angerechnet (Spec N7, z. B. 277 kcal)
      kcalProSchritt: 0.04, // ca. 0,04 kcal pro Schritt
      schritteAnrechnung: 0.6, // Schritte werden zu 60 % angerechnet (Spec N7)
    },
  },
};

const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

// ============================================================================
// 1. ERNÄHRUNG — Grundumsatz, Kalorienziel, Makros, Trend (Spec N1–N8)
// ============================================================================

export interface KoerperProfil {
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  /** Geschätzter Körperfettanteil in % (optional — schaltet Katch-McArdle frei). */
  bodyFatPct?: number;
  pal: number;
  goal: EngineGoal;
}

export interface Messung {
  date: string; // ISO yyyy-mm-dd
  weightKg: number;
}

/**
 * N1: Grundumsatz in kcal.
 * Mit Körperfettanteil: Katch-McArdle (370 + 21,6 × Magermasse) — Körperfett fließt ein.
 * Ohne: Mifflin-St.Jeor (10×Gewicht + 6,25×Größe − 5×Alter ± Geschlecht).
 */
export function grundumsatzKcal(p: KoerperProfil): number {
  if (p.bodyFatPct != null && p.bodyFatPct > 0 && p.bodyFatPct < 100) {
    const magerMasse = p.weightKg * (1 - p.bodyFatPct / 100);
    return 370 + 21.6 * magerMasse;
  }
  const basis = 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age;
  return p.sex === 'm' ? basis + 5 : basis - 161;
}

/** N1: Leistungsumsatz = Grundumsatz × PAL-Faktor. */
export function leistungsumsatzKcal(p: KoerperProfil): number {
  return grundumsatzKcal(p) * p.pal;
}

/**
 * N2: Tägliches Kalorienziel je nach Ziel.
 * Spec: Start bewusst mit ERHALTUNGSkalorien (unabhängig vom Körperfettanteil);
 * erst nach dem 1. Mesozyklus (6 Wochen, mesoCycleIndex >= 1) wird ein SANFTES
 * Defizit (fat_loss) bzw. ein Überschuss (muscle) eingeleitet.
 */
export function zielKalorienKcal(p: KoerperProfil, mesoCycleIndex: number): number {
  const tdee = leistungsumsatzKcal(p);
  if (mesoCycleIndex < 1) return Math.round(tdee);
  if (p.goal === 'fat_loss') {
    const defizit = Math.min(tdee * CFG.NUTRITION.DEFICIT_PCT_AFTER_MESO1, CFG.NUTRITION.DEFICIT_MAX_KCAL);
    return Math.max(CFG.NUTRITION.MIN_KCAL, Math.round(tdee - defizit));
  }
  return Math.round(tdee + CFG.NUTRITION.SURPLUS_KCAL[p.goal]);
}

/**
 * N8: Makro-Split des Tages.
 * Protein priorisiert in g/kg (zielabhängig), Fett mindestens FAT_MIN_PCT der
 * Kalorien (nie mehr, als nach dem Protein übrig bleibt), Kohlenhydrate = Rest.
 */
export function makroZiele(kcalZiel: number, weightKg: number, goal: EngineGoal): NutritionGoals {
  const proteinG = Math.round(weightKg * CFG.NUTRITION.PROTEIN_G_PER_KG[goal]);
  const proteinKcal = proteinG * CFG.NUTRITION.KCAL_PRO_G.protein;
  let fatG = Math.round((kcalZiel * CFG.NUTRITION.FAT_MIN_PCT) / CFG.NUTRITION.KCAL_PRO_G.fat);
  const fatMax = Math.floor(Math.max(0, kcalZiel - proteinKcal) / CFG.NUTRITION.KCAL_PRO_G.fat);
  fatG = Math.min(fatG, fatMax);
  const restKcal = Math.max(0, kcalZiel - proteinKcal - fatG * CFG.NUTRITION.KCAL_PRO_G.fat);
  const carbsG = Math.round(restKcal / CFG.NUTRITION.KCAL_PRO_G.carbs);
  return { kcal: Math.round(kcalZiel), proteinG, carbsG, fatG };
}

/** N7: Sport-Kompensation — Cardio voll, Schritte anteilig auf das Tagesziel. */
export function tagesZielMitSport(kcalZiel: number, cardioKcal: number, schritte: number): number {
  const s = CFG.NUTRITION.SPORT;
  return Math.round(kcalZiel + cardioKcal * s.cardioAnrechnung + schritte * s.kcalProSchritt * s.schritteAnrechnung);
}

/**
 * N4/N5: Gewichtstrend in kg/Woche per Kleinstquadrate (Least Squares) über die
 * Gewichtshistorie — Basis der wöchentlichen Neuberechnung. null bis 2+ Messungen.
 */
export function gewichtstrendKgProWoche(messungen: Messung[]): number | null {
  if (messungen.length < 2) return null;
  const sortiert = [...messungen].sort((a, b) => a.date.localeCompare(b.date));
  const t0 = new Date(sortiert[0]!.date).getTime();
  const wocheMs = 7 * 24 * 60 * 60 * 1000;
  const xs = sortiert.map((m) => (new Date(m.date).getTime() - t0) / wocheMs);
  const ys = sortiert.map((m) => m.weightKg);
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    const dx = (xs[i] ?? mx) - mx;
    num += dx * ((ys[i] ?? my) - my);
    den += dx * dx;
  }
  return den === 0 ? null : num / den;
}

export interface ErnaehrungsCheckIn {
  checkinNoetig: boolean;
  neuesZielKcal: number;
  deltaKcal: number;
  note: string;
}

/**
 * N6: Ernährungs-Check-in bei Kursabweichung (lernender Algorithmus, N4).
 * Vergleicht den tatsächlichen Gewichtstrend mit dem Zieltempo (± Toleranzband):
 * - Trend oberhalb des Zielkurses (zu wenig Abnahme / zu viel Zunahme) -> Defizit
 *   verschärfen: Kalorienziel − ADJUST_STEP_KCAL.
 * - Trend unterhalb des Zielkurses (zu schnell ab-/zugenommen) -> gegensteuern:
 *   Kalorienziel + ADJUST_STEP_KCAL. Ziel: immer auf Kurs bleiben.
 */
export function ernaehrungsCheckIn(
  aktuellesZielKcal: number,
  goal: EngineGoal,
  weightKg: number,
  trendKgProWoche: number | null,
): ErnaehrungsCheckIn {
  if (trendKgProWoche === null) {
    return { checkinNoetig: false, neuesZielKcal: aktuellesZielKcal, deltaKcal: 0, note: 'Zu wenig Gewichtsdaten — fleißig weiter eintragen.' };
  }
  const zielTempo = CFG.NUTRITION.TARGET_TEMPO_PCT[goal] * weightKg; // kg/Woche (negativ bei fat_loss)
  const toleranz = CFG.NUTRITION.TEMPO_TOLERANCE_PCT * weightKg;
  const abweichung = trendKgProWoche - zielTempo;
  let delta = 0;
  if (abweichung > toleranz) delta = -CFG.NUTRITION.ADJUST_STEP_KCAL;
  else if (abweichung < -toleranz) delta = CFG.NUTRITION.ADJUST_STEP_KCAL;
  const neu = Math.max(CFG.NUTRITION.MIN_KCAL, aktuellesZielKcal + delta);
  const note =
    delta < 0
      ? `Trend ${trendKgProWoche.toFixed(2)} kg/Woche über dem Zielkurs — Defizit um ${CFG.NUTRITION.ADJUST_STEP_KCAL} kcal verschärft.`
      : delta > 0
        ? `Trend ${trendKgProWoche.toFixed(2)} kg/Woche unter dem Zielkurs — Ziel um ${CFG.NUTRITION.ADJUST_STEP_KCAL} kcal erhöht.`
        : 'Gewichtstrend im Zielkorridor — Kalorienziel bleibt.';
  return { checkinNoetig: delta !== 0, neuesZielKcal: neu, deltaKcal: neu - aktuellesZielKcal, note };
}

export interface KalorienPlan {
  /** Tagesziel inkl. Sport-Kompensation (N7). */
  kcalZiel: number;
  /** Tagesziel ohne Sport-Kompensation. */
  kcalZielOhneSport: number;
  makros: NutritionGoals;
  trendKgProWoche: number | null;
  checkIn: ErnaehrungsCheckIn;
}

/**
 * Komplette, live berechnete Ernährungs-Empfehlung:
 * Kalorieziel (N2) -> Trend-Check-in (N4–N6) -> Makros (N8) -> Sport (N7).
 * Ein Aufruf genügt — bei jeder Eingabe (Gewicht, Ziel, Messung, Cardio) neu aufrufen.
 */
export function kalorienPlan(
  p: KoerperProfil,
  mesoCycleIndex: number,
  messungen: Messung[],
  cardioKcal = 0,
  schritte = 0,
): KalorienPlan {
  const basis = zielKalorienKcal(p, mesoCycleIndex);
  const trend = gewichtstrendKgProWoche(messungen);
  const check = ernaehrungsCheckIn(basis, p.goal, p.weightKg, trend);
  const ziel = check.neuesZielKcal;
  return {
    kcalZiel: tagesZielMitSport(ziel, cardioKcal, schritte),
    kcalZielOhneSport: ziel,
    makros: makroZiele(ziel, p.weightKg, p.goal),
    trendKgProWoche: trend,
    checkIn: check,
  };
}

// ============================================================================
// 2. KRAFTTRAINING — RIR-Autoregulation (Spec T1–T7)
// ============================================================================

/**
 * T1: RIR-Zielvorgabe pro Satz — Band je Erfahrungslevel, letzter Satz um
 * lastSetBonus härter (RIR 0 = Muskelversagen).
 */
export function rirZielProSatz(experience: Experience, satzIndex: number, gesamtSaetze: number): number {
  const band = CFG.RIR.defaultBand[experience];
  const normal = Math.round((band[0] + band[1]) / 2);
  const letzter = satzIndex === gesamtSaetze - 1;
  return Math.max(0, normal - (letzter ? CFG.RIR.lastSetBonus : 0));
}

/** Gewichts-Schrittweite in kg je Equipment; Beinübungen × LEGS_STEP_MULTIPLIER. */
export function progressionsSchrittKg(equipment: Equipment[], muscleGroups: MuscleGroup[]): number {
  const basis = Math.max(0, ...equipment.map((e) => CFG.WEIGHT_STEP_KG[e]));
  return muscleGroups.includes('legs') ? basis * CFG.LEGS_STEP_MULTIPLIER : basis;
}

export interface SatzVorgabe {
  weightKg: number;
  repsPlanned: number;
  rirPlanned: number;
}

export interface SatzIst {
  weightKg: number;
  repsActual: number;
  rirActual: number;
}

export type SatzAktion = 'erhoehen' | 'senken' | 'halten';

export interface SatzEmpfehlung extends SatzVorgabe {
  deltaKg: number;
  aktion: SatzAktion;
  /** true, wenn rirActual > ungenauAb (Spec: RIR > 5 = grobe Schätzung). */
  zuUngenau: boolean;
  note: string;
}

/**
 * T3–T5: Sofortige Satz-Reaktion (Live) — gilt für den NÄCHSTEN Satz sofort:
 * - rirActual < rirPlanned (anstrengender als gedacht) ODER repsActual < repsPlanned
 *   -> Gewicht SENKEN, um die Ziel-RIR zu halten.
 * - rirActual > rirPlanned UND repsActual >= repsPlanned
 *   -> Gewicht ERHÖHEN.
 * - sonst -> halten. Bei Körpergewichtsübungen (Schritt 0) werden stattdessen
 *   die Wdh um repsStepBodyweight angepasst.
 */
export function naechsterSatz(geplant: SatzVorgabe, ist: SatzIst, stepKg: number): SatzEmpfehlung {
  const zuUngenau = ist.rirActual > CFG.RIR.ungenauAb && ist.rirActual <= CFG.RIR.maxInput;
  let deltaKg = 0;
  let deltaReps = 0;
  let aktion: SatzAktion = 'halten';
  if (ist.rirActual < geplant.rirPlanned || ist.repsActual < geplant.repsPlanned) {
    aktion = 'senken';
    if (stepKg > 0) deltaKg = -stepKg;
    else deltaReps = -CFG.RIR.repsStepBodyweight;
  } else if (ist.rirActual > geplant.rirPlanned && ist.repsActual >= geplant.repsPlanned) {
    aktion = 'erhoehen';
    if (stepKg > 0) deltaKg = stepKg;
    else deltaReps = CFG.RIR.repsStepBodyweight;
  }
  const note =
    aktion === 'erhoehen'
      ? 'Leichter als geplant — Gewicht für den nächsten Satz erhöht.'
      : aktion === 'senken'
        ? 'Härter als geplant — Gewicht für den nächsten Satz gesenkt.'
        : 'Ziel-RIR getroffen — Pensum halten.';
  return {
    weightKg: Math.max(CFG.MIN_WEIGHT_KG, geplant.weightKg + deltaKg),
    repsPlanned: Math.max(1, geplant.repsPlanned + deltaReps),
    rirPlanned: geplant.rirPlanned,
    deltaKg,
    aktion,
    zuUngenau,
    note: zuUngenau ? `${note} (RIR > ${CFG.RIR.ungenauAb} = grobe Schätzung)` : note,
  };
}

export interface SatzLog {
  reps: number;
  rir?: number;
}

export interface Progression {
  weightKg: number;
  deltaKg: number;
  aktion: SatzAktion;
  note: string;
}

/**
 * T6: Automatische Gewichtsanpassung fürs NÄCHSTE Training derselben Übung:
 * - ALLE Sätze mit repsActual > repsPlanned bei gleicher RIR -> Gewicht ANHEBEN.
 * - Wdh deutlich unter Ziel -> Gewicht SENKEN, sonst halten.
 */
export function naechstesTraining(geplant: SatzVorgabe, saetze: SatzLog[], stepKg: number): Progression {
  if (saetze.length === 0 || stepKg <= 0) {
    return { weightKg: geplant.weightKg, deltaKg: 0, aktion: 'halten', note: 'Keine Sätze geloggt — Gewicht bleibt.' };
  }
  const alleUeberZielGleicheRir = saetze.every(
    (s) => s.reps > geplant.repsPlanned && (s.rir ?? geplant.rirPlanned) === geplant.rirPlanned,
  );
  const deutlichDrunter = saetze.some((s) => s.reps <= geplant.repsPlanned - CFG.PROGRESSION.decreaseIfRepsBelow);
  let deltaKg = 0;
  let aktion: SatzAktion = 'halten';
  if (alleUeberZielGleicheRir) {
    deltaKg = stepKg;
    aktion = 'erhoehen';
  } else if (deutlichDrunter) {
    deltaKg = -stepKg;
    aktion = 'senken';
  }
  const note =
    aktion === 'erhoehen'
      ? `Alle Sätze über Ziel-Wdh bei RIR ${geplant.rirPlanned} — nächstes Training +${stepKg} kg.`
      : aktion === 'senken'
        ? 'Ziel-Wdh deutlich verfehlt — nächstes Training Gewicht senken.'
        : 'Pensum solide — Gewicht fürs nächste Training bleibt.';
  return { weightKg: Math.max(CFG.MIN_WEIGHT_KG, geplant.weightKg + deltaKg), deltaKg, aktion, note };
}

/** Epley-Formel: geschätztes 1RM aus einem Satz (valide bis epleyMaxReps Wdh). */
export function epley1RM(weightKg: number, reps: number): number {
  if (reps <= 0 || reps > CFG.STRENGTH_TEST.epleyMaxReps) return weightKg;
  return weightKg * (1 + reps / 30);
}

export interface KrafttestSatz {
  weightKg: number;
  reps: number;
}

export interface KrafttestErgebnis {
  e1rmKg: number;
  /** Jede Wdh über der Zielzahl im AMRAP-Test zählt als 1 RIR (14 statt 10 -> RIR 4). */
  rirGeschaetzt: number;
  trainingsgewichtKg: number;
  note: string;
}

/**
 * T7: Krafttest-Auswertung (max. 3 Testsätze nach dem Aufwärmen, 2 min Pause,
 * steigendes Gewicht). Aus dem besten Satz werden e1RM (Epley) und das
 * abgeleitete Trainingsgewicht (trainWeightPctOf1RM, gerundet auf die
 * Gewichtsstufe) bestimmt.
 */
export function krafttestAuswertung(testSaetze: KrafttestSatz[], zielReps: number, stepKg: number): KrafttestErgebnis | null {
  if (testSaetze.length === 0) return null;
  let best = testSaetze[0]!;
  for (const s of testSaetze) {
    if (epley1RM(s.weightKg, s.reps) > epley1RM(best.weightKg, best.reps)) best = s;
  }
  const e1rm = epley1RM(best.weightKg, best.reps);
  const rir = Math.max(0, best.reps - zielReps);
  const step = stepKg > 0 ? stepKg : 0.5;
  const trainingsgewichtKg = Math.max(CFG.MIN_WEIGHT_KG, Math.round((e1rm * CFG.STRENGTH_TEST.trainWeightPctOf1RM) / step) * step);
  return {
    e1rmKg: Math.round(e1rm * 10) / 10,
    rirGeschaetzt: rir,
    trainingsgewichtKg,
    note: `Bestersatz ${best.weightKg} kg × ${best.reps} Wdh -> e1RM ca. ${Math.round(e1rm * 10) / 10} kg, Trainingsgewicht ${trainingsgewichtKg} kg.`,
  };
}

// ============================================================================
// 3. PERIODISIERUNG — Mesozyklus & Deload (Spec T9)
// ============================================================================

export interface MesoStatus {
  /** 0-basierter Index des Mesozyklus (0 = erster Zyklus). */
  zyklusIndex: number;
  /** Woche innerhalb des Zyklus, 1–6. */
  wocheInZyklus: number;
  istDeload: boolean;
}

/** T9: 6-Wochen-Mesozyklus — Wochen 1–5 steigende Intensität/Volumen, Woche 6 Deload. */
export function mesoStatus(planErstelltAm: string, datum: string): MesoStatus {
  const start = new Date(planErstelltAm).getTime();
  const now = new Date(datum).getTime();
  const tage = Math.max(0, Math.floor((now - start) / 86_400_000));
  const woche = Math.floor(tage / 7) + 1;
  const wocheInZyklus = ((woche - 1) % CFG.MESO.weeks) + 1;
  return {
    zyklusIndex: Math.floor((woche - 1) / CFG.MESO.weeks),
    wocheInZyklus,
    istDeload: wocheInZyklus === CFG.MESO.deloadWeek,
  };
}

/** T9: Deload-Vorgabe — Sätze × deloadSetFactor (mind. 1), RIR + deloadRirBonus. */
export function deloadVorgabe(saetze: number, rir: number): { sets: number; rir: number } {
  return {
    sets: Math.max(1, Math.round(saetze * CFG.MESO.deloadSetFactor)),
    rir: rir + CFG.MESO.deloadRirBonus,
  };
}

// ============================================================================
// 4. TAGESFORM & LIVE-FILTER (Spec T10, T13–T18)
// ============================================================================

export interface TagesCheckIn {
  /** Wellbeing-Slider 0–100 (Spec: default 100). */
  wellbeing: number;
  /** Schlafqualität 1–5. */
  schlaf: number;
  /** Energie 1–5. */
  energie: number;
  /** Stimmung/Motivation 1–5. */
  stimmung: number;
  muskelkater: boolean;
  /** Krank-Modus (Button über dem Kalender) -> Training pausieren (T15). */
  krank: boolean;
  /** Verfügbare Zeit heute in Minuten (T18). */
  zeitMin: number;
}

/** T13: Wellness-Score 0–100 aus Wellbeing-Slider + Fragen; Muskelkater zieht Punkte ab. */
export function tagesformScore(c: Pick<TagesCheckIn, 'wellbeing' | 'schlaf' | 'energie' | 'stimmung' | 'muskelkater'>): number {
  const fragenMittel = (clamp(c.schlaf, 1, 5) + clamp(c.energie, 1, 5) + clamp(c.stimmung, 1, 5)) / 3;
  const fragenPct = (fragenMittel / 5) * 100;
  const score = 0.5 * clamp(c.wellbeing, 0, 100) + 0.5 * fragenPct - (c.muskelkater ? CFG.DAY_FORM.muskelkaterPenalty : 0);
  return Math.round(clamp(score, 0, 100));
}

/** T14: Intensitätsfaktor des Tages — gute Tage dürfen pushen, schlechte werden gedrosselt. */
export function tagesformFaktor(score: number): number {
  if (score >= 90) return 1.05;
  if (score >= 70) return 1.0;
  if (score >= 50) return 0.9;
  if (score >= 30) return 0.8;
  return 0.7;
}

export interface LivePlanUebung {
  pe: PlanExercise;
  sets: number;
  targetReps: [number, number];
  rir: number;
  /** true = vorenthalten (Schmerz-Zone T10 oder krank T15). */
  gestrichen: boolean;
  note: string;
}

export interface LiveTagOptionen {
  painZones?: MuscleGroup[];
  experience?: Experience;
  planErstelltAm?: string;
  datum?: string;
}

/** T18: Geschätzte Dauer einer Übung in Minuten (für den Zeitfilter). */
export function geschaetzteMinuten(pe: PlanExercise, sets: number): number {
  const mittereWdh = (pe.targetReps[0] + pe.targetReps[1]) / 2;
  const arbeit = sets * mittereWdh * CFG.DAY_FORM.secPerRep;
  const pausen = Math.max(0, sets - 1) * CFG.DAY_FORM.defaultRestS;
  return (arbeit + pausen) / 60;
}

/**
 * T10 + T13–T15 + T18: Live-Anpassung des gesamten Plan-Tags an den Check-in.
 * Reine Funktion — jede Eingabe (Slider, Häkchen, Zeit) rechnet sofort neu:
 * - krank (T15)            -> alle Übungen pausiert/grau
 * - Schmerz-Zonen (T10)    -> betroffene Übungen vorenthalten (gestrichen)
 * - Zeitmangel (T18)       -> nur Grundübungen (compound zuerst), passend zu zeitMin
 * - Wellbeing < 100 / Muskelkater (T14) -> Sätze skalieren bzw. reduzieren
 * - niedrige Energie      -> zusätzlich 1 Satz weniger pro Übung
 * - Deload-Woche (T9)      -> reduziertes Volumen, +1 RIR
 */
export function tagLiveAnpassen(day: PlanDay, checkin: TagesCheckIn, opts: LiveTagOptionen = {}): LivePlanUebung[] {
  const pain = opts.painZones ?? [];
  const experience = opts.experience ?? 'intermediate';
  const score = tagesformScore(checkin);
  const faktor = tagesformFaktor(score);
  const meso = opts.planErstelltAm != null && opts.datum != null ? mesoStatus(opts.planErstelltAm, opts.datum) : null;

  const eintraege = day.exercises.map((pe) => {
    const ex = EXERCISES.find((e) => e.id === pe.exerciseId);
    const schmerzZone = ex != null && ex.muscleGroups.some((m) => pain.includes(m));
    return { pe, ex, schmerzZone };
  });

  if (checkin.krank) {
    // T15: Krank-Modus -> Training pausieren
    return eintraege.map(({ pe }) => ({
      pe,
      sets: 0,
      targetReps: pe.targetReps,
      rir: 0,
      gestrichen: true,
      note: 'Krank-Modus — Training pausiert.',
    }));
  }

  // T10: Schmerz-Zonen -> Übungen vorenthalten
  const aktive = eintraege.filter((u) => !u.schmerzZone);

  // T18: Zeitfilter — große Grundübungen zuerst, passend zu zeitMin
  let liste = aktive;
  const gesamtMin = (): number => liste.reduce((sum, u) => sum + geschaetzteMinuten(u.pe, u.pe.sets), 0);
  if (checkin.zeitMin < CFG.DAY_FORM.shortSessionBelowMin || gesamtMin() > checkin.zeitMin) {
    const compound = liste.filter((u) => u.ex?.compound === true);
    liste = (compound.length > 0 ? compound : liste).slice(0, CFG.DAY_FORM.maxExercisesShortSession);
    while (liste.length > 1 && gesamtMin() > checkin.zeitMin) {
      liste = liste.slice(0, liste.length - 1);
    }
  }

  const aktivIds = new Set(liste.map((u) => u.pe.exerciseId));

  return eintraege.map(({ pe, schmerzZone }) => {
    if (schmerzZone) {
      return { pe, sets: 0, targetReps: pe.targetReps, rir: 0, gestrichen: true, note: 'Schmerz-/Problemzone — Übung vorenthalten.' };
    }
    if (!aktivIds.has(pe.exerciseId)) {
      return { pe, sets: 0, targetReps: pe.targetReps, rir: 0, gestrichen: true, note: 'Zeitmangel — heute gestrichen (Grundübungen zuerst).' };
    }
    let sets = pe.sets;
    let rir = rirZielProSatz(experience, 0, sets);
    const notes: string[] = [];
    // T14: Wellbeing < 100 oder Muskelkater -> Volumen reduzieren
    if (checkin.wellbeing < CFG.DAY_FORM.reduceBelow || checkin.muskelkater) {
      sets = Math.max(1, Math.round(sets * faktor));
      if (checkin.muskelkater) {
        sets = Math.max(1, sets - 1);
        notes.push('Muskelkater — ein Satz weniger.');
      }
    }
    if (checkin.wellbeing < CFG.DAY_FORM.dropSetBelow) {
      sets = Math.max(1, sets - 1);
      notes.push('Wellbeing niedrig — ein Satz weniger.');
    }
    if (checkin.energie < CFG.DAY_FORM.energieDropBelow) {
      sets = Math.max(1, sets - 1);
      notes.push('Niedrige Energie — ein Satz weniger.');
    }
    // T9: Deload-Woche -> reduziertes Volumen, +1 RIR
    if (meso?.istDeload === true) {
      const d = deloadVorgabe(sets, rir);
      sets = d.sets;
      rir = d.rir;
      notes.push('Deload-Woche — reduziertes Volumen.');
    }
    return { pe, sets, targetReps: pe.targetReps, rir, gestrichen: false, note: notes.join(' ') };
  });
}

/**
 * T8: Volumen-Anpassung bei Stagnation — nach stagnationWeeks ohne Fortschritt
 * +extraSets Sätze/Woche, gedeckelt auf maxSetsPerMusclePerWeek.
 */
export function volumenBeiStagnation(wochenOhneFortschritt: number, saetzeProWoche: number): number {
  if (wochenOhneFortschritt < CFG.VOLUME.stagnationWeeks) return saetzeProWoche;
  return Math.min(CFG.VOLUME.maxSetsPerMusclePerWeek, saetzeProWoche + CFG.VOLUME.extraSets);
}

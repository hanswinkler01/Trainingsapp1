import type { Equipment, Experience, Goal } from './types.ts';

/**
 * shared/config.ts — ZENTRALE KONFIGURATION der gesamten App.
 *
 * Alle Schwellenwerte und Formeln (Gewichts-Schritte, Kalorien-Anpassungen,
 * RIR-Grenzen, Mesozyklus, Tagesform, PAL, Makros ...) liegen hier an einem
 * Ort — Frontend (src/) und Server (server/) importieren beide diese Datei.
 * Zum Anpassen einer Regel genügt eine Änderung in diesem File.
 *
 * Spec-Referenzen beziehen sich auf den MCI-Re-Engineering-Brief (T1–T18, N1–N10).
 */

/** Ziele inkl. Spec-Erweiterung (MCI: MUSCLE_GAIN | FAT_LOSS | RECOMP | MAINTENANCE) + V2: Ausdauerziel. */
export type EngineGoal = Goal | 'recomp' | 'maintenance' | 'ausdauer';
export type Sex = 'm' | 'w';

// ============================================================================
// ALLE SCHWELLENWERTE & FORMELN (hier zentral anpassbar)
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
    sorenessHighAbove: 3, // Muskelkater (1–5) ab diesem Wert -> Satzzahl reduzieren
    muskelkaterPenalty: 10, // Abzug vom Tagesform-Score bei Muskelkater (Punkte)
    shortSessionBelowMin: 30, // Zeitfilter-Schwelle in Minuten
    maxExercisesShortSession: 3, // max. Übungen bei kurzer Session (nur Grundübungen)
    secPerRep: 3, // Sekunden pro Wiederholung (Zeitschätzung)
    // Satzpausen in Sekunden, differenziert nach Übungstyp (Evidenz siehe restInfoFor in
    // shared/algorithm.js: Grgic 2018 Sports Med DOI 10.1007/s40279-017-0788-x — >2 min für
    // max. Kraftzuwachs bei Trainierten; Schoenfeld 2016 JSCR DOI 10.1519/JSC.0000000000001272 —
    // 3 min > 1 min für Kraft + Hypertrophie; NSCA/ACSM: Kraft/Power 2–5 min, Hypertrophie
    // Mehrgelenker 1,5–3 min, Einzelgelenker 30–90 s, Ausdauer 30–60 s)
    heavyRepsMax: 6, // Wdh-Obergrenze, ab der eine Grundübung als „schwer“ (Kraftbereich) gilt
    restS: {
      compound: 180, // Grundübung im Hypertrophie-Bereich: 3 min (Schoenfeld 2016: 3 min > 1 min)
      isolation: 90, // Einzelgelenk-/Isolationsübung: 90 s (NSCA 30–90 s)
      timed: 60, // Zeit-Übung (target_reps '30-60s', z. B. Plank): 60 s (Ausdauer 30–60 s)
      cardio: 60, // nach Cardio-/Mobility-Session
      // Grundübung ≤6 Wdh: adaptiv nach RIR des geloggten Satzes (Evidenz: 3 min = 5 min
      // leistungsgleich bei 5×5, IJSPP 2019 DOI 10.1123/ijspp.2018-0480; PRS-geregelte Pausen
      // gleichwertig, JSCR 2024 DOI 10.1519/JSC.0000000000004649) — 5 min nur, wenn der Satz
      // wirklich am Limit war (RIR ≤ hardRirMax), sonst kürzer
      heavyByRir: { hard: 300, mid: 240, easy: 180 }, // 5 / 4 / 3 min
      heavyFallback: 240, // 4 min, wenn kein RIR geloggt (z. B. Zeitschätzung)
      hardRirMax: 1, // RIR ≤ 1 -> Satz am Limit -> 5 min
      easyRirMin: 3, // RIR ≥ 3 -> Satz locker -> 3 min
    },
  },
  // --- Ernährung & Kalorien (Spec N1–N8) ---
  NUTRITION: {
    PAL_LEVELS: [1.2, 1.375, 1.55, 1.725, 1.9], // PAL-Stufen nach DGE
    KCAL_PER_KG: 7700, // Energiegehalt von 1 kg Körperfett
    /** Protein-Ziel in g/kg Körpergewicht, je nach Trainingsziel (Spec N8). */
    PROTEIN_G_PER_KG: { muscle: 2.15, fat_loss: 1.9, recomp: 1.8, general: 1.6, maintenance: 1.4, ausdauer: 1.7 } as Record<EngineGoal, number>,
    FAT_MIN_PCT: 0.2, // Fett mindestens 20 % der Zielkalorien (Spec N8)
    KCAL_PRO_G: { protein: 4, carbs: 4, fat: 9 }, // Atwater-Faktoren
    /** Zieltempo in % Körpergewicht pro Woche (Spec N6: 0,25–0,5 %). Negativ = Abnahme. */
    TARGET_TEMPO_PCT: { fat_loss: -0.005, muscle: 0.0025, recomp: 0.001, general: 0.002, maintenance: 0, ausdauer: 0 } as Record<EngineGoal, number>,
    TEMPO_TOLERANCE_PCT: 0.0025, // Toleranzband um das Zieltempo (± % Körpergewicht/Woche)
    ADJUST_STEP_KCAL: 150, // Anpassungsschritt bei Kursabweichung (Spec N6: 100–200 kcal)
    DEFICIT_PCT_AFTER_MESO1: 0.15, // sanftes Defizit erst nach dem 1. Mesozyklus (Spec N2)
    DEFICIT_MAX_KCAL: 500, // Defizit-Deckel
    SURPLUS_KCAL: { muscle: 300, general: 150, fat_loss: 0, recomp: 0, maintenance: 0, ausdauer: 100 } as Record<EngineGoal, number>, // Überschuss je Ziel
    MIN_KCAL: 1200, // absolutes Kalorien-Floor
    SPORT: {
      cardioAnrechnung: 1.0, // Cardio-Einheiten werden voll angerechnet (Spec N7, z. B. 277 kcal)
      kcalProSchritt: 0.04, // ca. 0,04 kcal pro Schritt
      schritteAnrechnung: 0.6, // Schritte werden zu 60 % angerechnet (Spec N7)
    },
  },
  // --- Adaptation / Wochen-Update (Spec §4–5: ACWR, Deload, Double Progression, Guardrails) ---
  ADAPTATION: {
    acuteDays: 7, // Acute = Summe Belastung letzte 7 Tage
    chronicDays: 28, // Chronic = Ø letzte 28 Tage (erste 4 Wochen: Ø bisheriger Tage)
    sweetSpot: [0.8, 1.3] as [number, number], // ACWR Sweet Spot; > 1,3 = Überlastung
    deloadVolumeFactor: 0.8, // Deload: Volumen × 0,8
    deloadEveryNWeeks: 4, // 3+1-Periodisierung: jede 4. Woche Deload, immer
    schlafMinH: 6, // Deload, wenn Schlaf-Ø < 6 h
    katerMaxAvg: 2, // Deload, wenn Muskelkater-Ø > 2
    brzyckiMaxReps: 10, // Brzycki-e1RM gültig bis ca. 10 Wdh
    mobilityLoadPerMin: 2, // Mobility: dauer_min × 2 (eigener Topf, niedrige Intensität)
    hfRestDefault: 60, // Ruhe-HF (Fallback, wenn Alter unbekannt)
    hfMaxFromAge: (age: number) => 220 - age, // maximale HF
    progressionsrate: {
      default: 0.025, // user_params-Default (Spec §3)
      newUser: 0.015, // Neueinsteiger/Wiedereinsteiger starten hier (Spec §5.4)
      min: 0.01,
      max: 0.05,
      learnFactor: 1.1, // × 1,1 bei 2 Wochen in Folge Ziele erreicht + ACWR im Sweet Spot
      deloadFactor: 0.9, // sinkt bei Deload-Auslösung (Spec §5.3)
      learnSuccessFactor: 1.05, // §5.3: steigt bei 2+ erfolgreichen Wochen (4–8-Wochen-Fenster)
    },
    newUserWeeks: 2, // erste 2 Wochen: keine Steigerung bei Muskelkater > 1
    newUserKaterMax: 1,
    learnWeeks: [4, 8] as [number, number], // 5.3: user_params aus den letzten 4–8 Wochen
    painVolumeFactor: 0.5, // Guardrail Schmerzen: Volumen halbieren
    // --- V2: Cardio + Mobility (Plan-Generator, Tages-Load, Wochen-Update) ---
    cardioSessionsPerWeek: 2, // V2: Cardio 2x/Woche …
    cardioSessionsPerWeekAusdauer: 3, // … 3x bei Ausdauerziel (goal 'ausdauer')
    mobilitySessionsPerWeek: 3, // V2: Mobility 3x/Woche
    cardioDauerRange: [20, 45] as [number, number], // geplante Cardio-Dauer in min (Rotation innerhalb des Bereichs)
    mobilityDauerRange: [10, 15] as [number, number], // geplante Mobility-Dauer in min
    cardioDauerMax: 90, // Obergrenze nach Dauer-Progression
    mobilityDauerMax: 30, // Obergrenze nach Dauer-Progression
    hfZone2Pct: [0.6, 0.7] as [number, number], // HF-Zone 2 als Anteil der HFmax (60–70 %)
    hfZielPct: 0.65, // plan_items.hf_ziel = Mitte der Zone 2
    // V2 Wochen-Update: Deload skaliert Kraft × 0,8 UND Cardio-Dauer × 0,8; Mobility bleibt
    // konstant (außer Kater-Ø > katerMaxAvg -> mobilityDeloadMin)
    mobilityDeloadMin: 10, // Mobility-Dauer in der Deload-Woche bei Kater-Ø > 2
    // V2 Progression nur über Dauer: +dauerProgressionMin alle dauerProgressionEveryNWeeks
    // Wochen, wenn ACWR < dauerProgressionAcwrBelow (Kraft progressiert weiterhin über Gewicht)
    dauerProgressionMin: 5,
    dauerProgressionEveryNWeeks: 2,
    dauerProgressionAcwrBelow: 1.0,
    dauerBonusMax: 30, // Deckel für den akkumulierten Dauer-Bonus (min)
  },
};

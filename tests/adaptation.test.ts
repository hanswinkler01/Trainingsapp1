import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import {
  acwrFromDailyLoads,
  applyPainGuard,
  bodyAverages,
  brzycki1RM,
  dailyLoads,
  doubleProgression,
  effectiveDauerMin,
  ensureUserParams,
  gamificationStats,
  goalAttainment,
  hfZonesForUser,
  learnMuscleRates,
  learnUserParams,
  mergeWatchMetric,
  mobilityLoad,
  mondayOfISO,
  muscleGroupAttainment,
  pickCardioMobility,
  progressionGuards,
  rirToRpe,
  rpeAvgFromLogs,
  sessionLoad,
  setLoad,
  shiftDateISO,
  spreadIndices,
  trimpLoad,
  updateWeek,
  weekIndexOf,
} from '../shared/algorithm.js';
import { CFG } from '../shared/config.ts';

const A = CFG.ADAPTATION;
const PARAMS = { progressionsrate: 0.025, acwr_hoch: 1.3, rpe_limit: 8.5 };

// --- Spec §4: Kernformeln ---

describe('Kernformeln (Spec §4)', () => {
  it('RIR -> RPE: rpe = 10 - rir', () => {
    expect(rirToRpe(0)).toBe(10);
    expect(rirToRpe(2)).toBe(8);
    expect(rirToRpe(4)).toBe(6);
    expect(rirToRpe(null)).toBeNull();
  });

  it('Brzycki-e1RM: gewicht * 36 / (37 - wdh), nur bis 10 Wdh', () => {
    expect(brzycki1RM(100, 5)).toBeCloseTo(112.5);
    expect(brzycki1RM(60, 10)).toBeCloseTo(80); // 60*36/27 = 80
    expect(brzycki1RM(60, 11)).toBe(60); // > 10 Wdh -> nicht valide, Gewicht zurück
    expect(brzycki1RM(60, 0)).toBe(60);
  });

  it('Satzbelastung: satz_load = gewicht * wdh * rpe / 10', () => {
    expect(setLoad({ weight_kg: 100, reps: 5, rir: 2 })).toBeCloseTo(400); // rpe 8
    expect(setLoad({ weightKg: 100, reps: 5, rir: 0 })).toBeCloseTo(500); // rpe 10
    expect(setLoad({ weight_kg: 100, reps: 5, rir: null })).toBeCloseTo(500); // nicht erfasst -> RPE 10
  });

  it('Session-Belastung = Summe der satz_load', () => {
    const sets = [
      { weight_kg: 100, reps: 5, rir: 2 }, // 400
      { weight_kg: 100, reps: 5, rir: 1 }, // 450
    ];
    expect(sessionLoad(sets)).toBeCloseTo(850);
    expect(sessionLoad([])).toBe(0);
  });

  it('Cardio-TRIMP: dauer_min * (hf_avg - hf_ruhe) / (hf_max - hf_ruhe)', () => {
    expect(trimpLoad(30, 140, 60, 180)).toBeCloseTo(20); // 30 * 80 / 120
    expect(trimpLoad(30, 140, 180, 60)).toBe(0); // Nenner <= 0
    expect(trimpLoad(30, null, 60, 180)).toBe(0);
  });

  it('Mobility: dauer_min * 2', () => {
    expect(mobilityLoad(20)).toBe(40);
    expect(mobilityLoad(0)).toBe(0);
  });
});

// --- Spec §4: ACWR ---

describe('ACWR (acute 7d-Summe / chronic 28d-Ø als Wochenlast)', () => {
  it('konstante Last -> ACWR 1,0', () => {
    const daily = Array(28).fill(100);
    const r = acwrFromDailyLoads(daily);
    expect(r.acute).toBe(700);
    expect(r.chronic).toBe(700);
    expect(r.acwr).toBeCloseTo(1.0);
  });

  it('erste 4 Wochen: Chronic = bisheriger Tages-Ø (× 7)', () => {
    const daily = Array(7).fill(100); // nur 7 Tage Historie
    const r = acwrFromDailyLoads(daily);
    expect(r.acute).toBe(700);
    expect(r.chronic).toBe(700); // Ø 100/Tag × 7
    expect(r.acwr).toBeCloseTo(1.0);
  });

  it('Anstieg in der letzten Woche -> ACWR > 1', () => {
    const daily = [...Array(21).fill(100), ...Array(7).fill(200)];
    const r = acwrFromDailyLoads(daily);
    expect(r.acute).toBe(1400);
    expect(r.chronic).toBeCloseTo(875); // (21*100 + 7*200)/28 * 7
    expect(r.acwr).toBeCloseTo(1.6);
  });

  it('keine Belastung -> acwr null; leere Historie -> null', () => {
    expect(acwrFromDailyLoads(Array(28).fill(0)).acwr).toBeNull();
    expect(acwrFromDailyLoads([]).acwr).toBeNull();
  });
});

// --- Spec §5.1: Double Progression + §5.4 Guardrails ---

describe('doubleProgression (Spec §5.1)', () => {
  const base = { sets: [{ reps: 10, rir: 2 }, { reps: 11, rir: 1 }], wdhMin: 8, wdhMax: 12, rirZiel: 2, gewicht: 100, progressionsrate: 0.025 };

  it('alle Sätze im Bereich + rir <= ziel -> Gewicht × (1 + rate), Wdh zurück auf wdh_min', () => {
    const r = doubleProgression({ ...base, guard: { allow: true } });
    expect(r.action).toBe('progress');
    expect(r.gewichtNeu).toBeCloseTo(102.5);
    expect(r.wdhNeu).toBe(8);
  });

  it('ein Satz außerhalb des Wdh-Bereichs -> halten', () => {
    const r = doubleProgression({ ...base, sets: [{ reps: 13, rir: 2 }, { reps: 10, rir: 2 }], guard: { allow: true } });
    expect(r.action).toBe('hold');
    expect(r.gewichtNeu).toBe(100);
  });

  it('rir > rirZiel -> halten (zu viel Reserve)', () => {
    const r = doubleProgression({ ...base, sets: [{ reps: 10, rir: 3 }], guard: { allow: true } });
    expect(r.action).toBe('hold');
  });

  it('rir null gilt als ok (z. B. Zeit-Übungen)', () => {
    const r = doubleProgression({ ...base, sets: [{ reps: 10, rir: null }], guard: { allow: true } });
    expect(r.action).toBe('progress');
  });

  it('Guardrail blockiert -> action blocked, Gewicht unverändert', () => {
    const r = doubleProgression({ ...base, guard: { allow: false, reasons: ['ACWR > 1,3'] } });
    expect(r.action).toBe('blocked');
    expect(r.gewichtNeu).toBe(100);
    expect(r.reasons).toContain('ACWR > 1,3');
  });
});

describe('progressionGuards (Spec §5.4)', () => {
  it('ACWR > acwr_hoch -> keine Steigerung', () => {
    const g = progressionGuards({ acwr: 1.4, params: PARAMS, wochenAlt: 10, katerAvg: 1 });
    expect(g.allow).toBe(false);
    expect(g.reasons.join(' ')).toMatch(/ACWR/);
  });

  it('Neueinsteiger (erste 2 Wochen) + Kater > 1 -> keine Steigerung', () => {
    const g = progressionGuards({ acwr: 1.0, params: PARAMS, wochenAlt: 1, katerAvg: 2 });
    expect(g.allow).toBe(false);
    expect(g.reasons.join(' ')).toMatch(/Neueinsteiger/);
  });

  it('Neueinsteiger mit Kater <= 1 -> erlaubt', () => {
    expect(progressionGuards({ acwr: 1.0, params: PARAMS, wochenAlt: 1, katerAvg: 1 }).allow).toBe(true);
  });

  it('2 Wochen in Folge gesteigert + ACWR > 1,3 -> blockiert', () => {
    const g = progressionGuards({ acwr: 1.35, params: PARAMS, wochenAlt: 10, katerAvg: 0, lastWeekProgressed: true });
    expect(g.allow).toBe(false);
    expect(g.reasons.join(' ')).toMatch(/zwei aufeinanderfolgende/);
  });

  it('Normalfall -> erlaubt', () => {
    expect(progressionGuards({ acwr: 1.0, params: PARAMS, wochenAlt: 10, katerAvg: 1 }).allow).toBe(true);
  });
});

describe('applyPainGuard (Spec §5.4: sperren + Volumen halbieren)', () => {
  const items = [
    { id: 'a', sets: 4 },
    { id: 'b', sets: 3 },
    { id: 'c', sets: 1 },
  ];

  it('gesperrte Übung raus, Volumen halbiert (min. 1 Satz)', () => {
    const r = applyPainGuard(items, ['b']);
    expect(r.items.map((i: { id: string }) => i.id)).toEqual(['a', 'c']);
    expect(r.volumeFactor).toBe(0.5);
    expect(r.items.find((i: { id: string }) => i.id === 'a')?.sets).toBe(2);
    expect(r.items.find((i: { id: string }) => i.id === 'c')?.sets).toBe(1); // nie unter 1
    expect(r.lockedIds).toEqual(['b']);
  });

  it('keine Sperre -> Volumen unverändert', () => {
    const r = applyPainGuard(items, []);
    expect(r.volumeFactor).toBe(1);
    expect(r.items).toHaveLength(3);
    expect(r.items.find((i: { id: string }) => i.id === 'a')?.sets).toBe(4);
  });
});

// --- Spec §5.2: Wochen-Update ---

function weekInput(over: Partial<Parameters<typeof updateWeek>[0]> = {}) {
  return {
    woche: 1,
    dailyLoads: Array(28).fill(100),
    rpeAvg: 7,
    schlafAvg: 7.5,
    katerAvg: 1,
    zieleZweiWochenErreicht: false,
    lastWeekProgressed: false,
    params: PARAMS,
    wochenAlt: 10,
    ...over,
  };
}

describe('updateWeek (Spec §5.2)', () => {
  it('ruhige Woche -> aufbau, Volumen × 1, keine Gründe', () => {
    const r = updateWeek(weekInput());
    expect(r.phase).toBe('aufbau');
    expect(r.volumeFactor).toBe(1);
    expect(r.reasons).toEqual([]);
    expect(r.acwr).toBeCloseTo(1.0);
  });

  it('ACWR > acwr_hoch -> Deload × 0,8', () => {
    const r = updateWeek(weekInput({ dailyLoads: [...Array(21).fill(100), ...Array(7).fill(200)] })); // ACWR 1,6
    expect(r.phase).toBe('deload');
    expect(r.volumeFactor).toBe(A.deloadVolumeFactor);
    expect(r.reasons.join(' ')).toMatch(/ACWR 1\.60 > 1\.3/);
  });

  it('RPE-Ø > rpe_limit -> Deload', () => {
    const r = updateWeek(weekInput({ rpeAvg: 9 }));
    expect(r.phase).toBe('deload');
    expect(r.reasons.join(' ')).toMatch(/RPE/);
  });

  it('Schlaf-Ø < 6 h -> Deload', () => {
    expect(updateWeek(weekInput({ schlafAvg: 5.5 })).phase).toBe('deload');
  });

  it('Muskelkater-Ø > 2 -> Deload', () => {
    expect(updateWeek(weekInput({ katerAvg: 2.5 })).phase).toBe('deload');
  });

  it('jede 4. Woche Deload (3+1), auch bei guten Werten', () => {
    const r = updateWeek(weekInput({ woche: 4 }));
    expect(r.phase).toBe('deload');
    expect(r.reasons.join(' ')).toMatch(/3\+1/);
  });

  it('2 Wochen Ziele erreicht + ACWR im Sweet Spot -> progressionsrate × 1,1', () => {
    const r = updateWeek(weekInput({ zieleZweiWochenErreicht: true }));
    expect(r.progressed).toBe(true);
    expect(r.paramsNeu.progressionsrate).toBeCloseTo(0.025 * 1.1);
  });

  it('progressionsrate wird auf 0,05 gedeckelt', () => {
    const r = updateWeek(weekInput({ zieleZweiWochenErreicht: true, params: { ...PARAMS, progressionsrate: 0.049 } }));
    expect(r.paramsNeu.progressionsrate).toBe(0.05);
  });

  it('ohne 2 erfolgreiche Wochen -> rate unverändert', () => {
    const r = updateWeek(weekInput({ zieleZweiWochenErreicht: false }));
    expect(r.progressed).toBe(false);
    expect(r.paramsNeu.progressionsrate).toBe(0.025);
  });

  it('Deload senkt die progressionsrate (× 0,9, Spec §5.3)', () => {
    const r = updateWeek(weekInput({ schlafAvg: 5 }));
    expect(r.paramsNeu.progressionsrate).toBeCloseTo(0.025 * 0.9);
  });

  it('Neueinsteiger: progressionsrate startet bei 0,015', () => {
    const r = updateWeek(weekInput({ wochenAlt: 1, zieleZweiWochenErreicht: true }));
    expect(r.paramsNeu.progressionsrate).toBe(A.progressionsrate.newUser);
  });

  it('nie steigern bei ACWR > 1,3 (Guardrail greift vor Mitlernen)', () => {
    const r = updateWeek(
      weekInput({ dailyLoads: [...Array(21).fill(100), ...Array(7).fill(200)], zieleZweiWochenErreicht: true }),
    );
    expect(r.phase).toBe('deload'); // ACWR 1,6 loest Deload aus
    expect(r.progressed).toBe(false);
  });
});

// --- V2: Wochen-Update mit typ-getrennten Faktoren (Cardio/Mobility) ---

describe('updateWeek V2: Deload skaliert Kraft + Cardio-Dauer, Mobility konstant', () => {
  it('Deload (ACWR > 1,3) + Kater ≤ 2: kraftFactor = cardioDauerFactor = 0,8, mobilityDauerMin = null', () => {
    const r = updateWeek(weekInput({ dailyLoads: [...Array(21).fill(100), ...Array(7).fill(200)], katerAvg: 1 })); // ACWR 1,6
    expect(r.phase).toBe('deload');
    expect(r.kraftFactor).toBe(0.8);
    expect(r.cardioDauerFactor).toBe(0.8);
    expect(r.mobilityDauerMin).toBeNull(); // Mobility bleibt konstant
    expect(r.dauerProgressionMin).toBe(0); // keine Dauer-Progression im Deload
  });

  it('Deload mit Kater-Ø > 2: mobilityDauerMin = 10', () => {
    const r = updateWeek(weekInput({ katerAvg: 2.5 }));
    expect(r.phase).toBe('deload');
    expect(r.mobilityDauerMin).toBe(CFG.ADAPTATION.mobilityDeloadMin);
    expect(r.kraftFactor).toBe(0.8);
    expect(r.cardioDauerFactor).toBe(0.8);
  });

  it('Aufbau: alle Faktoren 1, mobilityDauerMin null', () => {
    const r = updateWeek(weekInput());
    expect(r.phase).toBe('aufbau');
    expect(r.kraftFactor).toBe(1);
    expect(r.cardioDauerFactor).toBe(1);
    expect(r.mobilityDauerMin).toBeNull();
  });

  it('Dauer-Progression: +5 min in jeder 2. Woche bei ACWR < 1,0 (nur Aufbau)', () => {
    // ACWR < 1: letzte Woche leichter als der 28d-Schnitt
    const light = [...Array(21).fill(100), ...Array(7).fill(50)]; // acute 350, chronic 612,5 -> ACWR ~0,57
    const w2 = updateWeek(weekInput({ woche: 2, dailyLoads: light }));
    expect(w2.phase).toBe('aufbau');
    expect(w2.dauerProgressionMin).toBe(5);
    expect(w2.reasons.join(' ')).toMatch(/Dauer-Progression/);
    const w3 = updateWeek(weekInput({ woche: 3, dailyLoads: light }));
    expect(w3.dauerProgressionMin).toBe(0); // nur jede 2. Woche
    const w4 = updateWeek(weekInput({ woche: 4, dailyLoads: light }));
    expect(w4.phase).toBe('deload'); // 3+1: Woche 4 immer Deload
    expect(w4.dauerProgressionMin).toBe(0);
  });

  it('keine Dauer-Progression bei ACWR >= 1,0', () => {
    const r = updateWeek(weekInput({ woche: 2 })); // konstanter Load -> ACWR 1,0
    expect(r.dauerProgressionMin).toBe(0);
  });
});

// --- V2: gemischte Logs (Kraft + Cardio + Mobility) im Tages-Load und Wochen-Update ---

describe('V2: dailyLoads mit gemischten Logs (Kraft + Cardio-TRIMP + Mobility)', () => {
  it('Kraft-Satzload + TRIMP + Mobility-Load addieren sich pro Tag', () => {
    const db = memDb();
    db.prepare('INSERT INTO workout_logs (user_id, date, exercise_id, set_index, weight_kg, reps, rir) VALUES (1, ?, ?, 1, 100, 5, 2)').run(
      '2026-12-10',
      'ex1',
    ); // 400
    db.prepare("INSERT INTO cardio_logs (user_id, date, dauer_min, hf_avg, quelle) VALUES (1, '2026-12-10', 30, 140, 'app')").run(); // TRIMP 20
    db.prepare("INSERT INTO mobility_logs (user_id, date, exercise_id, dauer_min, kater) VALUES (1, '2026-12-10', 'plank', 15, 1)").run(); // 30
    const loads = dailyLoads(db, 1, 3, '2026-12-11', { rest: 60, max: 180 });
    expect(loads).toEqual([0, 450, 0]); // 400 + 20 + 30
    db.close();
  });

  it('updateWeek über gemischten Tages-Load: ACWR enthält Cardio + Mobility, Deload skaliert Cardio', () => {
    const db = memDb();
    // 28 Tage: 21 ältere Tage à 450 (Kraft 400 + TRIMP 20 + Mobility 30), letzte 7 Tage à 400 (nur Kraft)
    const insW = db.prepare('INSERT INTO workout_logs (user_id, date, exercise_id, set_index, weight_kg, reps, rir) VALUES (1, ?, ?, 1, 100, 5, 2)');
    const insC = db.prepare("INSERT INTO cardio_logs (user_id, date, dauer_min, hf_avg, quelle) VALUES (1, ?, 30, 140, 'app')");
    const insM = db.prepare("INSERT INTO mobility_logs (user_id, date, exercise_id, dauer_min, kater) VALUES (1, ?, 'plank', 15, 1)");
    for (let i = 27; i >= 0; i--) {
      const d = shiftDateISO('2026-12-11', -i);
      insW.run(d, 'ex1');
      if (i >= 7) {
        insC.run(d); // ältere 21 Tage zusätzlich Cardio
        insM.run(d); // und Mobility
      }
    }
    const loads = dailyLoads(db, 1, 28, '2026-12-11', { rest: 60, max: 180 });
    expect(loads[loads.length - 1]).toBe(400); // heute nur Kraft
    expect(loads[0]).toBe(450); // ältester Tag inkl. TRIMP + Mobility
    const r = updateWeek(weekInput({ woche: 2, dailyLoads: loads, katerAvg: 1 }));
    // acute = 7 × 400 = 2800; chronic = (21×450 + 7×400)/28 × 7 = 3062,5 -> ACWR ~0,91 (< 1,0)
    expect(r.acwr).toBeLessThan(1.0);
    expect(r.phase).toBe('aufbau');
    expect(r.dauerProgressionMin).toBe(5); // Woche 2 + ACWR < 1,0 -> +5 min
    // Deload-Szenario: letzte Woche 3x so belastend -> ACWR > 1,3
    const heavy = [...loads.slice(0, 21), ...loads.slice(21).map((l) => l * 3)];
    const r2 = updateWeek(weekInput({ woche: 3, dailyLoads: heavy, katerAvg: 1 }));
    expect(r2.acwr).toBeGreaterThan(1.3);
    expect(r2.phase).toBe('deload');
    expect(r2.cardioDauerFactor).toBe(0.8);
    expect(r2.kraftFactor).toBe(0.8);
    expect(r2.mobilityDauerMin).toBeNull(); // Kater ≤ 2 -> Mobility konstant
    db.close();
  });
});

// --- Spec §5.3: user_params-Lernen ---

describe('learnUserParams (Spec §5.3, Fenster 4–8 Wochen)', () => {
  it('leere Historie -> Params unverändert', () => {
    expect(learnUserParams([], PARAMS)).toEqual(PARAMS);
  });

  it('2+ erfolgreiche Wochen -> rate steigt (× 1,05)', () => {
    const hist = [
      { zieleErreicht: true, acwr: 1.0, rpeAvg: 7, deload: false },
      { zieleErreicht: true, acwr: 1.1, rpeAvg: 7.2, deload: false },
      { zieleErreicht: false, acwr: 1.2, rpeAvg: 8, deload: false },
    ];
    const r = learnUserParams(hist, PARAMS);
    expect(r.progressionsrate).toBeCloseTo(0.025 * 1.05);
  });

  it('Deload in der Historie -> rate sinkt (× 0,9)', () => {
    const hist = [{ zieleErreicht: false, acwr: 1.5, rpeAvg: 8.8, deload: true }];
    const r = learnUserParams(hist, PARAMS);
    expect(r.progressionsrate).toBeCloseTo(0.025 * 0.9);
    // gleitendes Mittel der Abbiege-ACWR -> persönliches acwr_hoch
    expect(r.acwr_hoch).toBeCloseTo(1.5);
    expect(r.rpe_limit).toBeCloseTo(8.8);
  });

  it('Schwellen bleiben Default, wenn nie abgebogen', () => {
    const hist = [{ zieleErreicht: true, acwr: 1.0, rpeAvg: 7, deload: false }];
    const r = learnUserParams(hist, PARAMS);
    expect(r.acwr_hoch).toBe(1.3);
    expect(r.rpe_limit).toBe(8.5);
  });

  it('nur die letzten 8 Wochen zählen', () => {
    const hist = Array.from({ length: 10 }, (_: unknown, i: number) => ({
      zieleErreicht: i >= 2, // die beiden ältesten (i=0,1) sind draußen -> 8 Erfolge im Fenster
      acwr: 1.0,
      rpeAvg: 7,
      deload: i === 0, // älteste Woche deload -> außerhalb des 8er-Fensters
    }));
    const r = learnUserParams(hist, { ...PARAMS, progressionsrate: 0.05 });
    expect(r.progressionsrate).toBe(0.05); // × 1,05 -> gedeckelt, kein Deload im Fenster
  });
});

// --- Datums-Helfer ---

describe('Datums-Helfer', () => {
  it('shiftDateISO über Monats-/Jahresgrenze', () => {
    expect(shiftDateISO('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDateISO('2026-01-01', -1)).toBe('2025-12-31');
    expect(shiftDateISO('2026-12-10', 0)).toBe('2026-12-10');
  });

  it('mondayOfISO: Freitag 2026-12-11 -> Montag 2026-12-07', () => {
    expect(mondayOfISO('2026-12-11')).toBe('2026-12-07');
    expect(mondayOfISO('2026-12-07')).toBe('2026-12-07'); // Montag bleibt
  });

  it('weekIndexOf: 1-basierte Woche seit Registrierung', () => {
    expect(weekIndexOf('2026-12-10 08:00:00', '2026-12-11')).toBe(1);
    expect(weekIndexOf('2026-12-01 08:00:00', '2026-12-11')).toBe(2);
  });
});

// --- SQL-Adapter gegen In-Memory-DB ---

function memDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY, created_at TEXT);
    CREATE TABLE exercises (id TEXT PRIMARY KEY, target_reps TEXT, target_rir INTEGER, muscle_group TEXT DEFAULT 'chest');
    CREATE TABLE workout_logs (user_id INTEGER, date TEXT, exercise_id TEXT, set_index INTEGER, weight_kg REAL, reps INTEGER, rir INTEGER);
    CREATE TABLE body_metrics (user_id INTEGER, date TEXT, schlaf_h REAL, hrv_ms REAL, schritte INTEGER, muskelkater INTEGER, quelle TEXT DEFAULT 'app');
    CREATE TABLE user_params (user_id INTEGER PRIMARY KEY, progressionsrate REAL DEFAULT 0.025, acwr_hoch REAL DEFAULT 1.3, rpe_limit REAL DEFAULT 8.5, updated_at TEXT);
    CREATE TABLE cardio_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, date TEXT, dauer_min REAL, hf_avg REAL, quelle TEXT DEFAULT 'watch', created_at TEXT DEFAULT '');
    CREATE TABLE mobility_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, date TEXT, exercise_id TEXT, dauer_min REAL, kater INTEGER, quelle TEXT DEFAULT 'app', created_at TEXT DEFAULT '');
    CREATE TABLE user_profile (user_id INTEGER PRIMARY KEY, age INTEGER);
  `);
  db.prepare("INSERT INTO users (id, created_at) VALUES (1, '2026-11-01 08:00:00')").run();
  db.prepare("INSERT INTO exercises (id, target_reps, target_rir) VALUES ('ex1', '8-12', 2)").run();
  return db;
}

describe('SQL-Adapter (dailyLoads / rpeAvg / bodyAverages / user_params / goalAttainment)', () => {
  it('dailyLoads: Satzloads pro Tag, Resttage = 0, chronologisch', () => {
    const db = memDb();
    const ins = db.prepare('INSERT INTO workout_logs (user_id, date, exercise_id, set_index, weight_kg, reps, rir) VALUES (1, ?, ?, ?, ?, ?, ?)');
    ins.run('2026-12-10', 'ex1', 1, 100, 5, 2); // setLoad 400
    ins.run('2026-12-10', 'ex1', 2, 100, 5, 2); // setLoad 400
    const loads = dailyLoads(db, 1, 3, '2026-12-11');
    expect(loads).toEqual([0, 800, 0]);
    db.close();
  });

  it('rpeAvgFromLogs: Ø aus 10 - rir, null ohne Logs', () => {
    const db = memDb();
    const ins = db.prepare('INSERT INTO workout_logs (user_id, date, exercise_id, set_index, weight_kg, reps, rir) VALUES (1, ?, ?, ?, 100, 8, ?)');
    ins.run('2026-12-10', 'ex1', 1, 2); // rpe 8
    ins.run('2026-12-11', 'ex1', 1, 4); // rpe 6
    expect(rpeAvgFromLogs(db, 1, '2026-12-10', '2026-12-11')).toBeCloseTo(7);
    expect(rpeAvgFromLogs(db, 1, '2026-12-01', '2026-12-05')).toBeNull();
    db.close();
  });

  it('bodyAverages: gleitende Ø je Feld, null ohne Daten', () => {
    const db = memDb();
    const ins = db.prepare('INSERT INTO body_metrics (user_id, date, schlaf_h, muskelkater) VALUES (1, ?, ?, ?)');
    ins.run('2026-12-10', 6, 2);
    ins.run('2026-12-11', 8, 0);
    const a = bodyAverages(db, 1, '2026-12-10', '2026-12-11');
    expect(a.schlafAvg).toBeCloseTo(7);
    expect(a.katerAvg).toBeCloseTo(1);
    expect(a.hrvAvg).toBeNull();
    db.close();
  });

  it('ensureUserParams legt Defaults an (Spec §3) und ist idempotent', () => {
    const db = memDb();
    const p1 = ensureUserParams(db, 1) as { progressionsrate: number; acwr_hoch: number; rpe_limit: number };
    expect(p1.progressionsrate).toBe(0.025);
    expect(p1.acwr_hoch).toBe(1.3);
    expect(p1.rpe_limit).toBe(8.5);
    db.prepare('UPDATE user_params SET progressionsrate = 0.04 WHERE user_id = 1').run();
    const p2 = ensureUserParams(db, 1) as { progressionsrate: number };
    expect(p2.progressionsrate).toBe(0.04); // überschreibt nichts
    db.close();
  });

  it('goalAttainment: Anteil Sätze im Zielbereich mit rir <= ziel (>= 0,8 und >= 3 Sätze)', () => {
    const db = memDb();
    const ins = db.prepare('INSERT INTO workout_logs (user_id, date, exercise_id, set_index, weight_kg, reps, rir) VALUES (1, ?, ?, ?, 100, ?, ?)');
    ins.run('2026-12-10', 'ex1', 1, 10, 2); // ok (8-12, rir 2 <= 2)
    ins.run('2026-12-10', 'ex1', 2, 12, 1); // ok
    ins.run('2026-12-10', 'ex1', 3, 6, 2); // fail (unter 8)
    const g = goalAttainment(db, 1, '2026-12-10', '2026-12-10');
    expect(g.sets).toBe(3);
    expect(g.successRatio).toBeCloseTo(2 / 3);
    expect(g.erreicht).toBe(false); // < 0,8
    db.close();
  });
});

// --- V2: Cardio-TRIMP in dailyLoads, HF-Zonen, Watch-Merge ---

describe('V2: dailyLoads inkl. Cardio-TRIMP (cardio_logs)', () => {
  it('Kraft-Satzload + TRIMP addieren sich pro Tag', () => {
    const db = memDb();
    db.prepare('INSERT INTO workout_logs (user_id, date, exercise_id, set_index, weight_kg, reps, rir) VALUES (1, ?, ?, 1, 100, 5, 2)').run(
      '2026-12-10',
      'ex1',
    ); // 400
    db.prepare("INSERT INTO cardio_logs (user_id, date, dauer_min, hf_avg, quelle) VALUES (1, '2026-12-10', 30, 140, 'watch')").run();
    // TRIMP: 30 * (140-60)/(180-60) = 20
    const loads = dailyLoads(db, 1, 3, '2026-12-11', { rest: 60, max: 180 });
    expect(loads).toEqual([0, 420, 0]);
    db.close();
  });

  it('hf_avg null -> TRIMP 0 (Session ohne HF zählt nicht zur Belastung)', () => {
    const db = memDb();
    db.prepare("INSERT INTO cardio_logs (user_id, date, dauer_min, hf_avg, quelle) VALUES (1, '2026-12-10', 30, NULL, 'watch')").run();
    const loads = dailyLoads(db, 1, 2, '2026-12-11', { rest: 60, max: 180 });
    expect(loads).toEqual([0, 0]);
    db.close();
  });
});

describe('V2: hfZonesForUser (hf_max = 220 − Alter)', () => {
  it('Alter aus dem Profil -> 220 − age, sonst Default 190', () => {
    const db = memDb();
    db.prepare('INSERT INTO user_profile (user_id, age) VALUES (1, 40)').run();
    expect(hfZonesForUser(db, 1)).toEqual({ rest: CFG.ADAPTATION.hfRestDefault, max: 180 });
    db.prepare('DELETE FROM user_profile').run();
    expect(hfZonesForUser(db, 1).max).toBe(190);
    db.close();
  });
});

describe('V2: mergeWatchMetric (manuelle App-Einträge gewinnen pro Feld)', () => {
  it('kein bestehender Eintrag -> watch übernimmt alles, quelle watch', () => {
    const r = mergeWatchMetric(null, { schlaf_h: 7.5, hrv_ms: 45, schritte: 8000 });
    expect(r).toMatchObject({ schlaf_h: 7.5, hrv_ms: 45, schritte: 8000, quelle: 'watch' });
  });

  it('manueller Eintrag (quelle app) bleibt, watch füllt nur Lücken', () => {
    const existing = { schlaf_h: 8, hrv_ms: null, schritte: null, gewicht_kg: null, muskelkater: 1, quelle: 'app' };
    const r = mergeWatchMetric(existing, { schlaf_h: 6, hrv_ms: 50, schritte: 9000 });
    expect(r.schlaf_h).toBe(8); // manuell gewinnt
    expect(r.hrv_ms).toBe(50); // Lücke gefüllt
    expect(r.schritte).toBe(9000);
    expect(r.muskelkater).toBe(1);
    expect(r.quelle).toBe('app');
  });

  it('bestehender watch-Eintrag -> bleibt watch, Felder überschrieben', () => {
    const existing = { schlaf_h: 7, hrv_ms: 40, schritte: null, gewicht_kg: null, muskelkater: null, quelle: 'watch' };
    const r = mergeWatchMetric(existing, { schlaf_h: 7.5, schritte: 5000 });
    expect(r.schlaf_h).toBe(7); // watch-Feld bleibt (erstes Sync gewinnt pro Feld)
    expect(r.schritte).toBe(5000);
    expect(r.quelle).toBe('watch');
  });
});

// --- V2: Cardio-/Mobility-Plan (wochenweise: 2x/3x Cardio, 3x Mobility) ---

describe('spreadIndices (gleichmäßige Verteilung auf die Trainingstage)', () => {
  it('verteilt count Einheiten auf total Tage', () => {
    expect(spreadIndices(4, 2)).toEqual([0, 2]);
    expect(spreadIndices(5, 3)).toEqual([0, 1, 3]);
    expect(spreadIndices(3, 2)).toEqual([0, 1]);
    expect(spreadIndices(6, 3)).toEqual([0, 2, 4]);
    expect(spreadIndices(2, 3)).toEqual([0, 1]); // count gedeckelt auf total
    expect(spreadIndices(0, 2)).toEqual([]);
    expect(spreadIndices(4, 0)).toEqual([]);
  });
});

describe('pickCardioMobility (V2: Cardio 2x/Woche, 3x bei Ausdauerziel; Mobility 3x/Woche)', () => {
  const lib = [
    { id: 'bench', kategorie: 'kraft', muscle_group: 'chest' },
    { id: 'run', kategorie: 'cardio', muscle_group: 'cardio' },
    { id: 'bike', kategorie: 'cardio', muscle_group: 'cardio' },
    { id: 'plank', kategorie: 'mobility', muscle_group: 'core' },
    { id: 'cat_cow', kategorie: 'mobility', muscle_group: 'back' },
  ];

  it('4 Trainingstage, 2x Cardio: Cardio an Tag 0 und 2, Mobility an Tag 0–2, Dauer/HF im Zielbereich', () => {
    const d0 = pickCardioMobility(lib, 0, 4, 190, { cardioSessions: 2 });
    expect(d0.cardio?.exercise.id).toBe('run');
    expect(d0.cardio?.dauerMin).toBe(20); // Rotation [20,30,45,…], im Bereich 20–45
    expect(d0.cardio?.hfZiel).toBe(Math.round(190 * CFG.ADAPTATION.hfZielPct)); // Mitte Zone 2 (60–70 %)
    expect(d0.mobility?.exercise.id).toBe('plank');
    expect(d0.mobility?.dauerMin).toBe(10); // im Bereich 10–15
    const d1 = pickCardioMobility(lib, 1, 4, 190, { cardioSessions: 2 });
    expect(d1.cardio).toBeNull(); // spread(4,2) = [0,2]
    expect(d1.mobility?.dauerMin).toBe(15);
    const d2 = pickCardioMobility(lib, 2, 4, 190, { cardioSessions: 2 });
    expect(d2.cardio?.exercise.id).toBe('run'); // cardioPool[2 % 2] = run
    expect(d2.cardio?.dauerMin).toBe(45);
    expect(d2.mobility?.dauerMin).toBe(12);
    const d3 = pickCardioMobility(lib, 3, 4, 190, { cardioSessions: 2 });
    expect(d3.cardio).toBeNull();
    expect(d3.mobility).toBeNull(); // spread(4,3) = [0,1,2]
  });

  it('Ausdauerziel: 3x Cardio/Woche', () => {
    const days = [0, 1, 2].map((i) => pickCardioMobility(lib, i, 3, 180, { cardioSessions: CFG.ADAPTATION.cardioSessionsPerWeekAusdauer }));
    expect(days.every((d) => d.cardio != null)).toBe(true); // alle 3 Tage Cardio
    expect(days.every((d) => d.mobility != null)).toBe(true); // und alle 3 Tage Mobility
  });

  it('Default: 2x Cardio, 3x Mobility; Dauer immer innerhalb der CFG-Bereiche', () => {
    for (let total = 1; total <= 6; total++) {
      for (let i = 0; i < total; i++) {
        const r = pickCardioMobility(lib, i, total, 190);
        if (r.cardio) {
          expect(r.cardio.dauerMin).toBeGreaterThanOrEqual(CFG.ADAPTATION.cardioDauerRange[0]);
          expect(r.cardio.dauerMin).toBeLessThanOrEqual(CFG.ADAPTATION.cardioDauerRange[1]);
          expect(r.cardio.hfZiel).toBe(Math.round(190 * 0.65));
        }
        if (r.mobility) {
          expect(r.mobility.dauerMin).toBeGreaterThanOrEqual(CFG.ADAPTATION.mobilityDauerRange[0]);
          expect(r.mobility.dauerMin).toBeLessThanOrEqual(CFG.ADAPTATION.mobilityDauerRange[1]);
        }
      }
    }
    // 2x Cardio bei 6 Tagen -> genau die per spreadIndices verteilten Tage
    const cardioDays = [0, 1, 2, 3, 4, 5].filter((i) => pickCardioMobility(lib, i, 6, 190).cardio != null);
    expect(cardioDays).toEqual(spreadIndices(6, 2));
    // 3x Mobility bei 6 Tagen
    const mobDays = [0, 1, 2, 3, 4, 5].filter((i) => pickCardioMobility(lib, i, 6, 190).mobility != null);
    expect(mobDays).toEqual(spreadIndices(6, 3));
  });

  it('leere Pools -> null (App ohne Cardio/Mobility-Übungen)', () => {
    const r = pickCardioMobility([{ id: 'bench', kategorie: 'kraft' }], 1, 3, 190);
    expect(r.mobility).toBeNull();
    expect(r.cardio).toBeNull();
  });

  it('V2a: preferredMuscles sortiert den Mobility-Pool nach vorne (Split-Vorschlag)', () => {
    const lib2 = [
      ...lib,
      { id: 'pigeon', kategorie: 'mobility', muscle_group: 'legs' },
      { id: 'frog', kategorie: 'mobility', muscle_group: 'legs' },
      { id: 'eagle', kategorie: 'mobility', muscle_group: 'shoulders' },
    ];
    // Pool-Reihenfolge: [plank(core), cat_cow(back), pigeon(legs), frog(legs), eagle(shoulders)]
    // Beintag (preferredMuscles ['legs']): legs zuerst -> dayIndex 0 = pigeon, 1 = frog
    const d0 = pickCardioMobility(lib2, 0, 3, 190, { preferredMuscles: ['legs'] });
    expect(d0.mobility?.exercise.id).toBe('pigeon');
    const d1 = pickCardioMobility(lib2, 1, 3, 190, { preferredMuscles: ['legs'] });
    expect(d1.mobility?.exercise.id).toBe('frog'); // Rotation innerhalb der bevorzugten Gruppe
    // Rückentag: cat_cow (back) rückt an den Anfang
    const d0b = pickCardioMobility(lib2, 0, 3, 190, { preferredMuscles: ['back'] });
    expect(d0b.mobility?.exercise.id).toBe('cat_cow');
    // ohne preferredMuscles: unveränderte Rotation (ab Pool-Start)
    const d0c = pickCardioMobility(lib2, 0, 3, 190);
    expect(d0c.mobility?.exercise.id).toBe('plank');
  });
});

// --- V2: effektive Dauer aus der Wochen-Entscheidung (Deload-Regeln pro Typ) ---

describe('effectiveDauerMin (V2: Deload skaliert Cardio, Mobility konstant)', () => {
  it('Cardio: basis × cardioDauerFactor (Deload × 0,8) + dauerBonusMin', () => {
    expect(effectiveDauerMin(30, 'cardio', { cardioDauerFactor: 0.8, dauerBonusMin: 0 })).toBe(24);
    expect(effectiveDauerMin(30, 'cardio', { cardioDauerFactor: 1, dauerBonusMin: 5 })).toBe(35);
    expect(effectiveDauerMin(30, 'cardio', null)).toBe(30); // keine Entscheidung -> Basis
  });

  it('Cardio: gedeckelt auf cardioDauerMax (90)', () => {
    expect(effectiveDauerMin(90, 'cardio', { cardioDauerFactor: 1, dauerBonusMin: 30 })).toBe(90);
    expect(effectiveDauerMin(45, 'cardio', { cardioDauerFactor: 1, dauerBonusMin: 30 })).toBe(75);
  });

  it('Mobility: Deload + Kater > 2 -> mobilityDauerMin (10), sonst konstant + Bonus', () => {
    expect(effectiveDauerMin(15, 'mobility', { mobilityDauerMin: 10 })).toBe(10);
    expect(effectiveDauerMin(15, 'mobility', { cardioDauerFactor: 0.8, dauerBonusMin: 0 })).toBe(15); // Deload skaliert Mobility NICHT
    expect(effectiveDauerMin(15, 'mobility', { dauerBonusMin: 5 })).toBe(20);
    expect(effectiveDauerMin(30, 'mobility', { dauerBonusMin: 30 })).toBe(30); // gedeckelt auf mobilityDauerMax
  });

  it('Kraft (kategorie kraft) -> Basis unverändert', () => {
    expect(effectiveDauerMin(30, 'kraft', { cardioDauerFactor: 0.8 })).toBe(30);
  });
});

// --- V3: Gamification ---

describe('gamificationStats (V3)', () => {
  it('xp = Sätze×10 + Trainings×100; Level über sqrt', () => {
    const g = gamificationStats({ totalDates: 0, totalSets: 0, streak: 0, bestE1rmKg: 0, deloadWeeks: 0, totalWeeks: 0 });
    expect(g.xp).toBe(0);
    expect(g.level).toBe(1);
    expect(g.nextLevelXp).toBe(100);
  });

  it('Level-Schwellen: 100 XP -> Level 2, 400 XP -> Level 3', () => {
    expect(gamificationStats({ totalDates: 1, totalSets: 0, streak: 0, bestE1rmKg: 0, deloadWeeks: 0, totalWeeks: 0 }).level).toBe(2); // 100 XP
    expect(gamificationStats({ totalDates: 4, totalSets: 0, streak: 0, bestE1rmKg: 0, deloadWeeks: 0, totalWeeks: 0 }).level).toBe(3); // 400 XP
  });

  it('Badges: earned + Fortschritt', () => {
    const g = gamificationStats({ totalDates: 8, totalSets: 120, streak: 8, bestE1rmKg: 112.5, deloadWeeks: 1, totalWeeks: 3 });
    const byId = Object.fromEntries(g.badges.map((b) => [b.id, b]));
    expect(byId.first_workout?.earned).toBe(true);
    expect(byId.streak_7?.earned).toBe(true);
    expect(byId.streak_30?.earned).toBe(false);
    expect(byId.streak_30?.progress).toEqual([8, 30]);
    expect(byId.sets_100?.earned).toBe(true);
    expect(byId.sets_500?.earned).toBe(false);
    expect(byId.e1rm_100?.earned).toBe(true); // 112.5 >= 100
    expect(byId.deload_master?.earned).toBe(true); // deload + 3 Wochen gesamt
  });

  it('deload_master erst ab 2 Wochen gesamt', () => {
    const g = gamificationStats({ totalDates: 10, totalSets: 50, streak: 3, bestE1rmKg: 0, deloadWeeks: 1, totalWeeks: 1 });
    expect(g.badges.find((b) => b.id === 'deload_master')?.earned).toBe(false);
  });
});

// --- V3: per-Muskelgruppen-Lernen ---

describe('learnMuscleRates (V3)', () => {
  it('ratio >= 0,8 -> base × 1,1; ratio <= 0,5 -> base × 0,9; dazwischen -> base', () => {
    const att = {
      legs: { sets: 12, successRatio: 0.9, avgRir: 2 },
      chest: { sets: 10, successRatio: 0.65, avgRir: 2.5 },
      back: { sets: 8, successRatio: 0.3, avgRir: 1 },
    };
    const r = learnMuscleRates(att, 0.025);
    expect(r.legs?.rate).toBeCloseTo(0.025 * 1.1);
    expect(r.legs?.changed).toBe(true);
    expect(r.chest?.rate).toBe(0.025);
    expect(r.chest?.changed).toBe(false);
    expect(r.back?.rate).toBeCloseTo(0.025 * 0.9);
  });

  it('zu wenig Sätze (< minSets) -> base, changed false', () => {
    const r = learnMuscleRates({ arms: { sets: 3, successRatio: 1, avgRir: 2 } }, 0.025);
    expect(r.arms?.rate).toBe(0.025);
    expect(r.arms?.changed).toBe(false);
  });

  it('clamp auf 0,01–0,05', () => {
    const r = learnMuscleRates({ legs: { sets: 20, successRatio: 1, avgRir: 2 } }, 0.049);
    expect(r.legs?.rate).toBe(0.05);
    const r2 = learnMuscleRates({ back: { sets: 20, successRatio: 0, avgRir: 0 } }, 0.011);
    expect(r2.back?.rate).toBe(0.01);
  });
});

describe('muscleGroupAttainment (SQL-Adapter)', () => {
  it('Zielerreichung pro Muskelgruppe aus logs + exercises', () => {
    const db = memDb();
    db.prepare("INSERT INTO exercises (id, target_reps, target_rir, muscle_group) VALUES ('exA', '8-12', 2, 'chest')").run();
    db.prepare("INSERT INTO exercises (id, target_reps, target_rir, muscle_group) VALUES ('exB', '5-8', 2, 'legs')").run();
    const ins = db.prepare('INSERT INTO workout_logs (user_id, date, exercise_id, set_index, weight_kg, reps, rir) VALUES (1, ?, ?, ?, 100, ?, ?)');
    ins.run('2026-12-10', 'exA', 1, 10, 2); // ok
    ins.run('2026-12-10', 'exA', 2, 6, 2); // fail (unter 8)
    ins.run('2026-12-11', 'exB', 1, 5, 2); // ok
    const att = muscleGroupAttainment(db, 1, '2026-12-10', '2026-12-11');
    expect(att.chest?.sets).toBe(2);
    expect(att.chest?.successRatio).toBeCloseTo(0.5);
    expect(att.legs?.sets).toBe(1);
    expect(att.legs?.successRatio).toBe(1);
    expect(att.legs?.avgRir).toBe(2);
    db.close();
  });
});

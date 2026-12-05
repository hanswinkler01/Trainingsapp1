import { describe, expect, it } from 'vitest';
import {
  CFG,
  deloadVorgabe,
  epley1RM,
  ernaehrungsCheckIn,
  gewichtstrendKgProWoche,
  grundumsatzKcal,
  kalorienPlan,
  krafttestAuswertung,
  makroZiele,
  mesoStatus,
  naechsterSatz,
  naechstesTraining,
  progressionsSchrittKg,
  rirZielProSatz,
  tagesZielMitSport,
  tagLiveAnpassen,
  tagesformFaktor,
  tagesformScore,
  volumenBeiStagnation,
  zielKalorienKcal,
} from '../src/domain/fitnessEngine';
import { generatePlan } from '../src/domain/planGenerator';
import type { Profile } from '../src/domain/types';

const profile: Profile = {
  goal: 'muscle', experience: 'intermediate', daysPerWeek: 3, minutesPerSession: 45,
  location: 'gym', equipment: ['bodyweight', 'dumbbells', 'barbell', 'bench', 'cable', 'machine', 'pullup_bar'],
  painPoints: [], createdAt: '2026-01-05T00:00:00.000Z',
};

describe('Regel 1: RIR-Satz-Reaktion (T3–T5, Live)', () => {
  const geplant = { weightKg: 60, repsPlanned: 10, rirPlanned: 2 };
  it('härter als gedacht (rirActual < rirPlanned) -> Gewicht senken', () => {
    const r = naechsterSatz(geplant, { weightKg: 60, repsActual: 10, rirActual: 1 }, 2.5);
    expect(r.aktion).toBe('senken');
    expect(r.weightKg).toBe(57.5);
    expect(r.deltaKg).toBe(-2.5);
  });
  it('weniger Wdh als geplant -> Gewicht senken', () => {
    const r = naechsterSatz(geplant, { weightKg: 60, repsActual: 8, rirActual: 2 }, 2.5);
    expect(r.aktion).toBe('senken');
  });
  it('leichter als geplant UND Ziel-Wdh erreicht -> Gewicht erhöhen', () => {
    const r = naechsterSatz(geplant, { weightKg: 60, repsActual: 10, rirActual: 3 }, 2.5);
    expect(r.aktion).toBe('erhoehen');
    expect(r.weightKg).toBe(62.5);
  });
  it('Ziel-RIR exakt getroffen -> halten', () => {
    const r = naechsterSatz(geplant, { weightKg: 60, repsActual: 10, rirActual: 2 }, 2.5);
    expect(r.aktion).toBe('halten');
    expect(r.weightKg).toBe(60);
  });
  it('RIR > 5 wird als zu ungenau markiert', () => {
    const r = naechsterSatz(geplant, { weightKg: 60, repsActual: 10, rirActual: 6 }, 2.5);
    expect(r.zuUngenau).toBe(true);
  });
  it('Körpergewichtsübung (Schritt 0) -> statt Gewicht Wdh anpassen', () => {
    const r = naechsterSatz({ weightKg: 0, repsPlanned: 10, rirPlanned: 2 }, { weightKg: 0, repsActual: 10, rirActual: 4 }, 0);
    expect(r.aktion).toBe('erhoehen');
    expect(r.repsPlanned).toBe(10 + CFG.RIR.repsStepBodyweight);
    expect(r.weightKg).toBe(0);
  });
  it('RIR-Ziel je Erfahrungslevel, letzter Satz härter (T1)', () => {
    expect(rirZielProSatz('beginner', 0, 3)).toBe(3);
    expect(rirZielProSatz('beginner', 2, 3)).toBe(2);
    expect(rirZielProSatz('intermediate', 0, 3)).toBe(2);
    expect(rirZielProSatz('intermediate', 2, 3)).toBe(1);
    expect(rirZielProSatz('advanced', 0, 3)).toBe(2);
  });
  it('Beinübungen steigern doppelt so schnell', () => {
    expect(progressionsSchrittKg(['barbell'], ['legs'])).toBe(5);
    expect(progressionsSchrittKg(['barbell'], ['chest'])).toBe(2.5);
    expect(progressionsSchrittKg(['dumbbells'], ['arms'])).toBe(2);
  });
});

describe('Regel 2: Progression fürs nächste Training (T6)', () => {
  const geplant = { weightKg: 60, repsPlanned: 10, rirPlanned: 2 };
  it('alle Sätze über Ziel-Wdh bei gleicher RIR -> +Schritt', () => {
    const r = naechstesTraining(geplant, [{ reps: 12, rir: 2 }, { reps: 11, rir: 2 }], 2.5);
    expect(r.aktion).toBe('erhoehen');
    expect(r.weightKg).toBe(62.5);
  });
  it('deutlich unter Ziel -> senken', () => {
    const r = naechstesTraining(geplant, [{ reps: 7, rir: 2 }], 2.5);
    expect(r.aktion).toBe('senken');
    expect(r.weightKg).toBe(57.5);
  });
  it('sonst halten', () => {
    const r = naechstesTraining(geplant, [{ reps: 10, rir: 2 }], 2.5);
    expect(r.aktion).toBe('halten');
  });
});

describe('Regel 3: Kalorien & Makros (N1, N2, N7, N8)', () => {
  const mann = { sex: 'm' as const, age: 30, heightCm: 180, weightKg: 80, pal: 1.55, goal: 'fat_loss' as const };
  it('Grundumsatz Mifflin-St.Jeor ohne Körperfett: 10*80+6.25*180-5*30+5 = 1780', () => {
    expect(grundumsatzKcal(mann)).toBeCloseTo(1780, 5);
  });
  it('Grundumsatz Katch-McArdle mit 20 % Körperfett: 370 + 21.6*64 = 1752.4', () => {
    expect(grundumsatzKcal({ ...mann, bodyFatPct: 20 })).toBeCloseTo(1752.4, 5);
  });
  it('N2: erster Mesozyklus = Erhaltungskalorien (TDEE), auch bei fat_loss', () => {
    expect(zielKalorienKcal(mann, 0)).toBe(Math.round(1780 * 1.55));
  });
  it('N2: ab Mesozyklus 2 sanftes Defizit (15 %, gedeckelt auf 500 kcal, Floor 1200)', () => {
    const tdee = 1780 * 1.55; // 2759
    expect(zielKalorienKcal(mann, 1)).toBe(Math.round(tdee - Math.min(tdee * 0.15, 500)));
  });
  it('N8: Protein g/kg zielabhängig, Fett mind. 20 %, Carbs = Rest', () => {
    const m = makroZiele(2500, 80, 'fat_loss');
    expect(m.proteinG).toBe(Math.round(80 * 1.9)); // 152 g
    expect(m.fatG).toBe(Math.round((2500 * 0.2) / 9)); // 56 g
    const restKcal = 2500 - m.proteinG * 4 - m.fatG * 9;
    expect(m.carbsG).toBe(Math.round(restKcal / 4));
    expect(m.kcal).toBe(2500);
  });
  it('N7: Cardio voll, Schritte zu 60 % (2000 + 277 + 10000*0.04*0.6 = 2517)', () => {
    expect(tagesZielMitSport(2000, 277, 10000)).toBe(2517);
  });
  it('N4–N6: Trend per Least Squares + Check-in bei Kursabweichung', () => {
    const messungen = [
      { date: '2026-01-05', weightKg: 80.0 },
      { date: '2026-01-12', weightKg: 79.5 },
      { date: '2026-01-19', weightKg: 79.0 },
    ];
    expect(gewichtstrendKgProWoche(messungen)).toBeCloseTo(-0.5, 5);
    // fat_loss, 80 kg: Zieltempo -0.4 kg/Woche; Trend +0.2 -> zu wenig Abnahme -> -150 kcal
    const check = ernaehrungsCheckIn(2300, 'fat_loss', 80, 0.2);
    expect(check.checkinNoetig).toBe(true);
    expect(check.deltaKcal).toBe(-CFG.NUTRITION.ADJUST_STEP_KCAL);
    expect(check.neuesZielKcal).toBe(2300 - 150);
    // im Korridor -> kein Check-in
    const ok = ernaehrungsCheckIn(2300, 'fat_loss', 80, -0.4);
    expect(ok.checkinNoetig).toBe(false);
  });
  it('kalorienPlan: kompletter Live-Abruf in einem Aufruf', () => {
    const plan = kalorienPlan({ ...mann }, 0, [], 277, 8000);
    expect(plan.kcalZielOhneSport).toBe(Math.round(1780 * 1.55));
    expect(plan.kcalZiel).toBe(plan.kcalZielOhneSport + 277 + Math.round(8000 * 0.04 * 0.6));
    expect(plan.makros.proteinG).toBe(152);
  });
});

describe('Regel 4: Mesozyklus/Deload + Tagesform-Filter (T9, T10, T13–T18)', () => {
  it('T9: Woche 6 eines 6-Wochen-Zyklus ist Deload', () => {
    // Planstart Montag 2026-01-05; 2026-02-09 = Tag 35 -> Woche 6
    const deload = mesoStatus('2026-01-05T00:00:00.000Z', '2026-02-09');
    expect(deload.wocheInZyklus).toBe(6);
    expect(deload.istDeload).toBe(true);
    const woche7 = mesoStatus('2026-01-05T00:00:00.000Z', '2026-02-16');
    expect(woche7.zyklusIndex).toBe(1);
    expect(woche7.wocheInZyklus).toBe(1);
    expect(woche7.istDeload).toBe(false);
  });
  it('Deload: Sätze × 0.6 (mind. 1), RIR + 1', () => {
    expect(deloadVorgabe(4, 2)).toEqual({ sets: 2, rir: 3 });
    expect(deloadVorgabe(1, 1)).toEqual({ sets: 1, rir: 2 });
  });
  it('T13/T14: Tagesform-Score und Faktor', () => {
    expect(tagesformScore({ wellbeing: 100, schlaf: 5, energie: 5, stimmung: 5, muskelkater: false })).toBe(100);
    expect(tagesformFaktor(100)).toBe(1.05);
    const schlecht = tagesformScore({ wellbeing: 40, schlaf: 2, energie: 2, stimmung: 2, muskelkater: true });
    expect(schlecht).toBeLessThan(50);
    expect(tagesformFaktor(schlecht)).toBeLessThan(1);
  });
  it('T15: krank -> alle Übungen pausiert', () => {
    const plan = generatePlan(profile);
    const tag = plan.days[0]!;
    const erg = tagLiveAnpassen(tag, { wellbeing: 100, schlaf: 4, energie: 4, stimmung: 4, muskelkater: false, krank: true, zeitMin: 60 });
    expect(erg.length).toBeGreaterThan(0);
    expect(erg.every((e) => e.gestrichen === undefined || e.gestrichen === true)).toBe(true);
    expect(erg.every((e) => e.gestrichen)).toBe(true);
  });
  it('T18: Zeitmangel -> nur Grundübungen, max. 3', () => {
    const plan = generatePlan(profile);
    const tag = plan.days[0]!;
    const erg = tagLiveAnpassen(tag, { wellbeing: 100, schlaf: 5, energie: 5, stimmung: 5, muskelkater: false, krank: false, zeitMin: 20 });
    const aktive = erg.filter((e) => !e.gestrichen);
    expect(aktive.length).toBeLessThanOrEqual(CFG.DAY_FORM.maxExercisesShortSession);
    expect(aktive.length).toBeGreaterThan(0);
  });
  it('T10 + T14: Schmerz-Zone wird vorenthalten, Muskelkater reduziert Sätze', () => {
    const plan = generatePlan(profile);
    const tag = plan.days.find((d) => d.exercises.length >= 3)!;
    const mitSchmerz = tagLiveAnpassen(
      tag,
      { wellbeing: 100, schlaf: 5, energie: 5, stimmung: 5, muskelkater: true, krank: false, zeitMin: 90 },
      { painZones: ['legs'] },
    );
    const beine = mitSchmerz.filter((e) => e.gestrichen);
    expect(beine.length).toBeGreaterThan(0);
    const aktiv = mitSchmerz.filter((e) => !e.gestrichen);
    for (const a of aktiv) expect(a.sets).toBeLessThanOrEqual(tag.exercises.find((p) => p.exerciseId === a.pe.exerciseId)!.sets);
  });
  it('T8: Volumen steigt nach 3 stagnierenden Wochen, gedeckelt auf 20', () => {
    expect(volumenBeiStagnation(2, 16)).toBe(16);
    expect(volumenBeiStagnation(3, 16)).toBe(17);
    expect(volumenBeiStagnation(9, 20)).toBe(20);
  });
  it('T7: Krafttest — bester Satz -> e1RM (Epley), RIR = Wdh über Ziel, Trainingsgewicht auf Stufe gerundet', () => {
    const erg = krafttestAuswertung([{ weightKg: 60, reps: 10 }, { weightKg: 70, reps: 6 }], 10, 2.5);
    expect(erg).not.toBeNull();
    // 70×6 -> e1RM 84 (besser als 60×10 -> 80)
    expect(erg!.e1rmKg).toBeCloseTo(84, 5);
    expect(erg!.rirGeschaetzt).toBe(0); // 6 Wdh < Ziel 10 -> kein RIR übrig
    // 84 * 0.75 = 63 -> gerundet auf 2.5er-Stufe = 62.5
    expect(erg!.trainingsgewichtKg).toBe(62.5);
    // AMRAP: 14 statt 10 -> RIR 4
    const amrap = krafttestAuswertung([{ weightKg: 50, reps: 14 }], 10, 2.5);
    expect(amrap!.rirGeschaetzt).toBe(4);
    expect(epley1RM(50, 14)).toBe(50); // > 12 Wdh: nicht valide, Rohgewicht
  });
});

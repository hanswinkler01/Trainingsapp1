import { describe, expect, it } from 'vitest';
import { bundleDuplicateExercises } from '../shared/algorithm.js';

// Tagesplan: gleiche Übung (exakt gleiche exercise_id) mehrfach -> ein gebündelter
// Eintrag mit summierten Sätzen (z. B. „Klimmzug“ im Split + ad hoc „nochmal“).
// Verschiedene Varianten (andere id) bleiben getrennte Einträge.
describe('bundleDuplicateExercises', () => {
  it('bündelt gleiche exercise_id: Sätze summiert, Position des ersten Vorkommens', () => {
    const out = bundleDuplicateExercises([
      { id: 'klimmzug', name: 'Klimmzug', default_sets: 3, position: 2 },
      { id: 'rudern', name: 'Rudern', default_sets: 3, position: 3 },
      { id: 'klimmzug', name: 'Klimmzug', default_sets: 3, position: 7 },
    ]);
    expect(out.map((e: { id: string }) => e.id)).toEqual(['klimmzug', 'rudern']);
    expect(out[0]!.default_sets).toBe(6);
    expect(out[0]!.position).toBe(2);
  });

  it('lässt verschiedene Varianten (andere id, evtl. gleicher Name) getrennt', () => {
    const out = bundleDuplicateExercises([
      { id: 'klimmzug', name: 'Klimmzug', default_sets: 3, position: 1 },
      { id: 'klimmzug-eng', name: 'Klimmzug', default_sets: 3, position: 2 },
    ]);
    expect(out).toHaveLength(2);
    expect(out[0]!.default_sets).toBe(3);
    expect(out[1].default_sets).toBe(3);
  });

  it('summiert auch sets, falls schon gesetzt (Reihenfolge vor Volumen-Faktor)', () => {
    const out = bundleDuplicateExercises([
      { id: 'a', sets: 2, default_sets: 3, position: 1 },
      { id: 'a', sets: 1, default_sets: 3, position: 4 },
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]!.sets).toBe(3);
    expect(out[0]!.default_sets).toBe(6);
    expect(out[0]!.position).toBe(1);
  });

  it('mutiert die Originalliste nicht', () => {
    const items = [
      { id: 'a', default_sets: 3, position: 1 },
      { id: 'a', default_sets: 2, position: 5 },
    ];
    const out = bundleDuplicateExercises(items);
    expect(items).toHaveLength(2);
    expect(items[0]!.default_sets).toBe(3);
    expect(out).toHaveLength(1);
    expect(out[0]!).not.toBe(items[0]);
  });

  it('leere/fehlende Liste -> leeres Array', () => {
    expect(bundleDuplicateExercises([])).toEqual([]);
    expect(bundleDuplicateExercises(null)).toEqual([]);
  });
});

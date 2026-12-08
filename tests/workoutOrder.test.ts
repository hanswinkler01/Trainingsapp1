import { describe, expect, it } from 'vitest';
import { applyStoredOrder } from '../shared/algorithm.js';

// Drag&Drop-Reihenfolge (workout_order) — applyStoredOrder sortiert die Tagesliste
describe('applyStoredOrder', () => {
  const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];

  it('sortiert komplett nach position', () => {
    const out = applyStoredOrder(items, [
      { exercise_id: 'c', position: 0 },
      { exercise_id: 'a', position: 1 },
      { exercise_id: 'd', position: 2 },
      { exercise_id: 'b', position: 3 },
    ]);
    expect(out.map((x: { id: string }) => x.id)).toEqual(['c', 'a', 'd', 'b']);
  });

  it('IDs ohne Eintrag kommen ans Ende, bisherige Reihenfolge bleibt (stabil)', () => {
    const out = applyStoredOrder(items, [
      { exercise_id: 'd', position: 0 },
      { exercise_id: 'b', position: 1 },
    ]);
    expect(out.map((x: { id: string }) => x.id)).toEqual(['d', 'b', 'a', 'c']);
  });

  it('leere/fehlende Order ändert nichts (gleiche Referenz)', () => {
    expect(applyStoredOrder(items, [])).toBe(items);
    expect(applyStoredOrder(items, null)).toBe(items);
  });

  it('sortiert nicht die Originalliste (neu allokiert)', () => {
    const out = applyStoredOrder(items, [{ exercise_id: 'c', position: 0 }]);
    expect(items.map((x: { id: string }) => x.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(out[0].id).toBe('c');
  });
});

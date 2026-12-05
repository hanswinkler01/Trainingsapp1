import { describe, expect, it } from 'vitest';
import { isLegacyFormat, matchExerciseId, parseLegacySessions } from '../src/domain/legacyImport';

const legacy = JSON.stringify([
  {
    id: 1712345678,
    name: 'Oberkörper',
    type: 'kraft',
    duration: 50,
    date: '2026-04-05',
    exercises: [
      {
        name: 'Bankdrücken',
        muscle: 'Brust',
        notes: 'guter Pump',
        sets: [
          { weight: 60, reps: 10, rir: 2 },
          { weight: 60, reps: 8, rir: 1 },
        ],
      },
      { name: 'Kniebeuge (Körpergewicht)', muscle: 'Beine', notes: '', sets: [{ weight: 0, reps: 15, rir: 3 }] },
      { name: 'Eigeninventur-Übung', muscle: '', notes: '', sets: [{ weight: 12.5, reps: 12, rir: 0 }] },
    ],
  },
]);

describe('isLegacyFormat', () => {
  it('erkennt das alte Format', () => {
    expect(isLegacyFormat(legacy)).toBe(true);
  });
  it('erkennt Backup-Format nicht als legacy', () => {
    expect(isLegacyFormat(JSON.stringify({ version: 1 }))).toBe(false);
    expect(isLegacyFormat('kaputt')).toBe(false);
  });
});

describe('matchExerciseId', () => {
  it('findet exakte Namen', () => {
    expect(matchExerciseId('Kniebeuge (Körpergewicht)')).toBe('squat');
  });
  it('fällt auf legacy:-Slug zurück', () => {
    expect(matchExerciseId('Eigeninventur-Übung')).toBe('legacy:eigeninventur_uebung');
  });
});

describe('parseLegacySessions', () => {
  it('mappt Sessions auf CompletedWorkout', () => {
    const result = parseLegacySessions(legacy);
    expect(result).toHaveLength(1);
    const w = result[0];
    expect(w?.date).toBe('2026-04-05');
    expect(w?.durationMin).toBe(50);
    expect(w?.sets['squat']).toEqual([{ reps: 15, weightKg: 0 }]);
    expect(w?.sets['legacy:eigeninventur_uebung']).toEqual([{ reps: 12, weightKg: 12.5 }]);
    // 'Bankdrücken' matcht partiell auf Langhantel Bankdrücken
    expect(w?.sets['barbell_bench']).toHaveLength(2);
  });
});

describe('matchExerciseId mit Umlauten', () => {
  it('„Klimmzüge" matcht „Klimmzug"', () => {
    expect(matchExerciseId('Klimmzüge')).toBe('pullup');
  });
  it('„Liegestütze mit Bank" matcht „Liegestütz"', () => {
    expect(matchExerciseId('Liegestütze mit Bank')).toBe('pushup');
  });
});

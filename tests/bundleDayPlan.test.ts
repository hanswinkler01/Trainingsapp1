import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// DB-Pfad MUSS vor dem ersten Import von server/db.ts gesetzt werden (wird dort einmalig gelesen)
const dir = mkdtempSync(path.join(tmpdir(), 'bundle-dayplan-'));
process.env.FITNESS_DB = path.join(dir, 'test.db');

const express = (await import('express')).default;
const { getDb } = await import('../server/db.ts');
const { workoutsRouter } = await import('../server/routes/workouts.ts');
const { todayISO } = await import('../server/routes/weight.ts');

let server: ReturnType<typeof app.listen>;
let base: string;
let db: ReturnType<typeof getDb>;

const app = express();
app.use(express.json());
app.use((req, _res, next) => {
  (req as unknown as { userId: number }).userId = 1; // Auth-Mock: immer User 1
  next();
});
app.use('/api/workouts', workoutsRouter);

let wdToday: number;
let exA: { id: string; default_sets: number };
let exB: { id: string; default_sets: number };

beforeAll(() => {
  db = getDb();
  db.prepare(`INSERT INTO users (email, password_hash, name) VALUES ('t@example.com', 'x', 'Test')`).run();
  wdToday = (new Date(todayISO() + 'T12:00:00').getDay() + 6) % 7;
  db.prepare('INSERT INTO training_days (user_id, weekday, label) VALUES (1, ?, ?)').run(wdToday, 'Test');
  const kraft = db.prepare(
    `SELECT id, default_sets FROM exercises WHERE (kategorie IS NULL OR kategorie = 'kraft') ORDER BY id LIMIT 2`,
  ).all() as { id: string; default_sets: number }[];
  exA = kraft[0]!;
  exB = kraft[1]!;
  // Übung A ist heute fest im Plan
  db.prepare('INSERT INTO plan_exercises (user_id, weekday, exercise_id, position, label) VALUES (1, ?, ?, 0, ?)').run(
    wdToday,
    exA.id,
    'Test',
  );
  server = app.listen(0);
  const addr = server.address();
  if (addr == null || typeof addr === 'string') throw new Error('kein Port');
  base = `http://127.0.0.1:${addr.port}`;
});

afterAll(() => {
  server.close();
  rmSync(dir, { recursive: true, force: true });
});

async function getDay(date: string) {
  const res = await fetch(`${base}/api/workouts/day/${date}`);
  expect(res.status).toBe(200);
  return (await res.json()) as { exercises: { id: string; default_sets: number }[] };
}

describe('GET /api/workouts/day/:date — gleiche Übung gebündelt', () => {
  it('Plan + ad-hoc dieselbe Übung -> ein Eintrag mit summierten Sätzen', async () => {
    const date = todayISO();
    const before = await getDay(date);
    const aBefore = before.exercises.filter((e) => e.id === exA.id);
    expect(aBefore).toHaveLength(1);

    // dieselbe Übung ad hoc nochmal hinzufügen („nochmal Klimmzüge machen“)
    const res = await fetch(`${base}/api/workouts/adds`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ date, exercise: exA.id }),
    });
    expect(res.status).toBe(201);
    const after = (await res.json()) as { exercises: { id: string; default_sets: number }[] };
    const aAfter = after.exercises.filter((e) => e.id === exA.id);
    expect(aAfter).toHaveLength(1);
    expect(aAfter[0]!.default_sets).toBe(exA.default_sets * 2);
  });

  it('andere Übung (andere id) bleibt ein getrennter Eintrag', async () => {
    const date = todayISO();
    const res = await fetch(`${base}/api/workouts/adds`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ date, exercise: exB.id }),
    });
    expect(res.status).toBe(201);
    const after = (await res.json()) as { exercises: { id: string; default_sets: number }[] };
    expect(after.exercises.filter((e) => e.id === exA.id)).toHaveLength(1);
    expect(after.exercises.filter((e) => e.id === exB.id)).toHaveLength(1);
    expect(after.exercises.filter((e) => e.id === exB.id)[0]!.default_sets).toBe(exB.default_sets);
  });
});

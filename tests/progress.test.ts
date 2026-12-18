import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// DB-Pfad MUSS vor dem ersten Import von server/db.ts gesetzt werden (wird dort einmalig gelesen)
const dir = mkdtempSync(path.join(tmpdir(), 'progress-'));
process.env.FITNESS_DB = path.join(dir, 'test.db');

const express = (await import('express')).default;
const { getDb } = await import('../server/db.ts');
const { workoutsRouter } = await import('../server/routes/workouts.ts');
const { todayISO } = await import('../server/routes/weight.ts');
const { shiftDateISO } = await import('../shared/algorithm.js');

let server: ReturnType<typeof app.listen>;
let base: string;
let db: ReturnType<typeof getDb>;

const app = express();
app.use(express.json());
app.use((req, _res, next) => {
  (req as unknown as { userId: number }).userId = 1; // Auth-Mock
  next();
});
app.use('/api/workouts', workoutsRouter);

let exA: string;
let exB: string;
let exBName: string;
let exC: string;

beforeAll(() => {
  db = getDb();
  db.prepare(`INSERT INTO users (email, password_hash, name) VALUES ('t@example.com', 'x', 'Test')`).run();
  db.prepare(
    `INSERT INTO user_profile (user_id, goal, sex, age, height_cm, weight_kg, pal, calorie_target_kcal, protein_g, carbs_g, fat_g)
     VALUES (1, 'muscle', 'm', 30, 180, 80, 1.55, 2500, 170, 300, 80)`,
  ).run();
  const kraft = db.prepare(`SELECT id, name FROM exercises WHERE (kategorie IS NULL OR kategorie = 'kraft') ORDER BY id LIMIT 3`).all() as { id: string; name: string }[];
  exA = kraft[0]!.id;
  exB = kraft[1]!.id;
  exBName = kraft[1]!.name;
  exC = kraft[2]!.id;
  const d1 = shiftDateISO(todayISO(), -14); // vor 2 Wochen
  const d2 = shiftDateISO(todayISO(), -7); // letzte Woche
  const d3 = todayISO(); // heute
  const ins = db.prepare('INSERT INTO workout_logs (user_id, date, exercise_id, set_index, weight_kg, reps, rir) VALUES (1, ?, ?, ?, ?, ?, ?)');
  // Übung A: Gewicht steigt über die Zeit (Meilenstein + e1RM-Verlauf)
  ins.run(d1, exA, 1, 60, 8, 2);
  ins.run(d1, exA, 2, 60, 8, 2);
  ins.run(d2, exA, 1, 65, 8, 2);
  ins.run(d3, exA, 1, 70, 5, 1); // neues Top-Gewicht
  // Übung B: konstant + ein Satz mit >10 Wdh (kommt nicht in liftRows — Name muss trotzdem stimmen)
  ins.run(d2, exB, 1, 20, 10, 3);
  ins.run(d3, exB, 1, 20, 10, 3);
  ins.run(d3, exB, 2, 25, 20, 2);
  // Übung C: nur ein einziger Satz (≤10 Wdh, sonst nicht in liftRows) -> 1-Punkt-Serie für „+ hinzufügen“
  ins.run(d2, exC, 1, 12, 8, 2);
  server = app.listen(0);
  const addr = server.address();
  if (addr == null || typeof addr === 'string') throw new Error('kein Port');
  base = `http://127.0.0.1:${addr.port}`;
});

afterAll(() => {
  server.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('GET /api/workouts/progress', () => {
  it('liefert 12 Wochen-KPIs mit Volumen/Sets/ACWR', async () => {
    const res = await fetch(`${base}/api/workouts/progress`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { weeks: { weekStart: string; volume: number; sets: number; acwr: number | null }[] };
    expect(body.weeks).toHaveLength(12);
    const withSets = body.weeks.filter((w) => w.sets > 0);
    expect(withSets.length).toBeGreaterThanOrEqual(3);
    expect(withSets.reduce((s, w) => s + w.volume, 0)).toBeGreaterThan(0);
  });

  it('e1RM-Verlauf pro Übung mit Punkten je Trainingstag', async () => {
    const res = await fetch(`${base}/api/workouts/progress`);
    const body = (await res.json()) as { e1rm: { exercise_id: string; name: string; points: { date: string; e1rm: number }[] }[] };
    const a = body.e1rm.find((s) => s.exercise_id === exA);
    expect(a).toBeDefined();
    expect(a!.points.length).toBe(3); // 3 Trainingstage
    // alle Übungen mit >=2 Punkten kommen an (nicht nur Top 5) — Client kann per „+“ nachladen
    const b = body.e1rm.find((s) => s.exercise_id === exB);
    expect(b).toBeDefined();
    expect(b!.points.length).toBe(2);
    // auch 1-Punkt-Serien kommen an (Picker „+ hinzufügen“)
    const c = body.e1rm.find((s) => s.exercise_id === exC);
    expect(c).toBeDefined();
    expect(c!.points.length).toBe(1);
    // e1RM steigt mit dem Gewicht (Brzycki: 70×36/(37−5) = 78,75)
    const last = a!.points[a!.points.length - 1]!;
    expect(last.e1rm).toBeCloseTo((70 * 36) / (37 - 5), 1);
    expect(last.e1rm).toBeGreaterThan(a!.points[0]!.e1rm);
  });

  it('Meilensteine enthalten die Gewichtssprünge von Übung A', async () => {
    const res = await fetch(`${base}/api/workouts/progress`);
    const body = (await res.json()) as { milestones: { exercise_id: string; weight_kg: number; date: string }[] };
    const a = body.milestones.filter((m) => m.exercise_id === exA);
    expect(a.map((m) => m.weight_kg)).toEqual([70, 65, 60]); // jedes neue Top, neueste zuerst
    expect(a[0]!.date).toBe(todayISO()); // neuester Meilenstein zuerst
    // neueste zuerst
    expect(body.milestones[0]!.date >= body.milestones[body.milestones.length - 1]!.date).toBe(true);
  });

  it('Meilenstein-Name ist der lesbare Übungsname, nie die interne id (auch bei >10 Wdh)', async () => {
    const res = await fetch(`${base}/api/workouts/progress`);
    const body = (await res.json()) as { milestones: { exercise_id: string; name: string }[] };
    const b = body.milestones.filter((m) => m.exercise_id === exB);
    expect(b.length).toBeGreaterThan(0);
    for (const m of b) expect(m.name).toBe(exBName); // "…" statt exB-id
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// DB-Pfad MUSS vor dem ersten Import von server/db.ts gesetzt werden (wird dort einmalig gelesen)
const dir = mkdtempSync(path.join(tmpdir(), 'checkin-weight-'));
process.env.FITNESS_DB = path.join(dir, 'test.db');

const express = (await import('express')).default;
const { getDb } = await import('../server/db.ts');
const { recoveryRouter } = await import('../server/routes/recovery.ts');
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
app.use('/api/recovery', recoveryRouter);

beforeAll(() => {
  db = getDb();
  db.prepare(`INSERT INTO users (email, password_hash, name) VALUES ('t@example.com', 'x', 'Test')`).run();
  db.prepare(
    `INSERT INTO user_profile (user_id, goal, sex, age, height_cm, weight_kg, pal, calorie_target_kcal, protein_g, carbs_g, fat_g)
     VALUES (1, 'general', 'm', 30, 180, 80, 1.55, 2000, 150, 250, 70)`,
  ).run();
  server = app.listen(0);
  const addr = server.address();
  if (addr == null || typeof addr === 'string') throw new Error('kein Port');
  base = `http://127.0.0.1:${addr.port}`;
});

afterAll(() => {
  server.close();
  rmSync(dir, { recursive: true, force: true });
});

async function postBody(payload: Record<string, unknown>) {
  const res = await fetch(`${base}/api/recovery/body-metrics`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res;
}

describe('POST /api/recovery/body-metrics — Gewicht koppelt an Profil & Gewichtsverlauf', () => {
  it('gewicht_kg landet in weight_logs UND user_profile.weight_kg (Ziele neu gerechnet)', async () => {
    const res = await postBody({ gewicht_kg: 82.5 });
    expect(res.status).toBe(201);

    const wl = db.prepare('SELECT weight_kg FROM weight_logs WHERE user_id = 1 AND date = ?').get(todayISO()) as
      | { weight_kg: number }
      | undefined;
    expect(wl?.weight_kg).toBeCloseTo(82.5);

    const prof = db
      .prepare('SELECT weight_kg, calorie_target_kcal, protein_g FROM user_profile WHERE user_id = 1')
      .get() as { weight_kg: number; calorie_target_kcal: number; protein_g: number };
    expect(prof.weight_kg).toBeCloseTo(82.5);
    // applyWeightChange hat die Ziele neu berechnet (Seed-Werte 2000/150 dürfen nicht stehen bleiben)
    expect(prof.calorie_target_kcal).not.toBe(2000);
    expect(prof.protein_g).not.toBe(150);
  });

  it('Check-in ohne gewicht_kg legt keinen weight_logs-Eintrag an', async () => {
    const otherDay = '2000-01-01';
    const res = await postBody({ date: otherDay, schlaf_h: 8 });
    expect(res.status).toBe(201);
    const wl = db.prepare('SELECT weight_kg FROM weight_logs WHERE user_id = 1 AND date = ?').get(otherDay);
    expect(wl).toBeUndefined();
    // Profilgewicht bleibt vom Vortest erhalten
    const prof = db.prepare('SELECT weight_kg FROM user_profile WHERE user_id = 1').get() as { weight_kg: number };
    expect(prof.weight_kg).toBeCloseTo(82.5);
  });

  it('erneuter Check-in mit neuem Gewicht überschreibt weight_logs-Upsert (heute)', async () => {
    const res = await postBody({ gewicht_kg: 81.9 });
    expect(res.status).toBe(201);
    const rows = db.prepare('SELECT weight_kg FROM weight_logs WHERE user_id = 1 AND date = ?').all(todayISO()) as {
      weight_kg: number;
    }[];
    expect(rows.length).toBe(1);
    expect(rows[0]?.weight_kg).toBeCloseTo(81.9);
    const prof = db.prepare('SELECT weight_kg FROM user_profile WHERE user_id = 1').get() as { weight_kg: number };
    expect(prof.weight_kg).toBeCloseTo(81.9);
  });
});

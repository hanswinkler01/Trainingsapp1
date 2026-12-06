import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { getDb, ALL_EQUIPMENT } from '../db.ts';
import { generatePlan } from '../plan.ts';

/**
 * server/routes/equipment.ts — Equipment-Auswahl pro User.
 *
 * GET /api/equipment  — { all: string[], selected: string[] }
 * PUT /api/equipment  — { equipment: string[] } ersetzt die Auswahl (nicht leer, nur bekannte Typen)
 *
 * Die Auswahl filtert die Übungsliste (/api/workouts/today) und die
 * Alternativ-Vorschläge (/api/exercises/:id/alternatives).
 */

export const equipmentRouter = Router();

/** Ausgewählte Equipment-Typen des Users (leer = alle verfügbar). */
export function selectedEquipment(db: DatabaseSync, userId: number): string[] {
  const rows = db.prepare('SELECT equipment FROM user_equipment WHERE user_id = ? ORDER BY equipment').all(userId) as {
    equipment: string;
  }[];
  return rows.map((r) => r.equipment);
}

/** WHERE-Fragment + Parameter für "nur verfügbares Equipment" (leere Auswahl = alle). */
export function equipmentFilter(db: DatabaseSync, userId: number): { sql: string; params: string[] } {
  const sel = selectedEquipment(db, userId);
  if (sel.length === 0) return { sql: '', params: [] };
  return { sql: ` AND equipment IN (${sel.map(() => '?').join(',')})`, params: sel };
}

equipmentRouter.get('/', (req, res) => {
  res.json({ all: [...ALL_EQUIPMENT], selected: selectedEquipment(getDb(), req.userId as number) });
});

equipmentRouter.put('/', (req, res) => {
  const list = (req.body as Record<string, unknown> | undefined)?.equipment;
  if (
    !Array.isArray(list) ||
    list.length === 0 ||
    !list.every((e) => typeof e === 'string' && (ALL_EQUIPMENT as readonly string[]).includes(e)) ||
    new Set(list).size !== list.length
  ) {
    res.status(400).json({ error: `equipment: nicht-leeres Array aus eindeutigen Werten (${ALL_EQUIPMENT.join('|')})` });
    return;
  }
  const db = getDb();
  const userId = req.userId as number;
  db.prepare('DELETE FROM user_equipment WHERE user_id = ?').run(userId);
  const stmt = db.prepare('INSERT INTO user_equipment (user_id, equipment) VALUES (?, ?)');
  for (const eq of list as string[]) stmt.run(userId, eq);
  generatePlan(db, userId); // Plan an das verfügbare Equipment anpassen
  res.json({ all: [...ALL_EQUIPMENT], selected: selectedEquipment(db, userId) });
});

import { Router } from 'express';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { getDb, DB_PATH } from '../db.ts';
import { requireUser, requireDeveloper } from '../auth.ts';

/**
 * server/routes/system.ts — Backup-API
 *
 * backupRouter (geschützt + nur Developer): GET /api/backup — fitness.db als Download
 *   (VACUUM INTO -> konsistente Einzeldatei inkl. WAL-Inhalt).
 *   Nur für in DEVELOPER_EMAIL hinterlegte E-Mails: die DB enthält ALLE Nutzerdaten,
 *   deshalb darf sie nicht an beliebige registrierte Freunde gehen.
 */

export const backupRouter = Router();

backupRouter.get('/', requireUser, requireDeveloper, (_req, res) => {
  // Snapshot inkl. WAL: VACUUM INTO schreibt eine konsistente Einzeldatei
  const dir = mkdtempSync(path.join(tmpdir(), 'fitness-backup-'));
  const tmp = path.join(dir, 'fitness.db');
  try {
    getDb().exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
    const stamp = new Date().toISOString().slice(0, 10);
    res.download(tmp, `fitness-backup-${stamp}.db`, (err) => {
      rmSync(dir, { recursive: true, force: true });
      if (err) console.error('Backup-Download abgebrochen:', err);
    });
  } catch (err) {
    rmSync(dir, { recursive: true, force: true });
    console.error('Backup fehlgeschlagen:', err);
    res.status(500).json({ error: 'Backup fehlgeschlagen', db: DB_PATH });
  }
});

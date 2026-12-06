import { Router } from 'express';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { getDb, DB_PATH } from '../db.ts';
import { AUTH_REQUIRED, isAuthenticated, checkPassword, sessionCookieHeader, clearCookieHeader, isLoginBlocked, registerFailedLogin, clearFailedLogins, requireAuth } from '../auth.ts';

/**
 * server/routes/system.ts — System-API
 *
 * systemRouter (öffentlich):  GET /api/auth, POST /api/login, POST /api/logout
 * backupRouter (geschützt):   GET /api/backup — fitness.db als Download
 *                             (VACUUM INTO -> konsistente Einzeldatei inkl. WAL-Inhalt)
 */

export const systemRouter = Router();

systemRouter.get('/auth', (req, res) => {
  res.json({ required: AUTH_REQUIRED, authenticated: isAuthenticated(req) });
});

systemRouter.post('/login', (req, res) => {
  const ip = req.ip ?? 'unknown';
  if (!AUTH_REQUIRED) {
    res.json({ ok: true, note: 'Auth deaktiviert (APP_PASSWORD nicht gesetzt)' });
    return;
  }
  if (isLoginBlocked(ip)) {
    res.status(429).json({ error: 'Zu viele Fehlversuche — 15 Minuten gesperrt.' });
    return;
  }
  const password = String((req.body as Record<string, unknown> | undefined)?.password ?? '');
  if (checkPassword(password)) {
    clearFailedLogins(ip);
    res.setHeader('Set-Cookie', sessionCookieHeader(req));
    res.json({ ok: true });
    return;
  }
  registerFailedLogin(ip);
  res.status(401).json({ error: 'Falsches Passwort' });
});

systemRouter.post('/logout', (_req, res) => {
  res.setHeader('Set-Cookie', clearCookieHeader());
  res.json({ ok: true });
});

export const backupRouter = Router();

// Geschützt: nur mit gültiger Session darf die Datenbank heruntergeladen werden
backupRouter.get('/', requireAuth, (_req, res) => {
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

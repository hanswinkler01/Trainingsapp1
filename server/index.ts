import express from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDb, listTables, DB_PATH } from './db.ts';
import { AUTH_REQUIRED, requireAuth } from './auth.ts';
import { systemRouter, backupRouter } from './routes/system.ts';
import { profileRouter } from './routes/profile.ts';
import { exercisesRouter } from './routes/exercises.ts';
import { workoutsRouter } from './routes/workouts.ts';
import { nutritionRouter } from './routes/nutrition.ts';
import { scheduleRouter } from './routes/schedule.ts';

/**
 * server/index.ts — Entry der Fitness-App (Express + SQLite).
 *
 * Start lokal:   npm run server          (API auf :3001, Vite-Proxy in dev)
 * Start prod:    NODE_ENV=production node server/index.ts  (API + statisches dist/ auf PORT)
 *
 * - Auth: APP_PASSWORD gesetzt -> /api (außer auth/login/health) verlangt Session-Cookie.
 * - Prod: werden die gebauten Dateien aus dist/ ausgeliefert (SPA-Fallback auf index.html).
 * - DB: fitness.db (Pfad via FITNESS_DB, z. B. /data/fitness.db im Docker-Volume).
 */

const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SERVER_DIR, '..');
const DIST_DIR = path.join(PROJECT_ROOT, 'dist');
const PORT = Number(process.env.PORT ?? 3001);

const app = express();
app.use(express.json());

// Health-Check (offen, z. B. für Caddy/Docker): API lebt + DB erreichbar + Schema da
app.get('/api/health', (_req, res) => {
  const db = getDb();
  res.json({
    ok: true,
    authRequired: AUTH_REQUIRED,
    db: DB_PATH,
    tables: listTables(db),
    exercises: (db.prepare('SELECT COUNT(*) AS n FROM exercises').get() as { n: number }).n,
  });
});

// Öffentliche System-Routen: Auth-Status, Login, Logout
app.use('/api', systemRouter);
// Backup: geschützt, Download der fitness.db
app.use('/api/backup', backupRouter);
// Alle übrigen API-Routen verlangen eine gültige Session (wenn APP_PASSWORD gesetzt)
app.use('/api', requireAuth);
app.use('/api/profile', profileRouter);
app.use('/api/exercises', exercisesRouter);
app.use('/api/workouts', workoutsRouter);
app.use('/api/nutrition', nutritionRouter);
app.use('/api/schedule', scheduleRouter);

// Production: statisches Frontend aus dist/ + SPA-Fallback (alles Nicht-API -> index.html)
const serveFrontend = process.env.NODE_ENV === 'production' && existsSync(path.join(DIST_DIR, 'index.html'));
if (serveFrontend) {
  app.use(express.static(DIST_DIR));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`Fitness-App läuft auf http://localhost:${PORT} (DB: ${DB_PATH})`);
  console.log(`Frontend: ${serveFrontend ? 'dist/ (prod)' : 'nicht gebaut — Dev-Modus, nur API'}`);
  console.log(`Auth: ${AUTH_REQUIRED ? 'aktiv (APP_PASSWORD gesetzt)' : 'DEAKTIVIERT — APP_PASSWORD nicht gesetzt!'}`);
});

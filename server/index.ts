import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { getDb, listTables, DB_PATH } from './db.ts';
import { requireUser } from './auth.ts';
import { authRouter } from './routes/auth.ts';
import { backupRouter } from './routes/system.ts';
import { profileRouter } from './routes/profile.ts';
import { exercisesRouter } from './routes/exercises.ts';
import { workoutsRouter } from './routes/workouts.ts';
import { nutritionRouter } from './routes/nutrition.ts';
import { scheduleRouter } from './routes/schedule.ts';
import { weightRouter } from './routes/weight.ts';
import { equipmentRouter } from './routes/equipment.ts';
import { recoveryRouter } from './routes/recovery.ts';

/**
 * server/index.ts — Entry der Fitness-App (Express + SQLite).
 *
 * Start lokal:   npm run server          (API auf :3001, Vite-Proxy in dev)
 * Start prod:    NODE_ENV=production node server/index.ts  (API + statisches dist/ auf PORT)
 *
 * - Auth: Multi-User wie in der Meal-Prep-App — POST /api/auth/register + /login (E-Mail +
 *   Passwort, bcrypt), JWT als Bearer-Token (JWT_SECRET aus der Umgebung, 30 Tage).
 *   Alle übrigen /api-Routen verlangen requireUser (gültiges Bearer-JWT); Daten sind
 *   strikt pro User getrennt (user_id in allen Tabellen, ON DELETE CASCADE).
 * - Prod: werden die gebauten Dateien aus dist/ ausgeliefert (SPA-Fallback auf index.html).
 * - DB: fitness.db (Pfad via FITNESS_DB, z. B. /data/fitness.db im Docker-Volume).
 */

const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SERVER_DIR, '..');
const DIST_DIR = path.join(PROJECT_ROOT, 'dist');
const PORT = Number(process.env.PORT ?? 3001);

const app = express();

// --- Sicherheit: Header (CSP, X-Frame-Options, HSTS etc.) — wie in der Meal-Prep-App ---
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        // styleSrc ohne 'unsafe-inline': keine Inline-Styles/<style>-Tags mehr nötig —
        // CSS kommt als Datei (Vite-Build), Fortschrittsbalken sind native <progress>-Elemente.
        // fonts.googleapis.com erlauben (Schrift-Stylesheet in index.html)
        styleSrc: ["'self'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:'],
        // Open Food Facts (Produktsuche im Ernährungs-Tab) erlauben — sonst blockiert CSP den fetch in prod.
        // + Prod-Host: die Capacitor-APK ruft /api als Cross-Origin gegen das Prod-Backend
        // (im WebView gibt es nur statische Dateien, kein /api)
        connectSrc: ["'self'", 'https://world.openfoodfacts.org', 'https://fitness.einfach-vorgekocht.de'],
        manifestSrc: ["'self'"],
        workerSrc: ["'self'", 'blob:'], // Service Worker der PWA
        frameAncestors: ["'self'"],
      },
    },
  }),
);

// --- CORS: nur eigene Origins + Dev-Server + Cloudflare-Tunnel-Domains ---
const host = os.hostname().toLowerCase();
const allowedOrigins = new Set([
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  `http://${host}:5173`,
  `http://${host}.local:5173`,
  `http://${host}.fritz.box:5173`,
  // Capacitor-APK: WebView-Origins (androidScheme 'https' -> https://localhost)
  'https://localhost',
  'capacitor://localhost',
  ...(process.env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
]);
// Same-Origin-Anfragen immer erlauben: wenn der Origin-Host zum Host-Header passt
// (hinter Caddy der tatsächlich angesprochene Host, z. B. https://fitness.einfach-vorgekocht.de),
// wird der Origin-Header neutralisiert — die cors-Allowlist unten sieht dann keinen Origin
// und erlaubt die Anfrage. Sonst würde jeder POST aus der eigenen App mit 500 abgelehnt.
app.use((req, _res, next) => {
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (origin && host) {
    try {
      if (new URL(origin).host === host) delete req.headers.origin;
    } catch {
      // ungültiger Origin bleibt stehen und wird von cors abgelehnt
    }
  }
  next();
});
app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin) return cb(null, true); // kein Origin-Header (curl, native Apps, same-origin s. o.)
      let hostname = '';
      try {
        hostname = new URL(origin).hostname;
      } catch {
        return cb(new Error('Ungültiger Origin'), false);
      }
      const ok = allowedOrigins.has(origin) || hostname.endsWith('.trycloudflare.com');
      if (!ok) return cb(new Error('Origin nicht erlaubt'), false);
      cb(null, true);
    },
  }),
);

// --- Rate-Limit: Brute-Force auf Login/Register bremsen ---
// Nur lokale Proxies (cloudflared, vite preview) sind vertrauenswürdig,
// damit rate-limit die echte Client-IP aus X-Forwarded-For nutzt
app.set('trust proxy', 'loopback');
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Zu viele Versuche — bitte in 15 Minuten erneut versuchen' },
});
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);

app.use(express.json({ limit: '256kb' }));

// Health-Check (offen, z. B. für Caddy/Docker): API lebt + DB erreichbar + Schema da
app.get('/api/health', (_req, res) => {
  const db = getDb();
  res.json({
    ok: true,
    db: DB_PATH,
    tables: listTables(db),
    exercises: (db.prepare('SELECT COUNT(*) AS n FROM exercises').get() as { n: number }).n,
    users: (db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n,
  });
});

// Öffentliche Auth-Routen: Register + Login (rate-limited), alle übrigen /api/auth/* geschützt
app.use('/api/auth', authRouter);

// Alle übrigen API-Routen verlangen ein gültiges Bearer-JWT (Multi-User-Session)
app.use('/api', requireUser);
app.use('/api/backup', backupRouter);
app.use('/api/profile', profileRouter);
app.use('/api/exercises', exercisesRouter);
app.use('/api/workouts', workoutsRouter);
app.use('/api/nutrition', nutritionRouter);
app.use('/api/schedule', scheduleRouter);
app.use('/api/weight', weightRouter);
app.use('/api/equipment', equipmentRouter);
app.use('/api/recovery', recoveryRouter);

// Production: statisches Frontend aus dist/ + SPA-Fallback (alles Nicht-API -> index.html)
// WICHTIG: vor dem 404-Handler registrieren, sonst greift der Fallback nicht.
const serveFrontend = process.env.NODE_ENV === 'production' && existsSync(path.join(DIST_DIR, 'index.html'));
if (serveFrontend) {
  app.use(express.static(DIST_DIR));
  // Express 5: '*' ist kein gültiges Muster mehr -> '/*splat'; sendFile braucht explizit root
  app.get('/*splat', (_req, res) => {
    res.sendFile('index.html', { root: DIST_DIR });
  });
}

app.use((_req, res) => {
  res.status(404).json({ error: 'Route nicht gefunden' });
});

// Zentraler Error-Handler (z. B. JSON-Parse-Fehler, unerwartete Fehler)
// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  res.status(500).json({ error: 'Interner Server-Fehler' });
});

app.listen(PORT, () => {
  console.log(`Fitness-App läuft auf http://localhost:${PORT} (DB: ${DB_PATH})`);
  console.log(`Frontend: ${serveFrontend ? 'dist/ (prod)' : 'nicht gebaut — Dev-Modus, nur API'}`);
  console.log(`Auth: Multi-User (JWT, JWT_SECRET ${process.env.JWT_SECRET ? 'gesetzt' : 'EPHEMERAL (dev) — in Produktion Pflicht!'})`);
});

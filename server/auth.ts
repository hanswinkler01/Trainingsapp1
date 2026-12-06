import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { getDb } from './db.ts';

/**
 * server/auth.ts — Multi-User-Login wie in der Meal-Prep-App.
 *
 * - Nutzer registrieren sich mit E-Mail + Passwort (bcrypt-Hash in der Tabelle `users`).
 * - Login liefert ein JWT (Bearer-Token, 30 Tage gültig, Secret aus JWT_SECRET).
 *   Das Frontend legt das Token in localStorage ab und schickt es als
 *   `Authorization: Bearer <token>` — keine Cookies nötig.
 * - requireUser: Middleware für alle geschützten /api-Routen, setzt req.userId.
 * - DEVELOPER_EMAIL (kommagetrennt, server-seitige .env):developer-only Features
 *   (z. B. kompletter DB-Backup-Download) und isDeveloper-Flag am User-Objekt.
 * - JWT_SECRET fehlt: in Produktion (NODE_ENV=production) wird hart gefailed,
 *   lokal/dev wird ein ephemerales Secret erzeugt (Sessions ungültig nach Neustart).
 */

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      userId?: number;
    }
  }
}

let ephemeralSecret: string | null = null;

/** JWT-Secret aus der Umgebung; dev ohne Secret -> ephemerales Secret mit Warnung. */
export function jwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET fehlt (in Produktion Pflicht — siehe .env.example)');
  }
  if (!ephemeralSecret) {
    ephemeralSecret = crypto.randomBytes(32).toString('hex');
    console.warn('WARNUNG: JWT_SECRET nicht gesetzt — ephemerales Secret erzeugt (nur Dev, Sessions ungültig nach Neustart)');
  }
  return ephemeralSecret;
}

/** Signiert ein Session-JWT für einen User (30 Tage gültig). */
export function signToken(userId: number): string {
  return jwt.sign({ sub: userId }, jwtSecret(), { expiresIn: '30d' });
}

/** Verifiziert ein Bearer-Token und liefert die userId (wirft bei ungültig). */
export function verifyToken(token: string): number {
  const payload = jwt.verify(token, jwtSecret()) as unknown as { sub: string | number };
  return Number(payload.sub);
}

/** Express-Middleware: verlangt gültiges Bearer-JWT, setzt req.userId. */
export function requireUser(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Nicht angemeldet' });
    return;
  }
  try {
    req.userId = verifyToken(header.slice('Bearer '.length));
    next();
  } catch {
    res.status(401).json({ error: 'Token ungültig oder abgelaufen' });
  }
}

/** Entwickler-Modus: nur für in DEVELOPER_EMAIL (kommagetrennt) hinterlegte E-Mails. */
export function isDeveloperEmail(email: string): boolean {
  const list = (process.env.DEVELOPER_EMAIL ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(email.toLowerCase());
}

/** Middleware: nur Developer (DEVELOPER_EMAIL) — z. B. für den DB-Backup-Download. */
export function requireDeveloper(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  let email = '';
  try {
    const userId = header?.startsWith('Bearer ') ? verifyToken(header.slice('Bearer '.length)) : null;
    if (userId == null) throw new Error('no token');
    // E-Mail zum Token nachschlagen
    const row = getDb().prepare('SELECT email FROM users WHERE id = ?').get(userId) as { email: string } | undefined;
    email = row?.email ?? '';
  } catch {
    res.status(401).json({ error: 'Nicht angemeldet' });
    return;
  }
  if (!isDeveloperEmail(email)) {
    res.status(403).json({ error: 'Nur für Entwicklerzugang freigeschaltet' });
    return;
  }
  next();
}

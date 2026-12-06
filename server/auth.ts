import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';

/**
 * server/auth.ts — Einzel-Login per Passwort aus Umgebungsvariable APP_PASSWORD.
 *
 * - Ist APP_PASSWORD gesetzt, ist die gesamte API (und damit die App-Daten) geschützt.
 * - Ist sie leer (lokale Entwicklung), ist die Auth deaktiviert (Log-Hinweis).
 * - Session: stateless HMAC-Token als Cookie `fitness_session`
 *   (HttpOnly, SameSite=Lax, Secure wenn hinter Caddy/HTTPS, 30 Tage gültig).
 *   Das Token wird aus APP_PASSWORD abgeleitet (HMAC-SHA256) und per
 *   timing-sicherem Vergleich geprüft — kein Session-Speicher nötig.
 * - Login-Rate-Limit: nach 5 fehlgeschlagenen Versuchen pro IP 15 Minuten Sperre.
 */

export const APP_PASSWORD = process.env.APP_PASSWORD ?? '';
export const AUTH_REQUIRED = APP_PASSWORD.length > 0;

const COOKIE_NAME = 'fitness_session';
const SESSION_MAX_AGE_S = 30 * 24 * 60 * 60; // 30 Tage
const LOGIN_WINDOW_S = 15 * 60; // Sperrfenster
const LOGIN_MAX_ATTEMPTS = 5;

/** Aus dem Passwort abgeleitetes Session-Token (HMAC-SHA256, hex). */
function expectedToken(): string {
  return crypto.createHmac('sha256', APP_PASSWORD).update('traningsapp-session-v1').digest('hex');
}

/** Passwort-Vergleich ohne Timing-Leck. */
export function checkPassword(candidate: string): boolean {
  if (!AUTH_REQUIRED) return true;
  const a = Buffer.from(String(candidate));
  const b = Buffer.from(APP_PASSWORD);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Prüft das Session-Cookie der Anfrage. */
export function isAuthenticated(req: Request): boolean {
  if (!AUTH_REQUIRED) return true;
  const m = new RegExp(`${COOKIE_NAME}=([a-f0-9]{64})`).exec(req.headers.cookie ?? '');
  if (!m) return false;
  const a = Buffer.from(m[1] ?? '');
  const b = Buffer.from(expectedToken());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Set-Cookie-Header für eine erfolgreiche Anmeldung. */
export function sessionCookieHeader(req: Request): string {
  const secure = req.secure || req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  return `${COOKIE_NAME}=${expectedToken()}; HttpOnly; SameSite=Lax${secure}; Path=/; Max-Age=${SESSION_MAX_AGE_S}`;
}

/** Cookie zum Abmelden. */
export function clearCookieHeader(): string {
  return `${COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`;
}

// --- Rate-Limit (In-Memory, pro IP) ---
const attempts = new Map<string, { count: number; lockedUntil: number }>();

function loginBlocked(ip: string): boolean {
  const entry = attempts.get(ip);
  if (!entry) return false;
  if (entry.lockedUntil > Date.now()) return true;
  // Nur abgelaufene Sperren aufräumen — sonst würde der Zähler nie akkumulieren
  if (entry.lockedUntil > 0) attempts.delete(ip);
  return false;
}

export function registerFailedLogin(ip: string): void {
  const entry = attempts.get(ip) ?? { count: 0, lockedUntil: 0 };
  entry.count += 1;
  if (entry.count >= LOGIN_MAX_ATTEMPTS) entry.lockedUntil = Date.now() + LOGIN_WINDOW_S * 1000;
  attempts.set(ip, entry);
}

export function isLoginBlocked(ip: string): boolean {
  return loginBlocked(ip);
}

export function clearFailedLogins(ip: string): void {
  attempts.delete(ip);
}

/** Express-Middleware: verlangt gültige Session für /api/* (außer Login/Auth/Health). */
export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!AUTH_REQUIRED || isAuthenticated(req)) {
    next();
    return;
  }
  res.status(401).json({ error: 'Nicht angemeldet' });
}

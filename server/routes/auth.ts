import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { getDb, assignLegacyData, ensureTrainingDays, ensureEquipment } from '../db.ts';
import { ensurePlan } from '../plan.ts';
import { signToken, requireUser, isDeveloperEmail } from '../auth.ts';

/**
 * server/routes/auth.ts — Auth-API (Struktur wie in der Meal-Prep-App).
 *
 *   POST   /api/auth/register   { name, email, password, consent: true } -> { token, user }  (201)
 *                                  (consent Pflicht: Datenschutzerklärung bestätigt, DSGVO)
 *   POST   /api/auth/login      { email, password }      -> { token, user }
 *   GET    /api/auth/me                              -> { user }   (geschützt)
 *   PUT    /api/auth/me         { name? }            -> { user }   (geschützt)
 *   DELETE /api/auth/me                              -> 204        (geschützt, DSGVO-Löschung:
 *                                  ON DELETE CASCADE entfernt alle Daten des Users)
 *
 * Passwörter liegen nur als bcrypt-Hash in der DB. Rate-Limit für login/register
 * liegt in server/index.ts (express-rate-limit auf genau diesen beiden Routen).
 */

export const authRouter = Router();

interface UserRow {
  id: number;
  email: string;
  password_hash: string;
  name: string;
  created_at: string;
}

function publicUser(user: UserRow) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    isDeveloper: isDeveloperEmail(user.email),
    createdAt: user.created_at,
  };
}

function findUserByEmail(email: string): UserRow | undefined {
  return getDb().prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase()) as unknown as UserRow | undefined;
}

authRouter.post('/register', async (req, res, next) => {
  try {
    const { email, password, name, consent } = (req.body ?? {}) as Record<string, unknown>;
    if (!email || !password || !name) {
      res.status(400).json({ error: 'name, email und password sind Pflichtfelder' });
      return;
    }
    // DSGVO: Registrierung nur mit bestätigter Datenschutzerklärung (Checkbox im Frontend)
    if (consent !== true) {
      res.status(400).json({ error: 'consent fehlt — bitte Datenschutzerklärung bestätigen' });
      return;
    }
    if (typeof password !== 'string' || password.length < 8) {
      res.status(400).json({ error: 'Passwort muss mindestens 8 Zeichen haben' });
      return;
    }
    if (password.length > 72) {
      res.status(400).json({ error: 'Passwort darf höchstens 72 Zeichen haben (bcrypt-Limit)' });
      return;
    }
    const emailStr = String(email).trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailStr)) {
      res.status(400).json({ error: 'email ist keine gültige E-Mail-Adresse' });
      return;
    }
    if (findUserByEmail(emailStr)) {
      res.status(409).json({ error: 'Diese E-Mail ist bereits registriert' });
      return;
    }
    const passwordHash = await bcrypt.hash(String(password), 10);
    const info = getDb()
      .prepare('INSERT INTO users (email, password_hash, name) VALUES (?, ?, ?)')
      .run(emailStr.toLowerCase(), passwordHash, String(name).trim());
    const user = getDb().prepare('SELECT * FROM users WHERE id = ?').get(Number(info.lastInsertRowid)) as unknown as UserRow;
    // Legacy-Daten (Single-User-Altbestand) dem ersten User zuordnen + Defaults (Trainingstage, Equipment)
    assignLegacyData(getDb());
    ensureTrainingDays(getDb(), user.id);
    ensureEquipment(getDb(), user.id);
    ensurePlan(getDb(), user.id);
    res.status(201).json({ token: signToken(user.id), user: publicUser(user) });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', async (req, res, next) => {
  try {
    const { email, password } = (req.body ?? {}) as Record<string, unknown>;
    if (!email || !password) {
      res.status(400).json({ error: 'email und password sind Pflichtfelder' });
      return;
    }
    const user = findUserByEmail(String(email));
    if (!user || !(await bcrypt.compare(String(password), user.password_hash))) {
      res.status(401).json({ error: 'E-Mail oder Passwort falsch' });
      return;
    }
    res.json({ token: signToken(user.id), user: publicUser(user) });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireUser, (req, res, next) => {
  try {
    const user = getDb().prepare('SELECT * FROM users WHERE id = ?').get(req.userId as number) as unknown as UserRow | undefined;
    if (!user) {
      res.status(404).json({ error: 'User nicht gefunden' });
      return;
    }
    res.json({ user: publicUser(user) });
  } catch (err) {
    next(err);
  }
});

authRouter.put('/me', requireUser, (req, res, next) => {
  try {
    const { name } = (req.body ?? {}) as Record<string, unknown>;
    if (name != null && (typeof name !== 'string' || name.trim().length === 0)) {
      res.status(400).json({ error: 'name muss ein nicht-leerer String sein' });
      return;
    }
    if (name != null) {
      getDb().prepare('UPDATE users SET name = ? WHERE id = ?').run(String(name).trim(), req.userId as number);
    }
    const user = getDb().prepare('SELECT * FROM users WHERE id = ?').get(req.userId as number) as unknown as UserRow | undefined;
    if (!user) {
      res.status(404).json({ error: 'User nicht gefunden' });
      return;
    }
    res.json({ user: publicUser(user) });
  } catch (err) {
    next(err);
  }
});

// Account löschen (DSGVO: Recht auf Löschung) — CASCADE löscht alle Nutzerdaten
authRouter.delete('/me', requireUser, (req, res, next) => {
  try {
    const info = getDb().prepare('DELETE FROM users WHERE id = ?').run(req.userId as number);
    if (Number(info.changes) === 0) {
      res.status(404).json({ error: 'User nicht gefunden' });
      return;
    }
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

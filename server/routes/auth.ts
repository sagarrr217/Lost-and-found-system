import crypto from 'node:crypto';
import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import {
  isCollegeDomainEmail,
  loadUserById,
  RateLimiter,
  requireAuth,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from '../auth.js';
import { hashPassword, verifyPassword } from '../db.js';
import {
  forgotPasswordSchema,
  loginSchema,
  profileUpdateSchema,
  resetPasswordSchema,
  signupSchema,
} from '../validators.js';
import { zodErrorMessage } from '../helpers.js';

export function createAuthRouter(db: DatabaseSync, rateLimiter: RateLimiter): Router {
  const router = Router();
  const authLimit = rateLimiter.middleware(25, 60_000, 'auth');

  const setSessionCookie = (req: Parameters<Router['post']>[1] extends never ? never : any, res: Parameters<Router['post']>[1] extends never ? never : any, userId: string) => {
    const token = signSessionToken(userId);
    const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
    res.cookie(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isHttps,
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
    });
  };

  router.get('/me', (req, res) => {
    if (!req.user) {
      return res.json({ user: null });
    }
    return res.json({ user: req.user });
  });

  router.post('/signup', authLimit, (req, res) => {
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: zodErrorMessage(parsed.error) });
    }

    const { email, password, full_name, department, year_or_role, role } = parsed.data;
    const strictCampus = process.env.STRICT_CAMPUS_DOMAIN === 'true';
    const isCollege = isCollegeDomainEmail(email);

    if (strictCampus && !isCollege) {
      return res.status(400).json({
        error: 'Please register using your official college email address (.edu, .ac.in, or campus domain).',
      });
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: string } | undefined;
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const id = `usr-${crypto.randomUUID()}`;
    const passwordHash = hashPassword(password);
    const nowIso = new Date().toISOString();

    db.prepare(
      `INSERT INTO users (id, email, password_hash, full_name, department, year_or_role, role, is_verified, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, email, passwordHash, full_name, department, year_or_role, role, isCollege ? 1 : 0, nowIso, nowIso);

    db.prepare(`INSERT INTO notification_preferences (user_id, updated_at) VALUES (?, ?)`).run(id, nowIso);

    setSessionCookie(req, res, id);
    const user = loadUserById(db, id);
    return res.status(201).json({
      user,
      college_domain_verified: isCollege,
    });
  });

  router.post('/login', authLimit, (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: zodErrorMessage(parsed.error) });
    }

    const { email, password } = parsed.data;
    const row = db
      .prepare('SELECT id, password_hash, is_suspended, suspension_reason FROM users WHERE email = ?')
      .get(email) as
      | { id: string; password_hash: string; is_suspended: number; suspension_reason: string | null }
      | undefined;

    if (!row || !verifyPassword(password, row.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    if (row.is_suspended) {
      return res.status(403).json({
        error: `This account has been suspended${row.suspension_reason ? `: ${row.suspension_reason}` : '.'}`,
      });
    }

    setSessionCookie(req, res, row.id);
    const user = loadUserById(db, row.id);
    return res.json({ user });
  });

  router.post('/logout', (_req, res) => {
    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    return res.json({ success: true });
  });

  router.post('/forgot-password', authLimit, (req, res) => {
    const parsed = forgotPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: zodErrorMessage(parsed.error) });
    }

    const user = db.prepare('SELECT id, email FROM users WHERE email = ?').get(parsed.data.email) as
      | { id: string; email: string }
      | undefined;

    let previewResetToken: string | null = null;
    if (user) {
      const rawToken = crypto.randomBytes(24).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      const expiresAt = new Date(Date.now() + 30 * 60_000).toISOString();

      db.prepare(`INSERT INTO password_resets (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)`).run(
        `rst-${crypto.randomUUID()}`,
        user.id,
        tokenHash,
        expiresAt
      );

      if (process.env.NODE_ENV !== 'production') {
        previewResetToken = rawToken;
      }
    }

    return res.json({
      success: true,
      message: 'If an account matches that email, a password reset link has been generated.',
      preview_reset_token: previewResetToken,
    });
  });

  router.post('/reset-password', authLimit, (req, res) => {
    const parsed = resetPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: zodErrorMessage(parsed.error) });
    }

    const tokenHash = crypto.createHash('sha256').update(parsed.data.token).digest('hex');
    const resetRow = db
      .prepare('SELECT id, user_id, expires_at, used_at FROM password_resets WHERE token_hash = ?')
      .get(tokenHash) as
      | { id: string; user_id: string; expires_at: string; used_at: string | null }
      | undefined;

    if (!resetRow || resetRow.used_at || new Date(resetRow.expires_at).getTime() < Date.now()) {
      return res.status(400).json({ error: 'This password reset link is invalid or has expired.' });
    }

    const newHash = hashPassword(parsed.data.password);
    const nowIso = new Date().toISOString();
    db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(newHash, nowIso, resetRow.user_id);
    db.prepare('UPDATE password_resets SET used_at = ? WHERE id = ?').run(nowIso, resetRow.id);

    return res.json({ success: true, message: 'Password updated successfully. You can now sign in.' });
  });

  router.patch('/profile', requireAuth, (req, res) => {
    const parsed = profileUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: zodErrorMessage(parsed.error) });
    }

    const nowIso = new Date().toISOString();
    const { full_name, department, year_or_role, avatar_url } = parsed.data;
    db.prepare(
      `UPDATE users SET full_name = ?, department = ?, year_or_role = ?, avatar_url = COALESCE(?, avatar_url), updated_at = ? WHERE id = ?`
    ).run(full_name, department, year_or_role, avatar_url === undefined ? null : avatar_url, nowIso, req.user!.id);

    if (avatar_url === null) {
      db.prepare('UPDATE users SET avatar_url = NULL WHERE id = ?').run(req.user!.id);
    }

    return res.json({ user: loadUserById(db, req.user!.id) });
  });

  return router;
}

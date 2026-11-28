import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';

export const SESSION_COOKIE_NAME = 'campus_lf_session';

const DEV_EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  return process.env.SESSION_SECRET || DEV_EPHEMERAL_SECRET;
}

export interface SessionPayload {
  uid: string;
  exp: number;
}

export function signSessionToken(userId: string, ttlMs = 7 * 24 * 60 * 60 * 1000): string {
  const payload: SessionPayload = { uid: userId, exp: Date.now() + ttlMs };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string | undefined): SessionPayload | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.uid || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export interface AuthedUser {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
  department: string;
  year_or_role: string;
  role: 'student' | 'faculty' | 'staff' | 'moderator' | 'admin';
  is_verified: boolean;
  is_suspended: boolean;
  suspension_reason: string | null;
  admin_role: 'admin' | 'moderator' | null;
  created_at: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthedUser | null;
    }
  }
}

export function loadUserById(db: DatabaseSync, userId: string): AuthedUser | null {
  const row = db
    .prepare(
      `SELECT u.id, u.email, u.full_name, u.avatar_url, u.department, u.year_or_role,
              u.role, u.is_verified, u.is_suspended, u.suspension_reason, u.created_at,
              ar.role as admin_role
       FROM users u
       LEFT JOIN admin_roles ar ON ar.user_id = u.id
       WHERE u.id = ?`
    )
    .get(userId) as
    | {
        id: string;
        email: string;
        full_name: string;
        avatar_url: string | null;
        department: string;
        year_or_role: string;
        role: AuthedUser['role'];
        is_verified: number;
        is_suspended: number;
        suspension_reason: string | null;
        created_at: string;
        admin_role: 'admin' | 'moderator' | null;
      }
    | undefined;

  if (!row) return null;

  return {
    id: row.id,
    email: row.email,
    full_name: row.full_name,
    avatar_url: row.avatar_url,
    department: row.department,
    year_or_role: row.year_or_role,
    role: row.role,
    is_verified: Boolean(row.is_verified),
    is_suspended: Boolean(row.is_suspended),
    suspension_reason: row.suspension_reason,
    admin_role: row.admin_role ?? (row.role === 'admin' || row.role === 'moderator' ? row.role : null),
    created_at: row.created_at,
  };
}

export function attachAuth(db: DatabaseSync) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const token = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const payload = verifySessionToken(token);
    if (!payload) {
      req.user = null;
      return next();
    }
    const user = loadUserById(db, payload.uid);
    req.user = user;
    return next();
  };
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required. Please sign in to continue.' });
  }
  if (req.user.is_suspended) {
    return res.status(403).json({
      error: `Account suspended${req.user.suspension_reason ? `: ${req.user.suspension_reason}` : '.'}`,
    });
  }
  return next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  if (req.user.is_suspended) {
    return res.status(403).json({ error: 'Account is suspended.' });
  }
  if (!req.user.admin_role && req.user.role !== 'admin' && req.user.role !== 'moderator') {
    return res.status(403).json({ error: 'Forbidden: Administrator or moderator privileges required.' });
  }
  return next();
}

export function isCollegeDomainEmail(email: string): boolean {
  const domain = email.trim().toLowerCase().split('@')[1] || '';
  if (!domain) return false;
  const configured = (process.env.ALLOWED_EMAIL_DOMAINS || 'edu,ac.in,edu.in,crestview.edu')
    .split(',')
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);

  return configured.some((suffix) => domain === suffix || domain.endsWith(`.${suffix}`));
}

export class RateLimiter {
  private buckets = new Map<string, number[]>();

  middleware(maxRequests: number, windowMs: number, keyPrefix: string) {
    return (req: Request, res: Response, next: NextFunction) => {
      if (process.env.NODE_ENV === 'test' && process.env.ENABLE_TEST_RATE_LIMIT !== 'true') {
        return next();
      }
      const identity = req.user?.id || req.ip || 'anonymous';
      const key = `${keyPrefix}:${identity}`;
      const now = Date.now();
      const hits = (this.buckets.get(key) || []).filter((t) => now - t < windowMs);
      if (hits.length >= maxRequests) {
        return res.status(429).json({
          error: 'Too many requests. Please wait a moment before trying again.',
        });
      }
      hits.push(now);
      this.buckets.set(key, hits);
      return next();
    };
  }
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    result[key] = val;
  }
  return result;
}

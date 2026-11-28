import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { ZodError } from 'zod';
import type { RealtimeHub } from './realtime.js';
import type { AuthedUser } from './auth.js';

export function param(v: string | string[] | undefined): string {
  return Array.isArray(v) ? String(v[0] ?? '') : String(v ?? '');
}

export function sqlVal(v: unknown): string | number | null {
  if (v === undefined || v === null) return null;
  if (typeof v === 'number' || typeof v === 'string') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  return String(v);
}

export function zodErrorMessage(err: ZodError): string {
  return err.issues.map((i) => i.message).join('; ') || 'Invalid input provided.';
}

export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function isViewerAdmin(user: AuthedUser | null | undefined): boolean {
  if (!user) return false;
  return user.admin_role === 'admin' || user.admin_role === 'moderator' || user.role === 'admin' || user.role === 'moderator';
}

export function getPublicProfileById(db: DatabaseSync, userId: string) {
  const row = db
    .prepare(
      `SELECT id, full_name, avatar_url, department, year_or_role, role, is_verified, is_suspended, created_at
       FROM users WHERE id = ?`
    )
    .get(userId) as
    | {
        id: string;
        full_name: string;
        avatar_url: string | null;
        department: string;
        year_or_role: string;
        role: string;
        is_verified: number;
        is_suspended: number;
        created_at: string;
      }
    | undefined;

  if (!row) {
    return {
      id: userId,
      full_name: 'Campus Member',
      avatar_url: null,
      department: 'University',
      year_or_role: 'Member',
      role: 'student',
      is_verified: false,
    };
  }

  return {
    id: row.id,
    full_name: row.full_name,
    avatar_url: row.avatar_url,
    department: row.department,
    year_or_role: row.year_or_role,
    role: row.role,
    is_verified: Boolean(row.is_verified),
    is_suspended: Boolean(row.is_suspended),
    created_at: row.created_at,
  };
}

export function formatFoundItemRow(
  db: DatabaseSync,
  row: Record<string, unknown>,
  viewer: AuthedUser | null | undefined
) {
  const reporterId = String(row.reporter_id);
  const canSeePrivate = Boolean(viewer && (viewer.id === reporterId || isViewerAdmin(viewer)));
  const activeClaimsRow = db
    .prepare(
      `SELECT COUNT(*) as cnt FROM item_claims WHERE found_item_id = ? AND status IN ('pending', 'needs_info', 'approved')`
    )
    .get(String(row.id)) as { cnt: number };

  const privateDetails = (row.private_verification_details as string | null) || null;

  return {
    id: String(row.id),
    reference_code: String(row.reference_code),
    reporter_id: reporterId,
    reporter: {
      id: reporterId,
      full_name: String(row.reporter_name || 'Campus Member'),
      avatar_url: (row.reporter_avatar as string | null) || null,
      department: String(row.reporter_department || ''),
      year_or_role: String(row.reporter_year_or_role || ''),
      role: String(row.reporter_role || 'student'),
      is_verified: Boolean(row.reporter_verified),
    },
    title: String(row.title),
    category_id: String(row.category_id),
    category: {
      id: String(row.category_id),
      name: String(row.category_name),
      slug: String(row.category_slug),
      icon: String(row.category_icon),
      is_sensitive: Boolean(row.category_sensitive),
      is_active: Boolean(row.category_active),
      sort_order: Number(row.category_sort_order || 0),
    },
    description: String(row.description),
    private_verification_details: canSeePrivate ? privateDetails : null,
    has_private_verification: Boolean(privateDetails && privateDetails.trim().length > 0),
    found_date: String(row.found_date),
    found_location_id: String(row.found_location_id),
    found_location: {
      id: String(row.found_location_id),
      name: String(row.location_name),
      building_code: String(row.location_code),
      zone: String(row.location_zone),
      is_active: Boolean(row.location_active),
    },
    found_location_detail: String(row.found_location_detail || ''),
    current_keeping_location: String(row.current_keeping_location),
    collection_instructions: String(row.collection_instructions),
    collection_availability: (row.collection_availability as string | null) || null,
    contact_preference: String(row.contact_preference),
    photo_urls: safeJsonParse<string[]>(row.photo_urls as string, []),
    status: String(row.status),
    returned_to_user_id: (row.returned_to_user_id as string | null) || null,
    returned_at: (row.returned_at as string | null) || null,
    returned_note: (row.returned_note as string | null) || null,
    is_flagged: Boolean(row.is_flagged),
    active_claims_count: activeClaimsRow.cnt,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function formatLostItemRow(row: Record<string, unknown>) {
  const reporterId = String(row.reporter_id);
  return {
    id: String(row.id),
    reference_code: String(row.reference_code),
    reporter_id: reporterId,
    reporter: {
      id: reporterId,
      full_name: String(row.reporter_name || 'Campus Member'),
      avatar_url: (row.reporter_avatar as string | null) || null,
      department: String(row.reporter_department || ''),
      year_or_role: String(row.reporter_year_or_role || ''),
      role: String(row.reporter_role || 'student'),
      is_verified: Boolean(row.reporter_verified),
    },
    title: String(row.title),
    category_id: String(row.category_id),
    category: {
      id: String(row.category_id),
      name: String(row.category_name),
      slug: String(row.category_slug),
      icon: String(row.category_icon),
      is_sensitive: Boolean(row.category_sensitive),
      is_active: Boolean(row.category_active),
      sort_order: Number(row.category_sort_order || 0),
    },
    description: String(row.description),
    distinguishing_features: String(row.distinguishing_features),
    lost_date: String(row.lost_date),
    lost_location_id: String(row.lost_location_id),
    lost_location: {
      id: String(row.lost_location_id),
      name: String(row.location_name),
      building_code: String(row.location_code),
      zone: String(row.location_zone),
      is_active: Boolean(row.location_active),
    },
    lost_location_detail: String(row.lost_location_detail || ''),
    reward_info: (row.reward_info as string | null) || null,
    photo_urls: safeJsonParse<string[]>(row.photo_urls as string, []),
    status: String(row.status),
    recovered_at: (row.recovered_at as string | null) || null,
    is_flagged: Boolean(row.is_flagged),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export const FOUND_ITEM_SELECT = `
  SELECT fi.*,
    u.full_name as reporter_name, u.avatar_url as reporter_avatar, u.department as reporter_department,
    u.year_or_role as reporter_year_or_role, u.role as reporter_role, u.is_verified as reporter_verified,
    c.name as category_name, c.slug as category_slug, c.icon as category_icon,
    c.is_sensitive as category_sensitive, c.is_active as category_active, c.sort_order as category_sort_order,
    cl.name as location_name, cl.building_code as location_code, cl.zone as location_zone, cl.is_active as location_active
  FROM found_items fi
  JOIN users u ON u.id = fi.reporter_id
  JOIN categories c ON c.id = fi.category_id
  JOIN campus_locations cl ON cl.id = fi.found_location_id
`;

export const LOST_ITEM_SELECT = `
  SELECT li.*,
    u.full_name as reporter_name, u.avatar_url as reporter_avatar, u.department as reporter_department,
    u.year_or_role as reporter_year_or_role, u.role as reporter_role, u.is_verified as reporter_verified,
    c.name as category_name, c.slug as category_slug, c.icon as category_icon,
    c.is_sensitive as category_sensitive, c.is_active as category_active, c.sort_order as category_sort_order,
    cl.name as location_name, cl.building_code as location_code, cl.zone as location_zone, cl.is_active as location_active
  FROM lost_items li
  JOIN users u ON u.id = li.reporter_id
  JOIN categories c ON c.id = li.category_id
  JOIN campus_locations cl ON cl.id = li.lost_location_id
`;

export interface CreateNotificationInput {
  userIds: string[];
  type:
    | 'new_found_item'
    | 'new_message'
    | 'claim_submitted'
    | 'claim_question'
    | 'claim_response'
    | 'claim_approved'
    | 'claim_rejected'
    | 'item_status_changed'
    | 'item_returned'
    | 'announcement';
  title: string;
  message: string;
  itemType?: 'found' | 'lost' | null;
  itemId?: string | null;
  itemTitle?: string | null;
  itemPhotoUrl?: string | null;
  actionUrl: string;
  categoryId?: string;
}

export function dispatchNotifications(
  db: DatabaseSync,
  realtime: RealtimeHub,
  input: CreateNotificationInput
) {
  if (input.userIds.length === 0) return;

  const uniqueUserIds = [...new Set(input.userIds)];
  const nowIso = new Date().toISOString();

  const prefStmt = db.prepare(
    `SELECT found_item_alerts, message_alerts, claim_alerts, status_alerts, watched_category_ids
     FROM notification_preferences WHERE user_id = ?`
  );
  const insertStmt = db.prepare(`
    INSERT INTO notifications (
      id, user_id, type, title, message, item_type, item_id, item_title, item_photo_url, action_url, is_read, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `);

  for (const uid of uniqueUserIds) {
    const prefs = prefStmt.get(uid) as
      | {
          found_item_alerts: number;
          message_alerts: number;
          claim_alerts: number;
          status_alerts: number;
          watched_category_ids: string;
        }
      | undefined;

    if (prefs) {
      if (input.type === 'new_found_item') {
        if (!prefs.found_item_alerts) continue;
        const watched = safeJsonParse<string[]>(prefs.watched_category_ids, []);
        if (watched.length > 0 && input.categoryId && !watched.includes(input.categoryId)) {
          continue;
        }
      } else if (input.type === 'new_message' && !prefs.message_alerts) {
        continue;
      } else if (
        ['claim_submitted', 'claim_question', 'claim_response', 'claim_approved', 'claim_rejected'].includes(
          input.type
        ) &&
        !prefs.claim_alerts
      ) {
        continue;
      } else if (['item_status_changed', 'item_returned'].includes(input.type) && !prefs.status_alerts) {
        continue;
      }
    }

    const id = `ntf-${crypto.randomUUID()}`;
    insertStmt.run(
      id,
      uid,
      input.type,
      input.title,
      input.message,
      input.itemType ?? null,
      input.itemId ?? null,
      input.itemTitle ?? null,
      input.itemPhotoUrl ?? null,
      input.actionUrl,
      nowIso
    );

    realtime.pushToUser(uid, {
      type: 'notification:new',
      payload: {
        id,
        user_id: uid,
        type: input.type,
        title: input.title,
        message: input.message,
        item_type: input.itemType ?? null,
        item_id: input.itemId ?? null,
        item_title: input.itemTitle ?? null,
        item_photo_url: input.itemPhotoUrl ?? null,
        action_url: input.actionUrl,
        is_read: false,
        read_at: null,
        created_at: nowIso,
      },
    });
  }
}

export function generateReferenceCode(prefix: 'FND' | 'LST'): string {
  const num = crypto.randomInt(1100, 9999);
  return `${prefix}-${num}${crypto.randomBytes(1).toString('hex').toUpperCase()}`;
}

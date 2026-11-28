import crypto from 'node:crypto';
import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { requireAdmin } from '../auth.js';
import type { RealtimeHub } from '../realtime.js';
import {
  dispatchNotifications,
  formatFoundItemRow,
  formatLostItemRow,
  FOUND_ITEM_SELECT,
  getPublicProfileById,
  LOST_ITEM_SELECT,
  param,
  sqlVal,
  zodErrorMessage,
} from '../helpers.js';
import { announcementSchema, categorySchema, locationSchema } from '../validators.js';

export function createAdminRouter(db: DatabaseSync, realtime: RealtimeHub): Router {
  const router = Router();
  router.use(requireAdmin);

  // Analytics & return statistics
  router.get('/analytics', (_req, res) => {
    const foundTotal = (db.prepare('SELECT COUNT(*) as c FROM found_items').get() as { c: number }).c;
    const lostTotal = (db.prepare('SELECT COUNT(*) as c FROM lost_items').get() as { c: number }).c;
    const available = (
      db.prepare(`SELECT COUNT(*) as c FROM found_items WHERE status IN ('available', 'claim_pending')`).get() as {
        c: number;
      }
    ).c;
    const returnedFound = (
      db.prepare(`SELECT COUNT(*) as c FROM found_items WHERE status = 'returned'`).get() as { c: number }
    ).c;
    const returnedLost = (
      db.prepare(`SELECT COUNT(*) as c FROM lost_items WHERE status = 'returned'`).get() as { c: number }
    ).c;
    const activeLost = (
      db.prepare(`SELECT COUNT(*) as c FROM lost_items WHERE status IN ('available', 'claim_pending')`).get() as {
        c: number;
      }
    ).c;
    const cutoff = new Date(Date.now() - 7 * 86400_000).toISOString();
    const recentFound = (
      db.prepare('SELECT COUNT(*) as c FROM found_items WHERE created_at >= ?').get(cutoff) as { c: number }
    ).c;
    const recentLost = (
      db.prepare('SELECT COUNT(*) as c FROM lost_items WHERE created_at >= ?').get(cutoff) as { c: number }
    ).c;

    const totalUsers = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
    const verifiedUsers = (db.prepare('SELECT COUNT(*) as c FROM users WHERE is_verified = 1').get() as { c: number })
      .c;
    const suspendedUsers = (db.prepare('SELECT COUNT(*) as c FROM users WHERE is_suspended = 1').get() as { c: number })
      .c;
    const openReports = (
      db.prepare(`SELECT COUNT(*) as c FROM reports WHERE status IN ('open', 'reviewing')`).get() as { c: number }
    ).c;
    const pendingClaims = (
      db.prepare(`SELECT COUNT(*) as c FROM item_claims WHERE status IN ('pending', 'needs_info')`).get() as {
        c: number;
      }
    ).c;

    const byCategory = db
      .prepare(
        `SELECT c.name as category_name,
          (SELECT COUNT(*) FROM lost_items li WHERE li.category_id = c.id) as lost_count,
          (SELECT COUNT(*) FROM found_items fi WHERE fi.category_id = c.id) as found_count,
          (
            (SELECT COUNT(*) FROM lost_items li WHERE li.category_id = c.id AND li.status = 'returned') +
            (SELECT COUNT(*) FROM found_items fi WHERE fi.category_id = c.id AND fi.status = 'returned')
          ) as returned_count
         FROM categories c
         ORDER BY c.sort_order ASC`
      )
      .all();

    const byLocation = db
      .prepare(
        `SELECT cl.name as location_name,
          (
            (SELECT COUNT(*) FROM lost_items li WHERE li.lost_location_id = cl.id) +
            (SELECT COUNT(*) FROM found_items fi WHERE fi.found_location_id = cl.id)
          ) as total_count
         FROM campus_locations cl
         ORDER BY total_count DESC, cl.name ASC`
      )
      .all();

    const totalReported = foundTotal + lostTotal;
    const successfullyReturned = returnedFound + returnedLost;

    return res.json({
      total_reported: totalReported,
      available_for_collection: available,
      successfully_returned: successfullyReturned,
      active_lost_count: activeLost,
      active_found_count: available,
      recent_reports_7d: recentFound + recentLost,
      return_rate_percent: totalReported > 0 ? Math.round((successfullyReturned / totalReported) * 100) : 0,
      total_users: totalUsers,
      verified_users: verifiedUsers,
      suspended_users: suspendedUsers,
      open_moderation_reports: openReports,
      pending_claims: pendingClaims,
      by_category: byCategory,
      by_location: byLocation,
    });
  });

  // Users management
  router.get('/users', (_req, res) => {
    const rows = db
      .prepare(
        `SELECT u.id, u.email, u.full_name, u.avatar_url, u.department, u.year_or_role,
                u.role, u.is_verified, u.is_suspended, u.suspension_reason, u.created_at,
                ar.role as admin_role
         FROM users u
         LEFT JOIN admin_roles ar ON ar.user_id = u.id
         ORDER BY u.created_at DESC`
      )
      .all()
      .map((u: Record<string, unknown>) => ({
        ...u,
        is_verified: Boolean(u.is_verified),
        is_suspended: Boolean(u.is_suspended),
      }));

    return res.json({ users: rows });
  });

  router.patch('/users/:id', (req, res) => {
    const targetId = param(req.params.id);
    const target = db.prepare('SELECT id, role FROM users WHERE id = ?').get(targetId) as
      | { id: string; role: string }
      | undefined;
    if (!target) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const { is_verified, is_suspended, suspension_reason, admin_role } = req.body as {
      is_verified?: boolean;
      is_suspended?: boolean;
      suspension_reason?: string | null;
      admin_role?: 'admin' | 'moderator' | null;
    };

    const nowIso = new Date().toISOString();

    if (typeof is_verified === 'boolean') {
      db.prepare('UPDATE users SET is_verified = ?, updated_at = ? WHERE id = ?').run(
        is_verified ? 1 : 0,
        nowIso,
        targetId
      );
    }

    if (typeof is_suspended === 'boolean') {
      if (targetId === req.user!.id && is_suspended) {
        return res.status(400).json({ error: 'You cannot suspend your own administrator account.' });
      }
      db.prepare('UPDATE users SET is_suspended = ?, suspension_reason = ?, updated_at = ? WHERE id = ?').run(
        is_suspended ? 1 : 0,
        is_suspended ? suspension_reason || 'Suspended by campus moderator' : null,
        nowIso,
        targetId
      );
    }

    if (admin_role !== undefined) {
      if (req.user!.admin_role !== 'admin' && req.user!.role !== 'admin') {
        return res.status(403).json({ error: 'Only full administrators can change moderator/admin roles.' });
      }
      if (targetId === req.user!.id && admin_role !== 'admin') {
        return res.status(400).json({ error: 'You cannot remove your own admin role.' });
      }
      if (admin_role === null) {
        db.prepare('DELETE FROM admin_roles WHERE user_id = ?').run(targetId);
        if (target.role === 'admin' || target.role === 'moderator') {
          db.prepare(`UPDATE users SET role = 'student', updated_at = ? WHERE id = ?`).run(nowIso, targetId);
        }
      } else {
        db.prepare(
          `INSERT INTO admin_roles (id, user_id, role, granted_by, created_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(user_id) DO UPDATE SET role = excluded.role, granted_by = excluded.granted_by`
        ).run(`ar-${crypto.randomUUID()}`, targetId, admin_role, req.user!.id, nowIso);
        db.prepare('UPDATE users SET role = ?, updated_at = ? WHERE id = ?').run(admin_role, nowIso, targetId);
      }
    }

    const updated = db
      .prepare(
        `SELECT u.id, u.email, u.full_name, u.avatar_url, u.department, u.year_or_role,
                u.role, u.is_verified, u.is_suspended, u.suspension_reason, u.created_at,
                ar.role as admin_role
         FROM users u LEFT JOIN admin_roles ar ON ar.user_id = u.id WHERE u.id = ?`
      )
      .get(targetId) as Record<string, unknown>;

    return res.json({
      user: {
        ...updated,
        is_verified: Boolean(updated.is_verified),
        is_suspended: Boolean(updated.is_suspended),
      },
    });
  });

  // View all lost & found items (including flagged & archived)
  router.get('/items', (req, res) => {
    const foundRows = db.prepare(`${FOUND_ITEM_SELECT} ORDER BY fi.is_flagged DESC, fi.created_at DESC`).all() as Record<
      string,
      unknown
    >[];
    const lostRows = db.prepare(`${LOST_ITEM_SELECT} ORDER BY li.is_flagged DESC, li.created_at DESC`).all() as Record<
      string,
      unknown
    >[];

    return res.json({
      found_items: foundRows.map((r) => formatFoundItemRow(db, r, req.user)),
      lost_items: lostRows.map(formatLostItemRow),
    });
  });

  router.patch('/items/:itemType/:id/moderate', (req, res) => {
    const itemType = param(req.params.itemType);
    const id = param(req.params.id);
    const { action } = req.body as { action: 'clear_flag' | 'archive' | 'restore' | 'remove' };
    const table = itemType === 'found' ? 'found_items' : itemType === 'lost' ? 'lost_items' : null;
    if (!table) {
      return res.status(400).json({ error: 'Invalid item type.' });
    }

    if (action === 'remove') {
      db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
      return res.json({ success: true });
    }
    const nowIso = new Date().toISOString();
    if (action === 'clear_flag') {
      db.prepare(`UPDATE ${table} SET is_flagged = 0, updated_at = ? WHERE id = ?`).run(nowIso, id);
    } else if (action === 'archive') {
      db.prepare(`UPDATE ${table} SET status = 'archived', is_flagged = 0, updated_at = ? WHERE id = ?`).run(
        nowIso,
        id
      );
    } else if (action === 'restore') {
      db.prepare(`UPDATE ${table} SET status = 'available', is_flagged = 0, updated_at = ? WHERE id = ?`).run(
        nowIso,
        id
      );
    }
    return res.json({ success: true });
  });

  // Moderation reports (reported listings, chats, users)
  router.get('/reports', (_req, res) => {
    const rows = db.prepare('SELECT * FROM reports ORDER BY created_at DESC').all() as Record<string, unknown>[];
    const hydrated = rows.map((r) => {
      const targetType = String(r.target_type);
      const targetId = String(r.target_id);
      let targetLabel = targetId;

      if (targetType === 'found_item') {
        const fi = db.prepare('SELECT title, reference_code FROM found_items WHERE id = ?').get(targetId) as
          | { title: string; reference_code: string }
          | undefined;
        if (fi) targetLabel = `${fi.reference_code}: ${fi.title}`;
      } else if (targetType === 'lost_item') {
        const li = db.prepare('SELECT title, reference_code FROM lost_items WHERE id = ?').get(targetId) as
          | { title: string; reference_code: string }
          | undefined;
        if (li) targetLabel = `${li.reference_code}: ${li.title}`;
      } else if (targetType === 'user') {
        const u = db.prepare('SELECT full_name, email FROM users WHERE id = ?').get(targetId) as
          | { full_name: string; email: string }
          | undefined;
        if (u) targetLabel = `${u.full_name} (${u.email})`;
      } else if (targetType === 'conversation') {
        targetLabel = `Conversation ${targetId.slice(0, 12)}`;
      }

      return {
        ...r,
        reporter: getPublicProfileById(db, String(r.reporter_id)),
        target_label: targetLabel,
      };
    });

    return res.json({ reports: hydrated });
  });

  router.patch('/reports/:id', (req, res) => {
    const reportId = param(req.params.id);
    const { status, resolution_note } = req.body as {
      status: 'open' | 'reviewing' | 'resolved' | 'dismissed';
      resolution_note?: string;
    };
    const nowIso = new Date().toISOString();
    const resolvedAt = status === 'resolved' || status === 'dismissed' ? nowIso : null;
    db.prepare(
      `UPDATE reports SET status = ?, resolution_note = ?, resolved_by = ?, resolved_at = ? WHERE id = ?`
    ).run(status, resolution_note ?? null, req.user!.id, resolvedAt, reportId);

    return res.json({ success: true });
  });

  // Categories CRUD
  router.get('/categories', (_req, res) => {
    const rows = db
      .prepare('SELECT * FROM categories ORDER BY sort_order ASC')
      .all()
      .map((c: Record<string, unknown>) => ({
        ...c,
        is_sensitive: Boolean(c.is_sensitive),
        is_active: Boolean(c.is_active),
      }));
    return res.json({ categories: rows });
  });

  router.post('/categories', (req, res) => {
    const parsed = categorySchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: zodErrorMessage(parsed.error) });

    const { name, icon, is_sensitive, is_active } = parsed.data;
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const id = `cat-${slug}-${crypto.randomBytes(2).toString('hex')}`;
    const maxOrder = (db.prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM categories').get() as { m: number }).m;

    db.prepare(
      `INSERT INTO categories (id, name, slug, icon, is_sensitive, is_active, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(id, name, `${slug}-${crypto.randomBytes(2).toString('hex')}`, icon, is_sensitive ? 1 : 0, is_active ? 1 : 0, maxOrder + 1);

    return res.status(201).json({ id, name, slug, icon, is_sensitive, is_active, sort_order: maxOrder + 1 });
  });

  router.patch('/categories/:id', (req, res) => {
    const catId = param(req.params.id);
    const parsed = categorySchema.partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: zodErrorMessage(parsed.error) });
    const existing = db.prepare('SELECT * FROM categories WHERE id = ?').get(catId) as
      | Record<string, unknown>
      | undefined;
    if (!existing) return res.status(404).json({ error: 'Category not found.' });

    const d = parsed.data;
    db.prepare(`UPDATE categories SET name = ?, icon = ?, is_sensitive = ?, is_active = ? WHERE id = ?`).run(
      sqlVal(d.name ?? existing.name),
      sqlVal(d.icon ?? existing.icon),
      sqlVal(d.is_sensitive !== undefined ? (d.is_sensitive ? 1 : 0) : existing.is_sensitive),
      sqlVal(d.is_active !== undefined ? (d.is_active ? 1 : 0) : existing.is_active),
      catId
    );
    return res.json({ success: true });
  });

  // Campus Locations CRUD
  router.get('/locations', (_req, res) => {
    const rows = db
      .prepare('SELECT * FROM campus_locations ORDER BY name ASC')
      .all()
      .map((l: Record<string, unknown>) => ({ ...l, is_active: Boolean(l.is_active) }));
    return res.json({ locations: rows });
  });

  router.post('/locations', (req, res) => {
    const parsed = locationSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: zodErrorMessage(parsed.error) });
    const { name, building_code, zone, is_active } = parsed.data;
    const id = `loc-${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(`INSERT INTO campus_locations (id, name, building_code, zone, is_active) VALUES (?, ?, ?, ?, ?)`).run(
      id,
      name,
      building_code.toUpperCase(),
      zone,
      is_active ? 1 : 0
    );
    return res.status(201).json({ id, name, building_code: building_code.toUpperCase(), zone, is_active });
  });

  router.patch('/locations/:id', (req, res) => {
    const locId = param(req.params.id);
    const parsed = locationSchema.partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: zodErrorMessage(parsed.error) });
    const existing = db.prepare('SELECT * FROM campus_locations WHERE id = ?').get(locId) as
      | Record<string, unknown>
      | undefined;
    if (!existing) return res.status(404).json({ error: 'Location not found.' });

    const d = parsed.data;
    db.prepare(`UPDATE campus_locations SET name = ?, building_code = ?, zone = ?, is_active = ? WHERE id = ?`).run(
      sqlVal(d.name ?? existing.name),
      (d.building_code ?? String(existing.building_code)).toUpperCase(),
      sqlVal(d.zone ?? existing.zone),
      sqlVal(d.is_active !== undefined ? (d.is_active ? 1 : 0) : existing.is_active),
      locId
    );
    return res.json({ success: true });
  });

  // Announcements CRUD
  router.get('/announcements', (_req, res) => {
    const rows = db
      .prepare('SELECT * FROM announcements ORDER BY created_at DESC')
      .all()
      .map((a: Record<string, unknown>) => ({ ...a, is_active: Boolean(a.is_active) }));
    return res.json({ announcements: rows });
  });

  router.post('/announcements', (req, res) => {
    const parsed = announcementSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: zodErrorMessage(parsed.error) });
    const { title, body, severity, is_active } = parsed.data;
    const id = `ann-${crypto.randomUUID().slice(0, 8)}`;
    const nowIso = new Date().toISOString();

    db.prepare(
      `INSERT INTO announcements (id, author_id, title, body, severity, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(id, req.user!.id, title, body, severity, is_active ? 1 : 0, nowIso);

    if (is_active) {
      const users = db.prepare('SELECT id FROM users WHERE id <> ? AND is_suspended = 0').all(req.user!.id) as {
        id: string;
      }[];
      dispatchNotifications(db, realtime, {
        userIds: users.map((u) => u.id),
        type: 'announcement',
        title: `Campus Announcement: ${title}`,
        message: body.slice(0, 140),
        actionUrl: '/',
      });
    }

    return res.status(201).json({ id, author_id: req.user!.id, title, body, severity, is_active, created_at: nowIso });
  });

  router.patch('/announcements/:id', (req, res) => {
    const annId = param(req.params.id);
    const existing = db.prepare('SELECT * FROM announcements WHERE id = ?').get(annId) as
      | Record<string, unknown>
      | undefined;
    if (!existing) return res.status(404).json({ error: 'Announcement not found.' });
    const parsed = announcementSchema.partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: zodErrorMessage(parsed.error) });
    const d = parsed.data;
    db.prepare('UPDATE announcements SET title = ?, body = ?, severity = ?, is_active = ? WHERE id = ?').run(
      sqlVal(d.title ?? existing.title),
      sqlVal(d.body ?? existing.body),
      sqlVal(d.severity ?? existing.severity),
      sqlVal(d.is_active !== undefined ? (d.is_active ? 1 : 0) : existing.is_active),
      annId
    );
    return res.json({ success: true });
  });

  router.delete('/announcements/:id', (req, res) => {
    db.prepare('DELETE FROM announcements WHERE id = ?').run(param(req.params.id));
    return res.json({ success: true });
  });

  return router;
}

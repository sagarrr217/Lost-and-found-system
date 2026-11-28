import crypto from 'node:crypto';
import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { RateLimiter, requireAuth } from '../auth.js';
import type { RealtimeHub } from '../realtime.js';
import {
  dispatchNotifications,
  formatFoundItemRow,
  formatLostItemRow,
  FOUND_ITEM_SELECT,
  generateReferenceCode,
  isViewerAdmin,
  LOST_ITEM_SELECT,
  param,
  sqlVal,
  zodErrorMessage,
} from '../helpers.js';
import { foundItemSchema, foundItemUpdateSchema, lostItemSchema, lostItemUpdateSchema } from '../validators.js';

export function createItemsRouter(
  db: DatabaseSync,
  realtime: RealtimeHub,
  rateLimiter: RateLimiter
): Router {
  const router = Router();
  const reportLimit = rateLimiter.middleware(20, 60_000, 'report-create');

  router.get('/meta', (_req, res) => {
    const categories = db
      .prepare('SELECT id, name, slug, icon, is_sensitive, is_active, sort_order FROM categories WHERE is_active = 1 ORDER BY sort_order ASC')
      .all()
      .map((c: Record<string, unknown>) => ({
        ...c,
        is_sensitive: Boolean(c.is_sensitive),
        is_active: Boolean(c.is_active),
      }));

    const locations = db
      .prepare('SELECT id, name, building_code, zone, is_active FROM campus_locations WHERE is_active = 1 ORDER BY name ASC')
      .all()
      .map((l: Record<string, unknown>) => ({
        ...l,
        is_active: Boolean(l.is_active),
      }));

    const announcements = db
      .prepare('SELECT id, author_id, title, body, severity, is_active, expires_at, created_at FROM announcements WHERE is_active = 1 ORDER BY created_at DESC')
      .all()
      .map((a: Record<string, unknown>) => ({
        ...a,
        is_active: Boolean(a.is_active),
      }));

    return res.json({ categories, locations, announcements });
  });

  router.get('/dashboard/summary', (_req, res) => {
    const foundTotal = (db.prepare('SELECT COUNT(*) as c FROM found_items').get() as { c: number }).c;
    const lostTotal = (db.prepare('SELECT COUNT(*) as c FROM lost_items').get() as { c: number }).c;
    const availableCollection = (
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

    const totalReported = foundTotal + lostTotal;
    const successfullyReturned = returnedFound + returnedLost;
    const returnRatePercent = totalReported > 0 ? Math.round((successfullyReturned / totalReported) * 100) : 0;

    return res.json({
      total_reported: totalReported,
      available_for_collection: availableCollection,
      successfully_returned: successfullyReturned,
      active_lost_count: activeLost,
      active_found_count: availableCollection,
      recent_reports_7d: recentFound + recentLost,
      return_rate_percent: returnRatePercent,
    });
  });

  // LIST FOUND ITEMS
  router.get('/found-items', (req, res) => {
    const search = String(req.query.search || '').trim();
    const categoryId = String(req.query.categoryId || '').trim();
    const locationId = String(req.query.locationId || '').trim();
    const status = String(req.query.status || 'active').trim();
    const dateRange = String(req.query.dateRange || 'all').trim();
    const dateFrom = String(req.query.dateFrom || '').trim();
    const dateTo = String(req.query.dateTo || '').trim();
    const sort = String(req.query.sort || 'newest').trim();
    const reporterId = String(req.query.reporterId || '').trim();

    const conditions: string[] = [];
    const params: (string | number)[] = [];

    if (search) {
      const pattern = `%${search.toLowerCase()}%`;
      conditions.push(
        '(lower(fi.title) LIKE ? OR lower(fi.description) LIKE ? OR lower(c.name) LIKE ? OR lower(cl.name) LIKE ? OR lower(fi.reference_code) LIKE ?)'
      );
      params.push(pattern, pattern, pattern, pattern, pattern);
    }
    if (categoryId) {
      conditions.push('fi.category_id = ?');
      params.push(categoryId);
    }
    if (locationId) {
      conditions.push('fi.found_location_id = ?');
      params.push(locationId);
    }
    if (reporterId) {
      conditions.push('fi.reporter_id = ?');
      params.push(reporterId);
    }
    if (status === 'active') {
      conditions.push(`fi.status IN ('available', 'claim_pending')`);
    } else if (status !== 'all') {
      conditions.push('fi.status = ?');
      params.push(status);
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    if (dateRange === 'today') {
      conditions.push('fi.found_date = ?');
      params.push(todayStr);
    } else if (dateRange === '7d') {
      const d = new Date(Date.now() - 7 * 86400_000).toISOString().slice(0, 10);
      conditions.push('fi.found_date >= ?');
      params.push(d);
    } else if (dateRange === '30d') {
      const d = new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 10);
      conditions.push('fi.found_date >= ?');
      params.push(d);
    } else if (dateRange === 'custom') {
      if (dateFrom) {
        conditions.push('fi.found_date >= ?');
        params.push(dateFrom);
      }
      if (dateTo) {
        conditions.push('fi.found_date <= ?');
        params.push(dateTo);
      }
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const orderSql = sort === 'oldest' ? 'ORDER BY fi.created_at ASC' : 'ORDER BY fi.created_at DESC';

    const rows = db.prepare(`${FOUND_ITEM_SELECT} ${whereSql} ${orderSql}`).all(...params) as Record<
      string,
      unknown
    >[];

    return res.json({
      items: rows.map((r) => formatFoundItemRow(db, r, req.user)),
    });
  });

  // GET SINGLE FOUND ITEM
  router.get('/found-items/:id', (req, res) => {
    const id = param(req.params.id);
    const row = db.prepare(`${FOUND_ITEM_SELECT} WHERE fi.id = ?`).get(id) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      return res.status(404).json({ error: 'Found item report not found.' });
    }
    return res.json({ item: formatFoundItemRow(db, row, req.user) });
  });

  // CREATE FOUND ITEM (+ notify all eligible registered users!)
  router.post('/found-items', requireAuth, reportLimit, (req, res) => {
    const parsed = foundItemSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: zodErrorMessage(parsed.error) });
    }

    const data = parsed.data;
    const category = db.prepare('SELECT id, name FROM categories WHERE id = ? AND is_active = 1').get(data.category_id) as
      | { id: string; name: string }
      | undefined;
    if (!category) {
      return res.status(400).json({ error: 'Selected category is invalid or inactive.' });
    }

    const location = db
      .prepare('SELECT id, name FROM campus_locations WHERE id = ? AND is_active = 1')
      .get(data.found_location_id) as { id: string; name: string } | undefined;
    if (!location) {
      return res.status(400).json({ error: 'Selected campus location is invalid or inactive.' });
    }

    const id = `fnd-${crypto.randomUUID()}`;
    const referenceCode = generateReferenceCode('FND');
    const nowIso = new Date().toISOString();

    db.prepare(
      `INSERT INTO found_items (
        id, reference_code, reporter_id, title, category_id, description,
        private_verification_details, found_date, found_location_id, found_location_detail,
        current_keeping_location, collection_instructions, collection_availability,
        contact_preference, photo_urls, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'available', ?, ?)`
    ).run(
      id,
      referenceCode,
      req.user!.id,
      data.title,
      data.category_id,
      data.description,
      data.private_verification_details ?? null,
      data.found_date,
      data.found_location_id,
      data.found_location_detail || '',
      data.current_keeping_location,
      data.collection_instructions,
      data.collection_availability ?? null,
      data.contact_preference,
      JSON.stringify(data.photo_urls),
      nowIso,
      nowIso
    );

    // Notify all active registered users (excluding reporter)
    const recipients = db
      .prepare('SELECT id FROM users WHERE id <> ? AND is_suspended = 0')
      .all(req.user!.id) as { id: string }[];

    dispatchNotifications(db, realtime, {
      userIds: recipients.map((r) => r.id),
      type: 'new_found_item',
      title: `Found item reported: ${data.title}`,
      message: `Found near ${location.name} — ${data.description.slice(0, 110)}`,
      itemType: 'found',
      itemId: id,
      itemTitle: data.title,
      itemPhotoUrl: data.photo_urls[0] ?? null,
      actionUrl: `/found/${id}`,
      categoryId: data.category_id,
    });

    const createdRow = db.prepare(`${FOUND_ITEM_SELECT} WHERE fi.id = ?`).get(id) as Record<string, unknown>;
    return res.status(201).json({ item: formatFoundItemRow(db, createdRow, req.user) });
  });

  // UPDATE FOUND ITEM / MARK RETURNED
  router.patch('/found-items/:id', requireAuth, (req, res) => {
    const itemId = param(req.params.id);
    const existing = db.prepare('SELECT * FROM found_items WHERE id = ?').get(itemId) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      return res.status(404).json({ error: 'Found item not found.' });
    }
    const isOwner = String(existing.reporter_id) === req.user!.id;
    if (!isOwner && !isViewerAdmin(req.user)) {
      return res.status(403).json({ error: 'You can only edit reports you created.' });
    }

    const parsed = foundItemUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: zodErrorMessage(parsed.error) });
    }

    const d = parsed.data;
    const nowIso = new Date().toISOString();
    const prevStatus = String(existing.status);
    const nextStatus = d.status ?? prevStatus;
    const returnedAt =
      nextStatus === 'returned'
        ? (existing.returned_at as string | null) || nowIso
        : nextStatus === 'available' || nextStatus === 'claim_pending'
          ? null
          : (existing.returned_at as string | null);

    db.prepare(
      `UPDATE found_items SET
        title = ?, category_id = ?, description = ?, private_verification_details = ?,
        found_date = ?, found_location_id = ?, found_location_detail = ?,
        current_keeping_location = ?, collection_instructions = ?, collection_availability = ?,
        contact_preference = ?, photo_urls = ?, status = ?, returned_to_user_id = ?,
        returned_at = ?, returned_note = ?, updated_at = ?
      WHERE id = ?`
    ).run(
      sqlVal(d.title ?? existing.title),
      sqlVal(d.category_id ?? existing.category_id),
      sqlVal(d.description ?? existing.description),
      sqlVal(
        d.private_verification_details !== undefined
          ? d.private_verification_details
          : existing.private_verification_details
      ),
      sqlVal(d.found_date ?? existing.found_date),
      sqlVal(d.found_location_id ?? existing.found_location_id),
      sqlVal(d.found_location_detail ?? existing.found_location_detail),
      sqlVal(d.current_keeping_location ?? existing.current_keeping_location),
      sqlVal(d.collection_instructions ?? existing.collection_instructions),
      sqlVal(d.collection_availability !== undefined ? d.collection_availability : existing.collection_availability),
      sqlVal(d.contact_preference ?? existing.contact_preference),
      sqlVal(d.photo_urls ? JSON.stringify(d.photo_urls) : existing.photo_urls),
      nextStatus,
      sqlVal(d.returned_to_user_id !== undefined ? d.returned_to_user_id : existing.returned_to_user_id),
      returnedAt,
      sqlVal(d.returned_note !== undefined ? d.returned_note : existing.returned_note),
      nowIso,
      itemId
    );

    const photos = d.photo_urls ?? JSON.parse(String(existing.photo_urls || '[]'));
    const firstPhoto = Array.isArray(photos) ? photos[0] ?? null : null;

    // If marked returned, notify involved claimants once & stop further unnecessary alerts
    if (prevStatus !== 'returned' && nextStatus === 'returned') {
      const claims = db
        .prepare(`SELECT claimant_id FROM item_claims WHERE found_item_id = ? AND status IN ('pending', 'needs_info', 'approved')`)
        .all(itemId) as { claimant_id: string }[];

      const notifyIds = claims.map((c) => c.claimant_id).filter((uid) => uid !== req.user!.id);
      if (d.returned_to_user_id && !notifyIds.includes(d.returned_to_user_id)) {
        notifyIds.push(d.returned_to_user_id);
      }

      if (notifyIds.length > 0) {
        dispatchNotifications(db, realtime, {
          userIds: notifyIds,
          type: 'item_returned',
          title: `Item marked as Returned: ${String(d.title ?? existing.title)}`,
          message: d.returned_note || 'This found item has been successfully returned to its owner.',
          itemType: 'found',
          itemId,
          itemTitle: String(d.title ?? existing.title),
          itemPhotoUrl: firstPhoto,
          actionUrl: `/found/${itemId}`,
        });
      }
    } else if (prevStatus !== nextStatus && prevStatus !== 'returned' && nextStatus !== 'archived') {
      const claims = db
        .prepare(`SELECT claimant_id FROM item_claims WHERE found_item_id = ? AND status IN ('pending', 'needs_info', 'approved')`)
        .all(itemId) as { claimant_id: string }[];
      if (claims.length > 0) {
        dispatchNotifications(db, realtime, {
          userIds: claims.map((c) => c.claimant_id),
          type: 'item_status_changed',
          title: `Status updated: ${String(d.title ?? existing.title)}`,
          message: `Item status changed to ${nextStatus.replace('_', ' ')}.`,
          itemType: 'found',
          itemId,
          itemTitle: String(d.title ?? existing.title),
          itemPhotoUrl: firstPhoto,
          actionUrl: `/found/${itemId}`,
        });
      }
    }

    const updated = db.prepare(`${FOUND_ITEM_SELECT} WHERE fi.id = ?`).get(itemId) as Record<string, unknown>;
    return res.json({ item: formatFoundItemRow(db, updated, req.user) });
  });

  // DELETE FOUND ITEM
  router.delete('/found-items/:id', requireAuth, (req, res) => {
    const itemId = param(req.params.id);
    const existing = db.prepare('SELECT reporter_id FROM found_items WHERE id = ?').get(itemId) as
      | { reporter_id: string }
      | undefined;
    if (!existing) {
      return res.status(404).json({ error: 'Found item not found.' });
    }
    if (existing.reporter_id !== req.user!.id && !isViewerAdmin(req.user)) {
      return res.status(403).json({ error: 'You can only delete reports you created.' });
    }
    db.prepare('DELETE FROM found_items WHERE id = ?').run(itemId);
    return res.json({ success: true });
  });

  // LIST LOST ITEMS
  router.get('/lost-items', (req, res) => {
    const search = String(req.query.search || '').trim();
    const categoryId = String(req.query.categoryId || '').trim();
    const locationId = String(req.query.locationId || '').trim();
    const status = String(req.query.status || 'active').trim();
    const dateRange = String(req.query.dateRange || 'all').trim();
    const dateFrom = String(req.query.dateFrom || '').trim();
    const dateTo = String(req.query.dateTo || '').trim();
    const sort = String(req.query.sort || 'newest').trim();
    const reporterId = String(req.query.reporterId || '').trim();

    const conditions: string[] = [];
    const params: (string | number)[] = [];

    if (search) {
      const pattern = `%${search.toLowerCase()}%`;
      conditions.push(
        '(lower(li.title) LIKE ? OR lower(li.description) LIKE ? OR lower(li.distinguishing_features) LIKE ? OR lower(c.name) LIKE ? OR lower(cl.name) LIKE ? OR lower(li.reference_code) LIKE ?)'
      );
      params.push(pattern, pattern, pattern, pattern, pattern, pattern);
    }
    if (categoryId) {
      conditions.push('li.category_id = ?');
      params.push(categoryId);
    }
    if (locationId) {
      conditions.push('li.lost_location_id = ?');
      params.push(locationId);
    }
    if (reporterId) {
      conditions.push('li.reporter_id = ?');
      params.push(reporterId);
    }
    if (status === 'active') {
      conditions.push(`li.status IN ('available', 'claim_pending')`);
    } else if (status !== 'all') {
      conditions.push('li.status = ?');
      params.push(status);
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    if (dateRange === 'today') {
      conditions.push('li.lost_date = ?');
      params.push(todayStr);
    } else if (dateRange === '7d') {
      const d = new Date(Date.now() - 7 * 86400_000).toISOString().slice(0, 10);
      conditions.push('li.lost_date >= ?');
      params.push(d);
    } else if (dateRange === '30d') {
      const d = new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 10);
      conditions.push('li.lost_date >= ?');
      params.push(d);
    } else if (dateRange === 'custom') {
      if (dateFrom) {
        conditions.push('li.lost_date >= ?');
        params.push(dateFrom);
      }
      if (dateTo) {
        conditions.push('li.lost_date <= ?');
        params.push(dateTo);
      }
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const orderSql = sort === 'oldest' ? 'ORDER BY li.created_at ASC' : 'ORDER BY li.created_at DESC';

    const rows = db.prepare(`${LOST_ITEM_SELECT} ${whereSql} ${orderSql}`).all(...params) as Record<
      string,
      unknown
    >[];

    return res.json({
      items: rows.map(formatLostItemRow),
    });
  });

  // GET SINGLE LOST ITEM
  router.get('/lost-items/:id', (req, res) => {
    const itemId = param(req.params.id);
    const row = db.prepare(`${LOST_ITEM_SELECT} WHERE li.id = ?`).get(itemId) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      return res.status(404).json({ error: 'Lost item report not found.' });
    }
    return res.json({ item: formatLostItemRow(row) });
  });

  // CREATE LOST ITEM
  router.post('/lost-items', requireAuth, reportLimit, (req, res) => {
    const parsed = lostItemSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: zodErrorMessage(parsed.error) });
    }

    const data = parsed.data;
    const category = db.prepare('SELECT id FROM categories WHERE id = ? AND is_active = 1').get(data.category_id);
    if (!category) {
      return res.status(400).json({ error: 'Selected category is invalid or inactive.' });
    }
    const location = db
      .prepare('SELECT id FROM campus_locations WHERE id = ? AND is_active = 1')
      .get(data.lost_location_id);
    if (!location) {
      return res.status(400).json({ error: 'Selected campus location is invalid or inactive.' });
    }

    const id = `lst-${crypto.randomUUID()}`;
    const referenceCode = generateReferenceCode('LST');
    const nowIso = new Date().toISOString();

    db.prepare(
      `INSERT INTO lost_items (
        id, reference_code, reporter_id, title, category_id, description,
        distinguishing_features, lost_date, lost_location_id, lost_location_detail,
        reward_info, photo_urls, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'available', ?, ?)`
    ).run(
      id,
      referenceCode,
      req.user!.id,
      data.title,
      data.category_id,
      data.description,
      data.distinguishing_features,
      data.lost_date,
      data.lost_location_id,
      data.lost_location_detail || '',
      data.reward_info ?? null,
      JSON.stringify(data.photo_urls ?? []),
      nowIso,
      nowIso
    );

    const createdRow = db.prepare(`${LOST_ITEM_SELECT} WHERE li.id = ?`).get(id) as Record<string, unknown>;
    return res.status(201).json({ item: formatLostItemRow(createdRow) });
  });

  // UPDATE LOST ITEM / MARK RECOVERED
  router.patch('/lost-items/:id', requireAuth, (req, res) => {
    const itemId = param(req.params.id);
    const existing = db.prepare('SELECT * FROM lost_items WHERE id = ?').get(itemId) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      return res.status(404).json({ error: 'Lost item not found.' });
    }
    if (String(existing.reporter_id) !== req.user!.id && !isViewerAdmin(req.user)) {
      return res.status(403).json({ error: 'You can only edit reports you created.' });
    }

    const parsed = lostItemUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: zodErrorMessage(parsed.error) });
    }

    const d = parsed.data;
    const nowIso = new Date().toISOString();
    const nextStatus = d.status ?? String(existing.status);
    const recoveredAt =
      nextStatus === 'returned'
        ? (existing.recovered_at as string | null) || nowIso
        : nextStatus === 'available' || nextStatus === 'claim_pending'
          ? null
          : (existing.recovered_at as string | null);

    db.prepare(
      `UPDATE lost_items SET
        title = ?, category_id = ?, description = ?, distinguishing_features = ?,
        lost_date = ?, lost_location_id = ?, lost_location_detail = ?,
        reward_info = ?, photo_urls = ?, status = ?, recovered_at = ?, updated_at = ?
      WHERE id = ?`
    ).run(
      sqlVal(d.title ?? existing.title),
      sqlVal(d.category_id ?? existing.category_id),
      sqlVal(d.description ?? existing.description),
      sqlVal(d.distinguishing_features ?? existing.distinguishing_features),
      sqlVal(d.lost_date ?? existing.lost_date),
      sqlVal(d.lost_location_id ?? existing.lost_location_id),
      sqlVal(d.lost_location_detail ?? existing.lost_location_detail),
      sqlVal(d.reward_info !== undefined ? d.reward_info : existing.reward_info),
      sqlVal(d.photo_urls ? JSON.stringify(d.photo_urls) : existing.photo_urls),
      nextStatus,
      recoveredAt,
      nowIso,
      itemId
    );

    const updated = db.prepare(`${LOST_ITEM_SELECT} WHERE li.id = ?`).get(itemId) as Record<string, unknown>;
    return res.json({ item: formatLostItemRow(updated) });
  });

  // DELETE LOST ITEM
  router.delete('/lost-items/:id', requireAuth, (req, res) => {
    const itemId = param(req.params.id);
    const existing = db.prepare('SELECT reporter_id FROM lost_items WHERE id = ?').get(itemId) as
      | { reporter_id: string }
      | undefined;
    if (!existing) {
      return res.status(404).json({ error: 'Lost item not found.' });
    }
    if (existing.reporter_id !== req.user!.id && !isViewerAdmin(req.user)) {
      return res.status(403).json({ error: 'You can only delete reports you created.' });
    }
    db.prepare('DELETE FROM lost_items WHERE id = ?').run(itemId);
    return res.json({ success: true });
  });

  return router;
}

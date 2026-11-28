import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { requireAuth } from '../auth.js';
import { param, safeJsonParse, zodErrorMessage } from '../helpers.js';
import { notificationPrefsSchema } from '../validators.js';

export function createNotificationsRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get('/', requireAuth, (req, res) => {
    const rows = db
      .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 100')
      .all(req.user!.id)
      .map((n: Record<string, unknown>) => ({
        ...n,
        is_read: Boolean(n.is_read),
      }));

    const unreadRow = db
      .prepare('SELECT COUNT(*) as cnt FROM notifications WHERE user_id = ? AND is_read = 0')
      .get(req.user!.id) as { cnt: number };

    return res.json({
      notifications: rows,
      unread_count: unreadRow.cnt,
    });
  });

  router.patch('/:id/read', requireAuth, (req, res) => {
    const notifId = param(req.params.id);
    const nowIso = new Date().toISOString();
    const result = db
      .prepare('UPDATE notifications SET is_read = 1, read_at = ? WHERE id = ? AND user_id = ?')
      .run(nowIso, notifId, req.user!.id);

    if (result.changes === 0) {
      return res.status(404).json({ error: 'Notification not found.' });
    }
    return res.json({ success: true });
  });

  router.post('/mark-all-read', requireAuth, (req, res) => {
    const nowIso = new Date().toISOString();
    db.prepare('UPDATE notifications SET is_read = 1, read_at = ? WHERE user_id = ? AND is_read = 0').run(
      nowIso,
      req.user!.id
    );
    return res.json({ success: true });
  });

  router.get('/preferences', requireAuth, (req, res) => {
    let prefs = db
      .prepare('SELECT * FROM notification_preferences WHERE user_id = ?')
      .get(req.user!.id) as Record<string, unknown> | undefined;

    if (!prefs) {
      const nowIso = new Date().toISOString();
      db.prepare('INSERT INTO notification_preferences (user_id, updated_at) VALUES (?, ?)').run(
        req.user!.id,
        nowIso
      );
      prefs = db.prepare('SELECT * FROM notification_preferences WHERE user_id = ?').get(req.user!.id) as Record<
        string,
        unknown
      >;
    }

    return res.json({
      preferences: {
        user_id: String(prefs.user_id),
        found_item_alerts: Boolean(prefs.found_item_alerts),
        message_alerts: Boolean(prefs.message_alerts),
        claim_alerts: Boolean(prefs.claim_alerts),
        status_alerts: Boolean(prefs.status_alerts),
        watched_category_ids: safeJsonParse<string[]>(String(prefs.watched_category_ids || '[]'), []),
        updated_at: String(prefs.updated_at),
      },
    });
  });

  router.put('/preferences', requireAuth, (req, res) => {
    const parsed = notificationPrefsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: zodErrorMessage(parsed.error) });
    }

    const d = parsed.data;
    const nowIso = new Date().toISOString();
    db.prepare(
      `INSERT INTO notification_preferences (
        user_id, found_item_alerts, message_alerts, claim_alerts, status_alerts, watched_category_ids, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        found_item_alerts = excluded.found_item_alerts,
        message_alerts = excluded.message_alerts,
        claim_alerts = excluded.claim_alerts,
        status_alerts = excluded.status_alerts,
        watched_category_ids = excluded.watched_category_ids,
        updated_at = excluded.updated_at`
    ).run(
      req.user!.id,
      d.found_item_alerts ? 1 : 0,
      d.message_alerts ? 1 : 0,
      d.claim_alerts ? 1 : 0,
      d.status_alerts ? 1 : 0,
      JSON.stringify(d.watched_category_ids),
      nowIso
    );

    return res.json({
      preferences: {
        user_id: req.user!.id,
        ...d,
        updated_at: nowIso,
      },
    });
  });

  return router;
}

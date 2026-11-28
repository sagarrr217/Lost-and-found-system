import crypto from 'node:crypto';
import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { RateLimiter, requireAuth } from '../auth.js';
import type { RealtimeHub } from '../realtime.js';
import {
  dispatchNotifications,
  getPublicProfileById,
  param,
  safeJsonParse,
  zodErrorMessage,
} from '../helpers.js';
import { messageCreateSchema, moderationReportSchema } from '../validators.js';

export function createChatRouter(
  db: DatabaseSync,
  realtime: RealtimeHub,
  rateLimiter: RateLimiter
): Router {
  const router = Router();
  const msgLimit = rateLimiter.middleware(45, 60_000, 'chat-msg');

  const isBlockedBetween = (userA: string, userB: string): boolean => {
    const row = db
      .prepare(
        `SELECT 1 FROM user_blocks
         WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)`
      )
      .get(userA, userB, userB, userA);
    return Boolean(row);
  };

  const hydrateConversation = (row: Record<string, unknown>, viewerId: string) => {
    const p1 = String(row.participant_one_id);
    const p2 = String(row.participant_two_id);
    const otherId = p1 === viewerId ? p2 : p1;
    const itemType = String(row.item_type) as 'found' | 'lost';

    let itemSummary: Record<string, unknown> | null = null;
    if (itemType === 'found' && row.found_item_id) {
      const fi = db
        .prepare(
          `SELECT fi.id, fi.title, fi.reference_code, fi.status, fi.photo_urls, fi.current_keeping_location, cl.name as location_name
           FROM found_items fi
           JOIN campus_locations cl ON cl.id = fi.found_location_id
           WHERE fi.id = ?`
        )
        .get(String(row.found_item_id)) as Record<string, unknown> | undefined;

      if (fi) {
        const photos = safeJsonParse<string[]>(String(fi.photo_urls), []);
        itemSummary = {
          id: String(fi.id),
          title: String(fi.title),
          reference_code: String(fi.reference_code),
          status: String(fi.status),
          photo_url: photos[0] ?? null,
          location_name: String(fi.location_name),
          collection_location: String(fi.current_keeping_location),
        };
      }
    } else if (itemType === 'lost' && row.lost_item_id) {
      const li = db
        .prepare(
          `SELECT li.id, li.title, li.reference_code, li.status, li.photo_urls, cl.name as location_name
           FROM lost_items li
           JOIN campus_locations cl ON cl.id = li.lost_location_id
           WHERE li.id = ?`
        )
        .get(String(row.lost_item_id)) as Record<string, unknown> | undefined;

      if (li) {
        const photos = safeJsonParse<string[]>(String(li.photo_urls), []);
        itemSummary = {
          id: String(li.id),
          title: String(li.title),
          reference_code: String(li.reference_code),
          status: String(li.status),
          photo_url: photos[0] ?? null,
          location_name: String(li.location_name),
        };
      }
    }

    const unreadRow = db
      .prepare(
        `SELECT COUNT(*) as cnt FROM messages WHERE conversation_id = ? AND sender_id <> ? AND is_read = 0`
      )
      .get(String(row.id), viewerId) as { cnt: number };

    return {
      id: String(row.id),
      item_type: itemType,
      found_item_id: (row.found_item_id as string | null) || null,
      lost_item_id: (row.lost_item_id as string | null) || null,
      item_summary: itemSummary,
      participant_one_id: p1,
      participant_two_id: p2,
      other_participant: getPublicProfileById(db, otherId),
      blocked_by_user_id: (row.blocked_by_user_id as string | null) || null,
      is_blocked_between_users: Boolean(row.blocked_by_user_id) || isBlockedBetween(p1, p2),
      last_message_at: String(row.last_message_at),
      last_message_preview: String(row.last_message_preview || ''),
      unread_count: unreadRow.cnt,
      created_at: String(row.created_at),
    };
  };

  // List user's conversations
  router.get('/conversations', requireAuth, (req, res) => {
    const rows = db
      .prepare(
        `SELECT * FROM conversations
         WHERE participant_one_id = ? OR participant_two_id = ?
         ORDER BY last_message_at DESC`
      )
      .all(req.user!.id, req.user!.id) as Record<string, unknown>[];

    return res.json({
      conversations: rows.map((r) => hydrateConversation(r, req.user!.id)),
    });
  });

  // Start or get existing conversation for a specific item
  router.post('/conversations', requireAuth, (req, res) => {
    const itemType = req.body?.item_type as 'found' | 'lost' | undefined;
    const itemId = String(req.body?.item_id || '').trim();
    const targetUserId = req.body?.target_user_id ? String(req.body.target_user_id) : undefined;

    if ((itemType !== 'found' && itemType !== 'lost') || !itemId) {
      return res.status(400).json({ error: 'Valid item_type and item_id are required.' });
    }

    const itemTable = itemType === 'found' ? 'found_items' : 'lost_items';
    const item = db
      .prepare(`SELECT id, reporter_id, title FROM ${itemTable} WHERE id = ?`)
      .get(itemId) as { id: string; reporter_id: string; title: string } | undefined;

    if (!item) {
      return res.status(404).json({ error: 'Referenced item was not found.' });
    }

    const otherParticipantId =
      req.user!.id === item.reporter_id && targetUserId ? targetUserId : item.reporter_id;

    if (otherParticipantId === req.user!.id) {
      return res.status(400).json({ error: 'You cannot open a chat with yourself.' });
    }

    if (isBlockedBetween(req.user!.id, otherParticipantId)) {
      return res.status(403).json({ error: 'Messaging is unavailable because one user has blocked the other.' });
    }

    const col = itemType === 'found' ? 'found_item_id' : 'lost_item_id';
    const existing = db
      .prepare(
        `SELECT * FROM conversations
         WHERE item_type = ? AND ${col} = ?
           AND ((participant_one_id = ? AND participant_two_id = ?)
             OR (participant_one_id = ? AND participant_two_id = ?))`
      )
      .get(itemType, itemId, item.reporter_id, otherParticipantId, otherParticipantId, item.reporter_id) as
      | Record<string, unknown>
      | undefined;

    if (existing) {
      return res.json({ conversation: hydrateConversation(existing, req.user!.id) });
    }

    const id = `conv-${crypto.randomUUID()}`;
    const nowIso = new Date().toISOString();
    db.prepare(
      `INSERT INTO conversations (
        id, item_type, found_item_id, lost_item_id, participant_one_id, participant_two_id,
        last_message_at, last_message_preview, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, '', ?)`
    ).run(
      id,
      itemType,
      itemType === 'found' ? itemId : null,
      itemType === 'lost' ? itemId : null,
      item.reporter_id,
      otherParticipantId === item.reporter_id ? req.user!.id : otherParticipantId,
      nowIso,
      nowIso
    );

    const created = db.prepare('SELECT * FROM conversations WHERE id = ?').get(id) as Record<string, unknown>;
    return res.status(201).json({ conversation: hydrateConversation(created, req.user!.id) });
  });

  // Fetch messages in conversation
  router.get('/conversations/:id/messages', requireAuth, (req, res) => {
    const convId = param(req.params.id);
    const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(convId) as
      | Record<string, unknown>
      | undefined;

    if (!conv) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }

    const p1 = String(conv.participant_one_id);
    const p2 = String(conv.participant_two_id);
    if (p1 !== req.user!.id && p2 !== req.user!.id) {
      return res.status(403).json({ error: 'You are not a participant in this conversation.' });
    }

    if (req.query.markRead !== 'false') {
      const nowIso = new Date().toISOString();
      const result = db
        .prepare(
          `UPDATE messages SET is_read = 1, read_at = ?
           WHERE conversation_id = ? AND sender_id <> ? AND is_read = 0`
        )
        .run(nowIso, convId, req.user!.id);

      if (result.changes > 0) {
        const otherId = p1 === req.user!.id ? p2 : p1;
        realtime.pushToUser(otherId, {
          type: 'messages:read',
          payload: { conversation_id: convId, reader_id: req.user!.id, read_at: nowIso },
        });
      }
    }

    const messages = db
      .prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC')
      .all(convId)
      .map((m: Record<string, unknown>) => ({
        id: String(m.id),
        conversation_id: String(m.conversation_id),
        sender_id: String(m.sender_id),
        body: String(m.body),
        message_type: String(m.message_type),
        metadata: m.metadata ? safeJsonParse(String(m.metadata), null) : null,
        is_read: Boolean(m.is_read),
        read_at: (m.read_at as string | null) || null,
        created_at: String(m.created_at),
      }));

    return res.json({
      conversation: hydrateConversation(conv, req.user!.id),
      messages,
    });
  });

  // Mark conversation messages read
  router.patch('/conversations/:id/read', requireAuth, (req, res) => {
    const convId = param(req.params.id);
    const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(convId) as
      | Record<string, unknown>
      | undefined;
    if (!conv) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }
    const p1 = String(conv.participant_one_id);
    const p2 = String(conv.participant_two_id);
    if (p1 !== req.user!.id && p2 !== req.user!.id) {
      return res.status(403).json({ error: 'Forbidden.' });
    }
    const nowIso = new Date().toISOString();
    db.prepare(
      `UPDATE messages SET is_read = 1, read_at = ? WHERE conversation_id = ? AND sender_id <> ? AND is_read = 0`
    ).run(nowIso, convId, req.user!.id);

    return res.json({ success: true });
  });

  // Send message in conversation
  router.post('/conversations/:id/messages', requireAuth, msgLimit, (req, res) => {
    const convId = param(req.params.id);
    const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(convId) as
      | Record<string, unknown>
      | undefined;

    if (!conv) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }

    const p1 = String(conv.participant_one_id);
    const p2 = String(conv.participant_two_id);
    if (p1 !== req.user!.id && p2 !== req.user!.id) {
      return res.status(403).json({ error: 'You are not a participant in this conversation.' });
    }

    const otherId = p1 === req.user!.id ? p2 : p1;
    if (conv.blocked_by_user_id || isBlockedBetween(p1, p2)) {
      return res.status(403).json({ error: 'This conversation has been blocked and cannot receive new messages.' });
    }

    const parsed = messageCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: zodErrorMessage(parsed.error) });
    }

    const { body, message_type, metadata } = parsed.data;
    const msgId = `msg-${crypto.randomUUID()}`;
    const nowIso = new Date().toISOString();

    db.prepare(
      `INSERT INTO messages (id, conversation_id, sender_id, body, message_type, metadata, is_read, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
    ).run(
      msgId,
      convId,
      req.user!.id,
      body,
      message_type,
      metadata ? JSON.stringify(metadata) : null,
      nowIso
    );

    db.prepare(
      `UPDATE conversations SET last_message_at = ?, last_message_preview = ? WHERE id = ?`
    ).run(nowIso, body.slice(0, 120), convId);

    const hydratedConv = hydrateConversation(conv, req.user!.id);
    const messageObj = {
      id: msgId,
      conversation_id: convId,
      sender_id: req.user!.id,
      body,
      message_type,
      metadata: metadata ?? null,
      is_read: false,
      read_at: null,
      created_at: nowIso,
    };

    realtime.pushToUsers([p1, p2], {
      type: 'message:new',
      payload: messageObj,
    });

    const itemSummary = hydratedConv.item_summary as Record<string, unknown> | null;
    dispatchNotifications(db, realtime, {
      userIds: [otherId],
      type: 'new_message',
      title: `New message from ${req.user!.full_name}`,
      message: body.slice(0, 120),
      itemType: hydratedConv.item_type,
      itemId: (itemSummary?.id as string) ?? null,
      itemTitle: (itemSummary?.title as string) ?? null,
      itemPhotoUrl: (itemSummary?.photo_url as string) ?? null,
      actionUrl: `/messages/${convId}`,
    });

    return res.status(201).json({ message: messageObj });
  });

  // Block or unblock user in a conversation
  router.post('/conversations/:id/block', requireAuth, (req, res) => {
    const convId = param(req.params.id);
    const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(convId) as
      | Record<string, unknown>
      | undefined;

    if (!conv) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }
    const p1 = String(conv.participant_one_id);
    const p2 = String(conv.participant_two_id);
    if (p1 !== req.user!.id && p2 !== req.user!.id) {
      return res.status(403).json({ error: 'Forbidden.' });
    }
    const otherId = p1 === req.user!.id ? p2 : p1;
    const unblock = Boolean(req.body?.unblock);

    if (unblock) {
      if (conv.blocked_by_user_id === req.user!.id) {
        db.prepare('UPDATE conversations SET blocked_by_user_id = NULL WHERE id = ?').run(convId);
      }
      db.prepare('DELETE FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?').run(req.user!.id, otherId);
    } else {
      db.prepare('UPDATE conversations SET blocked_by_user_id = ? WHERE id = ?').run(req.user!.id, convId);
      db.prepare('INSERT OR IGNORE INTO user_blocks (blocker_id, blocked_id) VALUES (?, ?)').run(
        req.user!.id,
        otherId
      );
    }

    const updated = db.prepare('SELECT * FROM conversations WHERE id = ?').get(convId) as Record<
      string,
      unknown
    >;
    return res.json({ conversation: hydrateConversation(updated, req.user!.id) });
  });

  // Report suspicious item, chat, or user
  router.post('/reports', requireAuth, rateLimiter.middleware(15, 60_000, 'abuse-report'), (req, res) => {
    const parsed = moderationReportSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: zodErrorMessage(parsed.error) });
    }
    const { target_type, target_id, reason, details } = parsed.data;
    const id = `rep-${crypto.randomUUID()}`;
    const nowIso = new Date().toISOString();

    db.prepare(
      `INSERT INTO reports (id, reporter_id, target_type, target_id, reason, details, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'open', ?)`
    ).run(id, req.user!.id, target_type, target_id, reason, details, nowIso);

    if (target_type === 'found_item') {
      db.prepare('UPDATE found_items SET is_flagged = 1 WHERE id = ?').run(target_id);
    } else if (target_type === 'lost_item') {
      db.prepare('UPDATE lost_items SET is_flagged = 1 WHERE id = ?').run(target_id);
    }

    return res.status(201).json({
      success: true,
      report_id: id,
      message: 'Your safety report has been submitted for moderator review.',
    });
  });

  return router;
}

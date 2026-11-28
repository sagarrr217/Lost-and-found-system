import crypto from 'node:crypto';
import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { RateLimiter, requireAuth } from '../auth.js';
import type { RealtimeHub } from '../realtime.js';
import {
  dispatchNotifications,
  getPublicProfileById,
  isViewerAdmin,
  param,
  safeJsonParse,
  zodErrorMessage,
} from '../helpers.js';
import { claimActionSchema, claimCreateSchema } from '../validators.js';

export function createClaimsRouter(
  db: DatabaseSync,
  realtime: RealtimeHub,
  rateLimiter: RateLimiter
): Router {
  const router = Router();
  const claimLimit = rateLimiter.middleware(15, 60_000, 'claims');

  const formatClaim = (row: Record<string, unknown>) => ({
    id: String(row.id),
    found_item_id: String(row.found_item_id),
    found_item_title: (row.found_item_title as string | undefined) ?? undefined,
    found_item_photo: row.found_item_photos
      ? safeJsonParse<string[]>(String(row.found_item_photos), [])[0] ?? null
      : null,
    claimant_id: String(row.claimant_id),
    claimant: getPublicProfileById(db, String(row.claimant_id)),
    proof_details: String(row.proof_details),
    claimant_note: (row.claimant_note as string | null) || null,
    verification_question: (row.verification_question as string | null) || null,
    verification_answer: (row.verification_answer as string | null) || null,
    reviewer_note: (row.reviewer_note as string | null) || null,
    status: String(row.status),
    conversation_id: (row.conversation_id as string | null) || null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  });

  // Get claims for a found item (only visible to reporter, claimant's own claim, or admin)
  router.get('/found-item/:foundItemId', requireAuth, (req, res) => {
    const foundItemId = param(req.params.foundItemId);
    const item = db
      .prepare('SELECT id, reporter_id FROM found_items WHERE id = ?')
      .get(foundItemId) as { id: string; reporter_id: string } | undefined;

    if (!item) {
      return res.status(404).json({ error: 'Found item not found.' });
    }

    const canViewAll = item.reporter_id === req.user!.id || isViewerAdmin(req.user);
    const rows = canViewAll
      ? (db
          .prepare(
            `SELECT ic.*, fi.title as found_item_title, fi.photo_urls as found_item_photos
             FROM item_claims ic
             JOIN found_items fi ON fi.id = ic.found_item_id
             WHERE ic.found_item_id = ?
             ORDER BY ic.created_at DESC`
          )
          .all(foundItemId) as Record<string, unknown>[])
      : (db
          .prepare(
            `SELECT ic.*, fi.title as found_item_title, fi.photo_urls as found_item_photos
             FROM item_claims ic
             JOIN found_items fi ON fi.id = ic.found_item_id
             WHERE ic.found_item_id = ? AND ic.claimant_id = ?
             ORDER BY ic.created_at DESC`
          )
          .all(foundItemId, req.user!.id) as Record<string, unknown>[]);

    return res.json({ claims: rows.map(formatClaim) });
  });

  // Get claims submitted by current user OR claims needing review on user's found items
  router.get('/mine', requireAuth, (req, res) => {
    const submittedRows = db
      .prepare(
        `SELECT ic.*, fi.title as found_item_title, fi.photo_urls as found_item_photos
         FROM item_claims ic
         JOIN found_items fi ON fi.id = ic.found_item_id
         WHERE ic.claimant_id = ?
         ORDER BY ic.created_at DESC`
      )
      .all(req.user!.id) as Record<string, unknown>[];

    const incomingRows = db
      .prepare(
        `SELECT ic.*, fi.title as found_item_title, fi.photo_urls as found_item_photos
         FROM item_claims ic
         JOIN found_items fi ON fi.id = ic.found_item_id
         WHERE fi.reporter_id = ?
         ORDER BY ic.created_at DESC`
      )
      .all(req.user!.id) as Record<string, unknown>[];

    return res.json({
      submitted: submittedRows.map(formatClaim),
      incoming: incomingRows.map(formatClaim),
    });
  });

  // Submit a claim request
  router.post('/', requireAuth, claimLimit, (req, res) => {
    const parsed = claimCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: zodErrorMessage(parsed.error) });
    }

    const { found_item_id, proof_details, claimant_note } = parsed.data;
    const item = db
      .prepare('SELECT id, reporter_id, title, photo_urls, status FROM found_items WHERE id = ?')
      .get(found_item_id) as
      | { id: string; reporter_id: string; title: string; photo_urls: string; status: string }
      | undefined;

    if (!item) {
      return res.status(404).json({ error: 'Found item not found.' });
    }
    if (item.reporter_id === req.user!.id) {
      return res.status(400).json({ error: 'You cannot submit an ownership claim on your own report.' });
    }
    if (item.status === 'returned' || item.status === 'archived') {
      return res.status(400).json({ error: 'This item has already been returned or archived.' });
    }

    const existingActive = db
      .prepare(
        `SELECT id FROM item_claims WHERE found_item_id = ? AND claimant_id = ? AND status IN ('pending', 'needs_info', 'approved')`
      )
      .get(found_item_id, req.user!.id);

    if (existingActive) {
      return res.status(409).json({ error: 'You already have an active claim for this item.' });
    }

    const id = `clm-${crypto.randomUUID()}`;
    const nowIso = new Date().toISOString();

    db.prepare(
      `INSERT INTO item_claims (id, found_item_id, claimant_id, proof_details, claimant_note, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)`
    ).run(id, found_item_id, req.user!.id, proof_details, claimant_note ?? null, nowIso, nowIso);

    if (item.status === 'available') {
      db.prepare(`UPDATE found_items SET status = 'claim_pending', updated_at = ? WHERE id = ?`).run(
        nowIso,
        found_item_id
      );
    }

    const firstPhoto = safeJsonParse<string[]>(item.photo_urls, [])[0] ?? null;

    dispatchNotifications(db, realtime, {
      userIds: [item.reporter_id],
      type: 'claim_submitted',
      title: `New claim request for ${item.title}`,
      message: `${req.user!.full_name} submitted private verification details for your review.`,
      itemType: 'found',
      itemId: item.id,
      itemTitle: item.title,
      itemPhotoUrl: firstPhoto,
      actionUrl: `/found/${item.id}`,
    });

    const row = db
      .prepare(
        `SELECT ic.*, fi.title as found_item_title, fi.photo_urls as found_item_photos
         FROM item_claims ic JOIN found_items fi ON fi.id = ic.found_item_id WHERE ic.id = ?`
      )
      .get(id) as Record<string, unknown>;

    return res.status(201).json({ claim: formatClaim(row) });
  });

  // Review / respond / withdraw claim
  router.patch('/:id', requireAuth, (req, res) => {
    const claimId = param(req.params.id);
    const claim = db.prepare('SELECT * FROM item_claims WHERE id = ?').get(claimId) as
      | Record<string, unknown>
      | undefined;

    if (!claim) {
      return res.status(404).json({ error: 'Claim request not found.' });
    }

    const item = db
      .prepare('SELECT id, reporter_id, title, photo_urls, status FROM found_items WHERE id = ?')
      .get(String(claim.found_item_id)) as
      | { id: string; reporter_id: string; title: string; photo_urls: string; status: string }
      | undefined;

    if (!item) {
      return res.status(404).json({ error: 'Associated found item not found.' });
    }

    const parsed = claimActionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: zodErrorMessage(parsed.error) });
    }

    const { action, verification_question, verification_answer, reviewer_note } = parsed.data;
    const isReporter = item.reporter_id === req.user!.id || isViewerAdmin(req.user);
    const isClaimant = String(claim.claimant_id) === req.user!.id;
    const nowIso = new Date().toISOString();
    const firstPhoto = safeJsonParse<string[]>(item.photo_urls, [])[0] ?? null;

    if (action === 'approve' || action === 'reject' || action === 'request_info') {
      if (!isReporter) {
        return res.status(403).json({ error: 'Only the item finder can review claims.' });
      }
      if (item.status === 'returned' || item.status === 'archived') {
        return res.status(400).json({ error: 'This item is already returned or archived.' });
      }
    }

    if (action === 'answer_question' || action === 'withdraw') {
      if (!isClaimant) {
        return res.status(403).json({ error: 'Only the claimant can perform this action.' });
      }
    }

    if (action === 'request_info') {
      if (!verification_question || verification_question.length < 5) {
        return res.status(400).json({ error: 'Please enter a verification question (at least 5 characters).' });
      }
      db.prepare(
        `UPDATE item_claims SET status = 'needs_info', verification_question = ?, updated_at = ? WHERE id = ?`
      ).run(verification_question, nowIso, claimId);

      dispatchNotifications(db, realtime, {
        userIds: [String(claim.claimant_id)],
        type: 'claim_question',
        title: `Verification question for ${item.title}`,
        message: verification_question,
        itemType: 'found',
        itemId: item.id,
        itemTitle: item.title,
        itemPhotoUrl: firstPhoto,
        actionUrl: `/found/${item.id}`,
      });
    } else if (action === 'answer_question') {
      if (!verification_answer || verification_answer.length < 2) {
        return res.status(400).json({ error: 'Please enter your answer to the verification question.' });
      }
      db.prepare(
        `UPDATE item_claims SET status = 'pending', verification_answer = ?, updated_at = ? WHERE id = ?`
      ).run(verification_answer, nowIso, claimId);

      dispatchNotifications(db, realtime, {
        userIds: [item.reporter_id],
        type: 'claim_response',
        title: `Verification reply for ${item.title}`,
        message: `${req.user!.full_name} replied: "${verification_answer.slice(0, 100)}"`,
        itemType: 'found',
        itemId: item.id,
        itemTitle: item.title,
        itemPhotoUrl: firstPhoto,
        actionUrl: `/found/${item.id}`,
      });
    } else if (action === 'approve') {
      // Auto-create or reuse private conversation between finder and claimant
      let conv = db
        .prepare(
          `SELECT id FROM conversations
           WHERE item_type = 'found' AND found_item_id = ?
             AND ((participant_one_id = ? AND participant_two_id = ?)
               OR (participant_one_id = ? AND participant_two_id = ?))`
        )
        .get(
          item.id,
          item.reporter_id,
          String(claim.claimant_id),
          String(claim.claimant_id),
          item.reporter_id
        ) as { id: string } | undefined;

      let convId = conv?.id;
      if (!convId) {
        convId = `conv-${crypto.randomUUID()}`;
        const intro = 'Claim approved! Let us coordinate safe collection on campus.';
        db.prepare(
          `INSERT INTO conversations (
            id, item_type, found_item_id, participant_one_id, participant_two_id, last_message_at, last_message_preview, created_at
          ) VALUES (?, 'found', ?, ?, ?, ?, ?, ?)`
        ).run(convId, item.id, item.reporter_id, String(claim.claimant_id), nowIso, intro, nowIso);

        db.prepare(
          `INSERT INTO messages (id, conversation_id, sender_id, body, message_type, is_read, created_at)
           VALUES (?, ?, ?, ?, 'system', 0, ?)`
        ).run(`msg-${crypto.randomUUID()}`, convId, req.user!.id, intro, nowIso);
      }

      db.prepare(
        `UPDATE item_claims SET status = 'approved', reviewer_note = ?, conversation_id = ?, updated_at = ? WHERE id = ?`
      ).run(reviewer_note ?? 'Ownership verified.', convId, nowIso, claimId);

      db.prepare(`UPDATE found_items SET status = 'claim_pending', updated_at = ? WHERE id = ?`).run(nowIso, item.id);

      dispatchNotifications(db, realtime, {
        userIds: [String(claim.claimant_id)],
        type: 'claim_approved',
        title: `Claim approved: ${item.title}`,
        message: 'Your ownership details were verified. Open Messages to arrange collection.',
        itemType: 'found',
        itemId: item.id,
        itemTitle: item.title,
        itemPhotoUrl: firstPhoto,
        actionUrl: `/messages/${convId}`,
      });
    } else if (action === 'reject') {
      db.prepare(
        `UPDATE item_claims SET status = 'rejected', reviewer_note = ?, updated_at = ? WHERE id = ?`
      ).run(reviewer_note ?? 'Verification details did not match.', nowIso, claimId);

      const remainingActive = db
        .prepare(
          `SELECT COUNT(*) as c FROM item_claims WHERE found_item_id = ? AND status IN ('pending', 'needs_info', 'approved')`
        )
        .get(item.id) as { c: number };

      if (remainingActive.c === 0 && item.status === 'claim_pending') {
        db.prepare(`UPDATE found_items SET status = 'available', updated_at = ? WHERE id = ?`).run(nowIso, item.id);
      }

      dispatchNotifications(db, realtime, {
        userIds: [String(claim.claimant_id)],
        type: 'claim_rejected',
        title: `Claim update: ${item.title}`,
        message: reviewer_note || 'The finder could not verify ownership from the details provided.',
        itemType: 'found',
        itemId: item.id,
        itemTitle: item.title,
        itemPhotoUrl: firstPhoto,
        actionUrl: `/found/${item.id}`,
      });
    } else if (action === 'withdraw') {
      db.prepare(`UPDATE item_claims SET status = 'withdrawn', updated_at = ? WHERE id = ?`).run(nowIso, claimId);
      const remainingActive = db
        .prepare(
          `SELECT COUNT(*) as c FROM item_claims WHERE found_item_id = ? AND status IN ('pending', 'needs_info', 'approved')`
        )
        .get(item.id) as { c: number };
      if (remainingActive.c === 0 && item.status === 'claim_pending') {
        db.prepare(`UPDATE found_items SET status = 'available', updated_at = ? WHERE id = ?`).run(nowIso, item.id);
      }
    }

    const updated = db
      .prepare(
        `SELECT ic.*, fi.title as found_item_title, fi.photo_urls as found_item_photos
         FROM item_claims ic JOIN found_items fi ON fi.id = ic.found_item_id WHERE ic.id = ?`
      )
      .get(claimId) as Record<string, unknown>;

    const formatted = formatClaim(updated);
    realtime.pushToUsers([item.reporter_id, String(claim.claimant_id)], {
      type: 'claim:updated',
      payload: formatted,
    });

    return res.json({ claim: formatted });
  });

  return router;
}

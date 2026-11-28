import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { RateLimiter, requireAuth } from '../auth.js';

const ALLOWED_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

export function createUploadsRouter(uploadsDir: string, rateLimiter: RateLimiter): Router {
  const router = Router();
  fs.mkdirSync(uploadsDir, { recursive: true });

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadsDir),
    filename: (_req, file, cb) => {
      const ext = ALLOWED_MIME[file.mimetype] || '.jpg';
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  });

  const upload = multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024, files: 5 },
    fileFilter: (_req, file, cb) => {
      if (!ALLOWED_MIME[file.mimetype]) {
        cb(new Error('Only JPEG, PNG, WebP, and GIF images are allowed.'));
        return;
      }
      cb(null, true);
    },
  });

  router.post(
    '/',
    requireAuth,
    rateLimiter.middleware(30, 60_000, 'upload'),
    (req, res) => {
      upload.array('photos', 5)(req, res, (err) => {
        if (err) {
          return res.status(400).json({ error: err.message || 'File upload failed.' });
        }
        const files = (req.files as Express.Multer.File[]) || [];
        if (files.length === 0) {
          return res.status(400).json({ error: 'No image files received.' });
        }
        const urls = files.map((f) => `/uploads/${path.basename(f.path)}`);
        return res.status(201).json({ urls });
      });
    }
  );

  return router;
}

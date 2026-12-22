import { Router } from 'express';
import { uuidParam, authOr401, parseOr400, sendError } from '../services/feed-common';
import { enforceContentLimit } from '../middleware/content-rate-limit';
import { uploadUrlSchema } from '../contracts/posts';
import { completeUpload, createUploadUrl, getMediaStatus } from '../services/media.service';

export const mediaRouter = Router();
mediaRouter.param('id', uuidParam);

// POST /api/media/upload-url - signed URL for a DIRECT browser/app upload (JPEG/PNG/WebP, max 5 MB)
mediaRouter.post('/upload-url', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    const body = parseOr400(uploadUrlSchema, req.body, res);
    if (!body) return;
    if (!(await enforceContentLimit(res, 'upload', ctx.userId))) return;
    res.status(201).json(await createUploadUrl(ctx.userId, body));
  } catch (err) {
    sendError(res, err);
  }
});

// POST /api/media/:id/complete - call after the PUT finishes; queues the scan + resize job
mediaRouter.post('/:id/complete', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    res.status(202).json(await completeUpload(ctx.userId, req.params['id']!));
  } catch (err) {
    sendError(res, err);
  }
});

// GET /api/media/:id - poll until status = ready | rejected
mediaRouter.get('/:id', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    res.json(await getMediaStatus(ctx.userId, req.params['id']!));
  } catch (err) {
    sendError(res, err);
  }
});

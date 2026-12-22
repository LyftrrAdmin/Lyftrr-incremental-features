import { Router } from 'express';
import { authOr401, parseOr400, sendError } from '../services/feed-common';
import { bookmarksQuerySchema } from '../contracts/feed';
import { listBookmarks } from '../services/engagement.service';

export const bookmarksRouter = Router();

// GET /api/bookmarks?type=article|post|all - "Saved Articles"
bookmarksRouter.get('/', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    const q = parseOr400(bookmarksQuerySchema, req.query, res, 'query');
    if (!q) return;
    res.json(await listBookmarks(ctx.userId, q));
  } catch (err) {
    sendError(res, err);
  }
});

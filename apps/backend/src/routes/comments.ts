import { Router } from 'express';
import { checkIsAdmin } from '../lib/require-admin';
import { uuidParam, authOr401, getUserName, parseOr400, sendError } from '../services/feed-common';
import { enforceContentLimit } from '../middleware/content-rate-limit';
import { commentBodySchema, commentsQuerySchema, reportSchema } from '../contracts/posts';
import { getDb } from '../db';
import { postComments } from '../db/schema';
import { eq } from 'drizzle-orm';
import { addComment, deleteComment, listReplies, toggleCommentLike } from '../services/comment.service';
import { reportContent } from '../services/moderation.service';
import { notFound } from '../services/feed-common';

export const commentsRouter = Router();
commentsRouter.param('id', uuidParam);

commentsRouter.post('/:id/like', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    if (!(await enforceContentLimit(res, 'like', ctx.userId))) return;
    res.json(await toggleCommentLike(ctx.userId, await getUserName(ctx.userId), req.params['id']!));
  } catch (err) {
    sendError(res, err);
  }
});

commentsRouter.get('/:id/replies', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    const q = parseOr400(commentsQuerySchema, req.query, res, 'query');
    if (!q) return;
    res.json(await listReplies(ctx.userId, req.params['id']!, q.cursor, q.limit));
  } catch (err) {
    sendError(res, err);
  }
});

commentsRouter.post('/:id/replies', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    const body = parseOr400(commentBodySchema, req.body, res);
    if (!body) return;
    if (!(await enforceContentLimit(res, 'comment', ctx.userId))) return;
    const [parent] = await getDb().select({ post_id: postComments.post_id }).from(postComments).where(eq(postComments.id, req.params['id']!)).limit(1);
    if (!parent) throw notFound('comment_not_found');
    res.status(201).json(await addComment(ctx.userId, await getUserName(ctx.userId), parent.post_id, body.body, req.params['id']!));
  } catch (err) {
    sendError(res, err);
  }
});

commentsRouter.delete('/:id', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    await deleteComment(ctx.userId, req.params['id']!, await checkIsAdmin(req));
    res.status(204).end();
  } catch (err) {
    sendError(res, err);
  }
});

commentsRouter.post('/:id/report', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    const body = parseOr400(reportSchema, req.body, res);
    if (!body) return;
    if (!(await enforceContentLimit(res, 'report', ctx.userId))) return;
    res.status(201).json(await reportContent(ctx.userId, 'comment', req.params['id']!, body));
  } catch (err) {
    sendError(res, err);
  }
});

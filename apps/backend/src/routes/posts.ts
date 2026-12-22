import { Router } from 'express';
import { checkIsAdmin } from '../lib/require-admin';
import { uuidParam, authOr401, getUserName, parseOr400, sendError } from '../services/feed-common';
import { enforceContentLimit } from '../middleware/content-rate-limit';
import { mineQuerySchema } from '../contracts/feed';
import {
  commentBodySchema, commentsQuerySchema, createPostSchema, pollVoteSchema, reportSchema, shareSchema, updatePostSchema,
} from '../contracts/posts';
import { createPost, deletePost, getPost, listMine, updatePost } from '../services/post.service';
import { toggleBookmark, toggleLike, votePoll } from '../services/engagement.service';
import { addComment, listComments } from '../services/comment.service';
import { reportContent } from '../services/moderation.service';
import { sharePost } from '../services/share.service';

export const postsRouter = Router();
postsRouter.param('id', uuidParam);

// POST /api/posts - create a post (publish now, schedule, or save as draft)
postsRouter.post('/', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    const body = parseOr400(createPostSchema, req.body, res);
    if (!body) return;
    if (!(await enforceContentLimit(res, 'post', ctx.userId))) return;
    res.status(201).json(await createPost(ctx.userId, body));
  } catch (err) {
    sendError(res, err);
  }
});

// GET /api/posts/mine?status=&kind= - my drafts / scheduled / published (must stay above /:id)
postsRouter.get('/mine', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    const q = parseOr400(mineQuerySchema, req.query, res, 'query');
    if (!q) return;
    res.json(await listMine(ctx.userId, q));
  } catch (err) {
    sendError(res, err);
  }
});

postsRouter.get('/:id', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    res.json(await getPost(ctx.userId, req.params['id']!, await checkIsAdmin(req)));
  } catch (err) {
    sendError(res, err);
  }
});

postsRouter.patch('/:id', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    const body = parseOr400(updatePostSchema, req.body, res);
    if (!body) return;
    res.json(await updatePost(ctx.userId, req.params['id']!, body));
  } catch (err) {
    sendError(res, err);
  }
});

postsRouter.delete('/:id', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    await deletePost(ctx.userId, req.params['id']!, await checkIsAdmin(req));
    res.status(204).end();
  } catch (err) {
    sendError(res, err);
  }
});

postsRouter.post('/:id/like', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    if (!(await enforceContentLimit(res, 'like', ctx.userId))) return;
    res.json(await toggleLike(ctx.userId, await getUserName(ctx.userId), req.params['id']!));
  } catch (err) {
    sendError(res, err);
  }
});

postsRouter.post('/:id/bookmark', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    if (!(await enforceContentLimit(res, 'like', ctx.userId))) return;
    res.json(await toggleBookmark(ctx.userId, req.params['id']!));
  } catch (err) {
    sendError(res, err);
  }
});

postsRouter.post('/:id/share', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    const body = parseOr400(shareSchema, req.body, res);
    if (!body) return;
    if (!(await enforceContentLimit(res, 'like', ctx.userId))) return;
    res.json(await sharePost(ctx.userId, await getUserName(ctx.userId), req.params['id']!, body.channel));
  } catch (err) {
    sendError(res, err);
  }
});

postsRouter.post('/:id/report', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    const body = parseOr400(reportSchema, req.body, res);
    if (!body) return;
    if (!(await enforceContentLimit(res, 'report', ctx.userId))) return;
    res.status(201).json(await reportContent(ctx.userId, 'post', req.params['id']!, body));
  } catch (err) {
    sendError(res, err);
  }
});

postsRouter.post('/:id/poll/vote', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    const body = parseOr400(pollVoteSchema, req.body, res);
    if (!body) return;
    if (!(await enforceContentLimit(res, 'like', ctx.userId))) return;
    res.json({ poll: await votePoll(ctx.userId, req.params['id']!, body.option_id) });
  } catch (err) {
    sendError(res, err);
  }
});

postsRouter.get('/:id/comments', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    const q = parseOr400(commentsQuerySchema, req.query, res, 'query');
    if (!q) return;
    res.json(await listComments(ctx.userId, req.params['id']!, q.cursor, q.limit));
  } catch (err) {
    sendError(res, err);
  }
});

postsRouter.post('/:id/comments', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    const body = parseOr400(commentBodySchema, req.body, res);
    if (!body) return;
    if (!(await enforceContentLimit(res, 'comment', ctx.userId))) return;
    res.status(201).json(await addComment(ctx.userId, await getUserName(ctx.userId), req.params['id']!, body.body));
  } catch (err) {
    sendError(res, err);
  }
});

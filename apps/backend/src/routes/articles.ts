import { Router } from 'express';
import { checkIsAdmin } from '../lib/require-admin';
import { uuidParam, authOr401, clientIp, parseOr400, sendError } from '../services/feed-common';
import { articleVisitSchema, createArticleSchema, publicArticleQuerySchema, updateArticleSchema } from '../contracts/articles';
import { createArticle, getArticleBySlug, getPreview, getPublicArticle, publishArticle, recordArticleVisit, updateArticle } from '../services/article.service';

export const articlesRouter = Router();
articlesRouter.param('id', uuidParam);

// GET /api/articles/:slug/public - NO AUTH. Safe fields + Open Graph data. ?ref= records a share visit.
articlesRouter.get('/:slug/public', async (req, res) => {
  try {
    const q = parseOr400(publicArticleQuerySchema, req.query, res, 'query');
    if (!q) return;
    const article = await getPublicArticle(req.params['slug']!, q.ref, clientIp(req), String(req.headers['user-agent'] ?? ''));
    res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    res.json(article);
  } catch (err) {
    sendError(res, err);
  }
});

// POST /api/articles/:slug/visit { ref } - NO AUTH. Called by the visitor's browser when the page URL carries ?ref=.
articlesRouter.post('/:slug/visit', async (req, res) => {
  try {
    const body = parseOr400(articleVisitSchema, req.body, res);
    if (!body) return;
    await recordArticleVisit(req.params['slug']!, body.ref, clientIp(req), String(req.headers['user-agent'] ?? ''));
    res.status(204).end();
  } catch (err) {
    sendError(res, err);
  }
});

// POST /api/articles - create a draft (verified Lifters)
articlesRouter.post('/', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    const body = parseOr400(createArticleSchema, req.body, res);
    if (!body) return;
    res.status(201).json(await createArticle(ctx.userId, ctx.userType, body));
  } catch (err) {
    sendError(res, err);
  }
});

articlesRouter.patch('/:id', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    const body = parseOr400(updateArticleSchema, req.body, res);
    if (!body) return;
    res.json(await updateArticle(ctx.userId, req.params['id']!, body));
  } catch (err) {
    sendError(res, err);
  }
});

articlesRouter.post('/:id/publish', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    res.json(await publishArticle(ctx.userId, ctx.userType, req.params['id']!));
  } catch (err) {
    sendError(res, err);
  }
});

// GET /api/articles/:id/preview - author only
articlesRouter.get('/:id/preview', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    res.json(await getPreview(ctx.userId, req.params['id']!));
  } catch (err) {
    sendError(res, err);
  }
});

// GET /api/articles/:slug - signed-in read with the viewer's like/bookmark state
articlesRouter.get('/:slug', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    res.json(await getArticleBySlug(ctx.userId, req.params['slug']!, () => checkIsAdmin(req)));
  } catch (err) {
    sendError(res, err);
  }
});

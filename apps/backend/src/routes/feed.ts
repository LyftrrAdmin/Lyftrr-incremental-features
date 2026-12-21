import { Router } from 'express';
import { authOr401, FeedError, parseOr400, sendError } from '../services/feed-common';
import { assertCanWriteArticles } from '../services/article.service';
import { enforceContentLimit } from '../middleware/content-rate-limit';
import { feedQuerySchema, impressionsSchema, suggestionsQuerySchema, trendingQuerySchema } from '../contracts/feed';
import { getFeed, getTrendingArticles } from '../services/feed.service';
import { getMyAnalytics } from '../services/analytics.service';
import { getSuggestions } from '../services/suggestions.service';
import { recordImpressions } from '../services/engagement.service';

export const feedRouter = Router();

// GET /api/feed?tab=for-you|posts|articles&cursor=&limit=
feedRouter.get('/', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    const q = parseOr400(feedQuerySchema, req.query, res, 'query');
    if (!q) return;
    res.json(await getFeed(ctx.userId, q.tab, q.cursor, q.limit));
  } catch (err) {
    sendError(res, err);
  }
});

// GET /api/feed/trending?type=articles&range=7d
feedRouter.get('/trending', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    const q = parseOr400(trendingQuerySchema, req.query, res, 'query');
    if (!q) return;
    res.json({ range: q.range, items: await getTrendingArticles(q.limit) });
  } catch (err) {
    sendError(res, err);
  }
});

// GET /api/feed/permissions - what the UI may offer this user (no guessing from Clerk metadata)
feedRouter.get('/permissions', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    let canWriteArticles = true;
    try {
      await assertCanWriteArticles(ctx.userId, ctx.userType);
    } catch (err) {
      if (!(err instanceof FeedError)) throw err;
      canWriteArticles = false;
    }
    res.json({ can_write_articles: canWriteArticles });
  } catch (err) {
    sendError(res, err);
  }
});

// GET /api/feed/analytics/me
feedRouter.get('/analytics/me', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    res.json(await getMyAnalytics(ctx.userId));
  } catch (err) {
    sendError(res, err);
  }
});

// GET /api/feed/suggestions - Risers (+Connect) and Lifters (View Profile) with % Match
feedRouter.get('/suggestions', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    const q = parseOr400(suggestionsQuerySchema, req.query, res, 'query');
    if (!q) return;
    res.json(await getSuggestions(ctx, q.limit));
  } catch (err) {
    sendError(res, err);
  }
});

// POST /api/feed/impressions { post_ids: [...] } - batch, de-duplicated per viewer/post/day
feedRouter.post('/impressions', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    const body = parseOr400(impressionsSchema, req.body, res);
    if (!body) return;
    if (!(await enforceContentLimit(res, 'impression', ctx.userId))) return;
    res.json({ recorded: await recordImpressions(ctx.userId, body.post_ids) });
  } catch (err) {
    sendError(res, err);
  }
});

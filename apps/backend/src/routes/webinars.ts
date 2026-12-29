import { Router } from 'express';
import { authenticateTrajectoryRequest } from '../middleware/trajectory-auth';
import { enforceContentLimit } from '../middleware/content-rate-limit';
import { authOr401, clientIp, parseOr400, sendError, uuidParam } from '../services/feed-common';
import {
  cancelWebinarSchema, createWebinarSchema, joinWebinarSchema, listWebinarsQuerySchema, mineQuerySchema, peopleQuerySchema, registerWebinarSchema, teamsLinkSchema,
  updateWebinarSchema,
} from '../contracts/webinars';
import { generateTeamsLink, teamsLinkAvailable } from '../services/webinar-teams.service';
import {
  calendarFile, cancelWebinar, createWebinar, getRegistrationByToken, getWebinarBySlug, getWebinarForHost, getWebinarRoomPass, hostPermission,
  joinWebinar, listMine, listRegistrants, listWebinars, lyftrrVideoAvailable, publishWebinar, registerForWebinar, unregisterFromWebinar,
  updateWebinar,
} from '../services/webinar.service';
import { getWebinarPeople } from '../services/webinar-people.service';

export const webinarsRouter = Router();
webinarsRouter.param('id', uuidParam);

/** Signed-in user if the request carries a valid session, otherwise null. Public routes never 401. */
async function optionalViewer(req: Parameters<typeof authenticateTrajectoryRequest>[0]) {
  try {
    return await authenticateTrajectoryRequest(req);
  } catch {
    return null;
  }
}

// ── public ────────────────────────────────────────────────────────────────

// GET /api/webinars?phase=upcoming|past&q=&tag=&cursor=&limit=  (no auth; viewer flags appear when signed in)
webinarsRouter.get('/', async (req, res) => {
  try {
    const q = parseOr400(listWebinarsQuerySchema, req.query, res, 'query');
    if (!q) return;
    const viewer = await optionalViewer(req);
    res.json(await listWebinars(viewer?.userId ?? null, q));
  } catch (err) {
    sendError(res, err);
  }
});

// GET /api/webinars/s/:slug  (no auth)
webinarsRouter.get('/s/:slug', async (req, res) => {
  try {
    const viewer = await optionalViewer(req);
    res.json(await getWebinarBySlug(viewer?.userId ?? null, req.params['slug']!));
  } catch (err) {
    sendError(res, err);
  }
});

// GET /api/webinars/s/:slug/calendar.ics  (no auth) - "Add to calendar"
webinarsRouter.get('/s/:slug/calendar.ics', async (req, res) => {
  try {
    const f = await calendarFile(req.params['slug']!);
    res.set('Content-Type', 'text/calendar; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="${f.filename}"`);
    res.send(f.body);
  } catch (err) {
    sendError(res, err);
  }
});

// GET /api/webinars/registration/:token  (no auth) - guest confirmation / join page
webinarsRouter.get('/registration/:token', async (req, res) => {
  try {
    res.json(await getRegistrationByToken(req.params['token']!));
  } catch (err) {
    sendError(res, err);
  }
});

// ── signed-in ─────────────────────────────────────────────────────────────

// GET /api/webinars/permissions -> { can_host, reason, teams_link_available }
webinarsRouter.get('/permissions', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    res.json({
      ...(await hostPermission(ctx.userId, ctx.userType)),
      teams_link_available: teamsLinkAvailable(),
      lyftrr_video_available: lyftrrVideoAvailable(),
    });
  } catch (err) {
    sendError(res, err);
  }
});

// GET /api/webinars/people?limit= -> { webinar_people, journey_people }
// People the viewer can connect with: from their webinars, then from similar career journeys.
webinarsRouter.get('/people', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    const q = parseOr400(peopleQuerySchema, req.query, res, 'query');
    if (!q) return;
    res.json(await getWebinarPeople(ctx, q.limit));
  } catch (err) {
    sendError(res, err);
  }
});

// POST /api/webinars/teams-link {title, starts_at, duration_minutes} -> { join_url, invited_email }
// Creates a Teams meeting (organiser: TEAMS_ORGANIZER_UPN) with the caller as required attendee.
webinarsRouter.post('/teams-link', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    const body = parseOr400(teamsLinkSchema, req.body, res);
    if (!body) return;
    if (!(await enforceContentLimit(res, 'webinar_teams_link', ctx.userId))) return;
    res.status(201).json(await generateTeamsLink(ctx.userId, ctx.userType, body));
  } catch (err) {
    sendError(res, err);
  }
});

// GET /api/webinars/mine?role=hosting|registered
webinarsRouter.get('/mine', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    const q = parseOr400(mineQuerySchema, req.query, res, 'query');
    if (!q) return;
    res.json(await listMine(ctx.userId, q.role, q.limit));
  } catch (err) {
    sendError(res, err);
  }
});

// POST /api/webinars - create a draft (verified Lifters / admins)
webinarsRouter.post('/', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    const body = parseOr400(createWebinarSchema, req.body, res);
    if (!body) return;
    if (!(await enforceContentLimit(res, 'webinar_create', ctx.userId))) return;
    res.status(201).json(await createWebinar(ctx.userId, ctx.userType, body));
  } catch (err) {
    sendError(res, err);
  }
});

// GET /api/webinars/:id - host's full view (includes the private join link)
webinarsRouter.get('/:id', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    res.json(await getWebinarForHost(ctx.userId, req.params['id']!));
  } catch (err) {
    sendError(res, err);
  }
});

webinarsRouter.patch('/:id', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    const body = parseOr400(updateWebinarSchema, req.body, res);
    if (!body) return;
    res.json(await updateWebinar(ctx.userId, req.params['id']!, body));
  } catch (err) {
    sendError(res, err);
  }
});

webinarsRouter.post('/:id/publish', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    res.json(await publishWebinar(ctx.userId, ctx.userType, req.params['id']!));
  } catch (err) {
    sendError(res, err);
  }
});

webinarsRouter.post('/:id/cancel', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    const body = parseOr400(cancelWebinarSchema, req.body, res);
    if (!body) return;
    res.json(await cancelWebinar(ctx.userId, req.params['id']!, body.reason, false));
  } catch (err) {
    sendError(res, err);
  }
});

webinarsRouter.get('/:id/registrants', async (req, res) => {
  try {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    res.json(await listRegistrants(ctx.userId, req.params['id']!));
  } catch (err) {
    sendError(res, err);
  }
});

// ── registration (signed-in OR guest) ─────────────────────────────────────

// POST /api/webinars/:id/register  body {} when signed in, or { name, email } for off-platform registrants
webinarsRouter.post('/:id/register', async (req, res) => {
  try {
    const body = parseOr400(registerWebinarSchema, req.body, res);
    if (!body) return;
    const viewer = await optionalViewer(req);
    if (!(await enforceContentLimit(res, 'webinar_register', viewer?.userId ?? `ip:${clientIp(req)}`))) return;
    res.status(201).json(await registerForWebinar(req.params['id']!, { viewerId: viewer?.userId ?? null, name: body.name, email: body.email, ref: body.ref }));
  } catch (err) {
    sendError(res, err);
  }
});

// POST /api/webinars/:id/unregister  body {} when signed in, or { token } for guests
webinarsRouter.post('/:id/unregister', async (req, res) => {
  try {
    const body = parseOr400(joinWebinarSchema, req.body, res);
    if (!body) return;
    const viewer = await optionalViewer(req);
    res.json(await unregisterFromWebinar(req.params['id']!, viewer?.userId ?? null, body.token));
  } catch (err) {
    sendError(res, err);
  }
});

// POST /api/webinars/:id/join  body {} when signed in, or { token } for guests -> { join_url } inside the join window
webinarsRouter.post('/:id/join', async (req, res) => {
  try {
    const body = parseOr400(joinWebinarSchema, req.body, res);
    if (!body) return;
    const viewer = await optionalViewer(req);
    res.set('Cache-Control', 'no-store');
    res.json(await joinWebinar(req.params['id']!, viewer?.userId ?? null, body.token));
  } catch (err) {
    sendError(res, err);
  }
});

// POST /api/webinars/:id/room  body {} when signed in, or { token } for guests
//   -> 100ms pass for the built-in room { auth_token, role, user_name, webinar } inside the join window
webinarsRouter.post('/:id/room', async (req, res) => {
  try {
    const body = parseOr400(joinWebinarSchema, req.body, res);
    if (!body) return;
    const viewer = await optionalViewer(req);
    res.set('Cache-Control', 'no-store');
    res.json(await getWebinarRoomPass(req.params['id']!, viewer?.userId ?? null, body.token));
  } catch (err) {
    sendError(res, err);
  }
});

import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { authenticateTrajectoryRequest, requireRiserOrBoth } from '../middleware/trajectory-auth';
import { listCompatiblePeers } from '../services/peer-match.service';
import {
  sendConnectRequest,
  respondToConnectRequest,
  listConnectRequests,
  listConnections,
  CannotConnectSelfError,
  PeerNotFoundError,
  AlreadyConnectedError,
  PreviouslyDeclinedError,
  ConnectRequestNotFoundError,
  ConnectRequestNotPendingError,
} from '../services/peer-connect.service';
import {
  sendPeerMessage,
  getPeerMessages,
  ConnectionNotFoundError,
  NotAParticipantError,
  ConnectionNotAcceptedError,
} from '../services/peer-messages.service';
import {
  sendConnectRequestSchema,
  respondToConnectRequestSchema,
  sendPeerMessageSchema,
} from '../contracts/peer-connect';

export const peerConnectRouter = Router();

async function authOr401(req: Request, res: Response) {
  const ctx = await authenticateTrajectoryRequest(req);
  if (!ctx) {
    res.status(401).json({ error: 'unauthorized' });
    return null;
  }
  return ctx;
}

const pageQuerySchema = z.object({
  page:  z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

// GET /api/peer-connect/peers — compatible-peer discovery, scored + paginated
peerConnectRouter.get('/peers', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;
  if (!requireRiserOrBoth(ctx)) {
    res.status(403).json({ error: 'riser_only' });
    return;
  }

  const queryParse = pageQuerySchema.safeParse(req.query);
  if (!queryParse.success) {
    res.status(400).json({ error: 'invalid_query', issues: queryParse.error.issues });
    return;
  }

  try {
    const result = await listCompatiblePeers(ctx.userId, queryParse.data);
    res.json(result);
  } catch {
    res.status(500).json({ error: 'internal_error' });
  }
});

// POST /api/peer-connect/requests — send a connect request
peerConnectRouter.post('/requests', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;

  const bodyParse = sendConnectRequestSchema.safeParse(req.body ?? {});
  if (!bodyParse.success) {
    res.status(400).json({ error: 'validation_error', issues: bodyParse.error.issues });
    return;
  }

  try {
    const result = await sendConnectRequest(ctx.userId, bodyParse.data.recipient_id);
    res.status(201).json(result);
  } catch (err) {
    if (err instanceof CannotConnectSelfError) {
      res.status(400).json({ error: 'cannot_connect_self' });
      return;
    }
    if (err instanceof PeerNotFoundError) {
      res.status(404).json({ error: 'peer_not_found' });
      return;
    }
    if (err instanceof AlreadyConnectedError) {
      res.status(409).json({ error: 'already_connected', status: err.status });
      return;
    }
    if (err instanceof PreviouslyDeclinedError) {
      res.status(409).json({ error: 'previously_declined' });
      return;
    }
    res.status(500).json({ error: 'internal_error' });
  }
});

const listRequestsQuerySchema = z.object({
  direction: z.enum(['incoming', 'outgoing']),
});

// GET /api/peer-connect/requests?direction=incoming|outgoing — pending requests
peerConnectRouter.get('/requests', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;

  const queryParse = listRequestsQuerySchema.safeParse(req.query);
  if (!queryParse.success) {
    res.status(400).json({ error: 'invalid_query', issues: queryParse.error.issues });
    return;
  }

  try {
    const requests = await listConnectRequests(ctx.userId, queryParse.data.direction);
    res.json({ requests });
  } catch {
    res.status(500).json({ error: 'internal_error' });
  }
});

// PATCH /api/peer-connect/requests/:id — accept or decline an incoming request
peerConnectRouter.patch('/requests/:id', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;

  const idParse = z.string().uuid().safeParse(req.params.id);
  if (!idParse.success) {
    res.status(400).json({ error: 'invalid_request_id' });
    return;
  }

  const bodyParse = respondToConnectRequestSchema.safeParse(req.body ?? {});
  if (!bodyParse.success) {
    res.status(400).json({ error: 'validation_error', issues: bodyParse.error.issues });
    return;
  }

  try {
    const result = await respondToConnectRequest(ctx.userId, idParse.data, bodyParse.data.decision);
    res.json(result);
  } catch (err) {
    if (err instanceof ConnectRequestNotFoundError) {
      res.status(404).json({ error: 'connect_request_not_found' });
      return;
    }
    if (err instanceof ConnectRequestNotPendingError) {
      res.status(409).json({ error: 'connect_request_not_pending', status: err.status });
      return;
    }
    res.status(500).json({ error: 'internal_error' });
  }
});

// GET /api/peer-connect/connections — accepted connections
peerConnectRouter.get('/connections', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;

  try {
    const connections = await listConnections(ctx.userId);
    res.json({ connections });
  } catch {
    res.status(500).json({ error: 'internal_error' });
  }
});

// GET /api/peer-connect/connections/:id/messages
peerConnectRouter.get('/connections/:id/messages', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;

  const idParse = z.string().uuid().safeParse(req.params.id);
  if (!idParse.success) {
    res.status(400).json({ error: 'invalid_connection_id' });
    return;
  }

  const queryParse = pageQuerySchema.safeParse(req.query);
  if (!queryParse.success) {
    res.status(400).json({ error: 'invalid_query', issues: queryParse.error.issues });
    return;
  }

  try {
    const result = await getPeerMessages(ctx.userId, idParse.data, queryParse.data);
    res.json(result);
  } catch (err) {
    if (err instanceof ConnectionNotFoundError) {
      res.status(404).json({ error: 'connection_not_found' });
      return;
    }
    if (err instanceof NotAParticipantError) {
      res.status(403).json({ error: 'not_a_participant' });
      return;
    }
    if (err instanceof ConnectionNotAcceptedError) {
      res.status(409).json({ error: 'connection_not_accepted', status: err.status });
      return;
    }
    res.status(500).json({ error: 'internal_error' });
  }
});

// POST /api/peer-connect/connections/:id/messages
peerConnectRouter.post('/connections/:id/messages', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;

  const idParse = z.string().uuid().safeParse(req.params.id);
  if (!idParse.success) {
    res.status(400).json({ error: 'invalid_connection_id' });
    return;
  }

  const bodyParse = sendPeerMessageSchema.safeParse(req.body ?? {});
  if (!bodyParse.success) {
    res.status(400).json({ error: 'validation_error', issues: bodyParse.error.issues });
    return;
  }

  try {
    const message = await sendPeerMessage(ctx.userId, idParse.data, bodyParse.data.content);
    res.status(201).json(message);
  } catch (err) {
    if (err instanceof ConnectionNotFoundError) {
      res.status(404).json({ error: 'connection_not_found' });
      return;
    }
    if (err instanceof NotAParticipantError) {
      res.status(403).json({ error: 'not_a_participant' });
      return;
    }
    if (err instanceof ConnectionNotAcceptedError) {
      res.status(409).json({ error: 'connection_not_accepted', status: err.status });
      return;
    }
    res.status(500).json({ error: 'internal_error' });
  }
});

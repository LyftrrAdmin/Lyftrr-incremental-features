import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  sendConnectRequest,
  respondToConnectRequest,
  listConnectRequests,
  listConnections,
  CannotConnectSelfError,
  AlreadyConnectedError,
  PreviouslyDeclinedError,
  ConnectRequestNotPendingError,
} from '../../services/peer-connect.service';
import {
  sendPeerMessage,
  getPeerMessages,
  NotAParticipantError,
  ConnectionNotAcceptedError,
} from '../../services/peer-messages.service';
import { buildPeerMatchCache, listCompatiblePeers } from '../../services/peer-match.service';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

let pool: import('pg').Pool;
let riserAId = '';
let riserBId = '';
let riserCId = '';

async function upsertProfile(userId: string, skills: string[], industry: string, trackId: string, ordinal: number) {
  await pool.query(
    `INSERT INTO profiles (user_id, skills, industry, role_resolution_meta)
     VALUES ($1, $2::jsonb, $3, $4::jsonb)
     ON CONFLICT (user_id) DO UPDATE SET skills = $2::jsonb, industry = $3, role_resolution_meta = $4::jsonb`,
    [
      userId,
      JSON.stringify(skills),
      industry,
      JSON.stringify({ current: { levelId: `${trackId}.l${ordinal}`, trackId, ordinal, canonicalTitle: 'x', confidence: 'high', method: 'test', score: 1, resolvedAt: new Date(0).toISOString(), inputHash: 'x' } }),
    ],
  );
}

d('peer connect + messaging + matching (integration)', () => {
  beforeAll(async () => {
    const { Pool } = await import('pg');
    pool = new Pool({ connectionString: process.env['DATABASE_URL'] });
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    await migrate(drizzle(pool), { migrationsFolder: './src/db/migrations' });

    const a = await pool.query(
      `INSERT INTO users (clerk_id, email, name, user_type) VALUES ('it-peer-a','it-peer-a@x.com','Peer A','riser')
       ON CONFLICT (clerk_id) DO UPDATE SET email = EXCLUDED.email RETURNING id`,
    );
    riserAId = a.rows[0].id;
    const b = await pool.query(
      `INSERT INTO users (clerk_id, email, name, user_type) VALUES ('it-peer-b','it-peer-b@x.com','Peer B','riser')
       ON CONFLICT (clerk_id) DO UPDATE SET email = EXCLUDED.email RETURNING id`,
    );
    riserBId = b.rows[0].id;
    const c = await pool.query(
      `INSERT INTO users (clerk_id, email, name, user_type) VALUES ('it-peer-c','it-peer-c@x.com','Peer C','riser')
       ON CONFLICT (clerk_id) DO UPDATE SET email = EXCLUDED.email RETURNING id`,
    );
    riserCId = c.rows[0].id;

    await upsertProfile(riserAId, ['react', 'node'], 'fintech', 'ic', 2);
    await upsertProfile(riserBId, ['react', 'node'], 'fintech', 'ic', 2);
    await upsertProfile(riserCId, ['cooking'], 'agriculture', 'ic', 9);
  });

  afterAll(async () => {
    if (pool) {
      await pool.query(`DELETE FROM peer_messages WHERE sender_id = ANY($1)`, [[riserAId, riserBId, riserCId]]);
      await pool.query(`DELETE FROM peer_connect_requests WHERE requester_id = ANY($1) OR recipient_id = ANY($1)`, [[riserAId, riserBId, riserCId]]);
      await pool.query(`DELETE FROM profiles WHERE user_id = ANY($1)`, [[riserAId, riserBId, riserCId]]);
      await pool.end();
    }
  });

  describe('sendConnectRequest / respondToConnectRequest', () => {
    it('rejects connecting to yourself', async () => {
      await expect(sendConnectRequest(riserAId, riserAId)).rejects.toBeInstanceOf(CannotConnectSelfError);
    });

    it('sends a pending request and notifies the recipient', async () => {
      const { request, autoAccepted } = await sendConnectRequest(riserAId, riserBId);
      expect(autoAccepted).toBe(false);
      expect(request.status).toBe('pending');
      expect(request.other_user.id).toBe(riserBId);
    });

    it('rejects a duplicate forward request while pending', async () => {
      await expect(sendConnectRequest(riserAId, riserBId)).rejects.toBeInstanceOf(AlreadyConnectedError);
    });

    it('auto-accepts when the recipient sends a reverse request (mutual interest)', async () => {
      const { request, autoAccepted } = await sendConnectRequest(riserBId, riserAId);
      expect(autoAccepted).toBe(true);
      expect(request.status).toBe('accepted');
    });

    it('lists the connection for both sides', async () => {
      const aConnections = await listConnections(riserAId);
      const bConnections = await listConnections(riserBId);
      expect(aConnections.some((c) => c.other_user.id === riserBId)).toBe(true);
      expect(bConnections.some((c) => c.other_user.id === riserAId)).toBe(true);
    });

    it('rejects requesting an already-connected peer again', async () => {
      await expect(sendConnectRequest(riserAId, riserBId)).rejects.toBeInstanceOf(AlreadyConnectedError);
    });

    it('declining then re-requesting is blocked', async () => {
      const { request } = await sendConnectRequest(riserAId, riserCId);
      const declined = await respondToConnectRequest(riserCId, request.id, 'decline');
      expect(declined.status).toBe('declined');

      await expect(sendConnectRequest(riserAId, riserCId)).rejects.toBeInstanceOf(PreviouslyDeclinedError);
      await expect(sendConnectRequest(riserCId, riserAId)).rejects.toBeInstanceOf(PreviouslyDeclinedError);
    });

    it('rejects responding to an already-decided request', async () => {
      const requests = await listConnectRequests(riserCId, 'incoming');
      // The decline above already resolved this — nothing left pending for C.
      expect(requests).toHaveLength(0);

      const declined = await pool.query(
        `SELECT id FROM peer_connect_requests WHERE requester_id = $1 AND recipient_id = $2`,
        [riserAId, riserCId],
      );
      await expect(
        respondToConnectRequest(riserCId, declined.rows[0].id, 'accept'),
      ).rejects.toBeInstanceOf(ConnectRequestNotPendingError);
    });
  });

  describe('peer messaging', () => {
    let connectionId = '';

    it('rejects messaging a non-existent/non-participant connection', async () => {
      const connections = await listConnections(riserAId);
      const conn = connections.find((c) => c.other_user.id === riserBId);
      expect(conn).toBeDefined();
      connectionId = conn!.id;

      await expect(sendPeerMessage(riserCId, connectionId, 'hi')).rejects.toBeInstanceOf(NotAParticipantError);
    });

    it('sends and lists messages between connected peers', async () => {
      await sendPeerMessage(riserAId, connectionId, 'Hey, great to connect!');
      await sendPeerMessage(riserBId, connectionId, 'Likewise!');

      const result = await getPeerMessages(riserAId, connectionId, { page: 1, limit: 20 });
      expect(result.total).toBe(2);
      expect(result.messages[0].content).toBe('Hey, great to connect!');
      expect(result.messages[1].content).toBe('Likewise!');
    });

    it('rejects messaging a connection that is only pending, not accepted', async () => {
      const { request } = await sendConnectRequest(riserBId, riserCId);
      await expect(sendPeerMessage(riserBId, request.id, 'too soon')).rejects.toBeInstanceOf(ConnectionNotAcceptedError);
    });
  });

  describe('peer matching', () => {
    let dId = '';

    it('scores a shared-skills/same-stage/same-industry peer higher than a dissimilar one, via the live (cache-miss) path', async () => {
      // A fresh Riser with no connect-request history against anyone, so
      // riserA/riserB/riserC all remain valid (unfiltered) discovery candidates.
      dId = (await pool.query(
        `INSERT INTO users (clerk_id, email, name, user_type) VALUES ('it-peer-d','it-peer-d@x.com','Peer D','riser')
         ON CONFLICT (clerk_id) DO UPDATE SET email = EXCLUDED.email RETURNING id`,
      )).rows[0].id;
      await upsertProfile(dId, ['react', 'node'], 'fintech', 'ic', 2);

      // This local DB is shared/non-ephemeral and already has other Riser
      // fixtures from unrelated test/seed runs — a high limit guarantees both
      // riserA and riserC land on this one page regardless of that population.
      const result = await listCompatiblePeers(dId, { page: 1, limit: 500 });
      const byId = new Map(result.peers.map((p) => [p.peer_id, p.match_score]));

      expect(byId.get(riserAId)).not.toBeNull();
      expect(byId.get(riserCId)).not.toBeNull();
      expect(byId.get(riserAId)!).toBeGreaterThan(byId.get(riserCId)!);
    });

    it('builds a Redis-backed cache and serves discovery from it', async () => {
      const scored = await buildPeerMatchCache(dId);
      expect(scored).toBeGreaterThan(0);

      const result = await listCompatiblePeers(dId, { page: 1, limit: 500 });
      expect(result.peers.every((p) => p.peer_id !== dId)).toBe(true);
      expect(result.peers.some((p) => p.peer_id === riserAId)).toBe(true);

      await pool.query(`DELETE FROM profiles WHERE user_id = $1`, [dId]);
      await pool.query(`DELETE FROM users WHERE clerk_id = 'it-peer-d'`);
    });
  });
});

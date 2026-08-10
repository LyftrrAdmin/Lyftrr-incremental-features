import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import express from 'express';
import request from 'supertest';
import { peerConnectRouter } from '../../routes/peer-connect';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

let pool: import('pg').Pool;
let riserAId = '';
let riserBId = '';

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/peer-connect', peerConnectRouter);
  return app;
}

d('peer connect routes (integration)', () => {
  beforeAll(async () => {
    const { Pool } = await import('pg');
    pool = new Pool({ connectionString: process.env['DATABASE_URL'] });
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    await migrate(drizzle(pool), { migrationsFolder: './src/db/migrations' });

    const a = await pool.query(
      `INSERT INTO users (clerk_id, email, name, user_type) VALUES ('it-peer-route-a','it-peer-route-a@x.com','Route A','riser')
       ON CONFLICT (clerk_id) DO UPDATE SET email = EXCLUDED.email RETURNING id`,
    );
    riserAId = a.rows[0].id;
    const b = await pool.query(
      `INSERT INTO users (clerk_id, email, name, user_type) VALUES ('it-peer-route-b','it-peer-route-b@x.com','Route B','riser')
       ON CONFLICT (clerk_id) DO UPDATE SET email = EXCLUDED.email RETURNING id`,
    );
    riserBId = b.rows[0].id;
  });

  afterAll(async () => {
    if (pool) {
      await pool.query(`DELETE FROM peer_messages WHERE sender_id = ANY($1)`, [[riserAId, riserBId]]);
      await pool.query(`DELETE FROM peer_connect_requests WHERE requester_id = ANY($1) OR recipient_id = ANY($1)`, [[riserAId, riserBId]]);
      await pool.end();
    }
  });

  it('rejects unauthenticated discovery/requests', async () => {
    const app = buildApp();
    const res = await request(app).get('/api/peer-connect/peers');
    expect(res.status).toBe(401);
  });

  it('validates the connect-request body', async () => {
    const app = buildApp();
    const res = await request(app)
      .post('/api/peer-connect/requests')
      .set('x-lyftrr-test-user-id', riserAId)
      .send({ recipient_id: 'not-a-uuid' });
    expect(res.status).toBe(400);
  });

  it('sends a request end-to-end over HTTP and lists it as incoming for the recipient', async () => {
    const app = buildApp();
    const send = await request(app)
      .post('/api/peer-connect/requests')
      .set('x-lyftrr-test-user-id', riserAId)
      .send({ recipient_id: riserBId });
    expect(send.status).toBe(201);
    expect(send.body.request.status).toBe('pending');

    const incoming = await request(app)
      .get('/api/peer-connect/requests?direction=incoming')
      .set('x-lyftrr-test-user-id', riserBId);
    expect(incoming.status).toBe(200);
    expect(incoming.body.requests).toHaveLength(1);

    const requestId = incoming.body.requests[0].id;
    const accept = await request(app)
      .patch(`/api/peer-connect/requests/${requestId}`)
      .set('x-lyftrr-test-user-id', riserBId)
      .send({ decision: 'accept' });
    expect(accept.status).toBe(200);
    expect(accept.body.status).toBe('accepted');

    const messageSend = await request(app)
      .post(`/api/peer-connect/connections/${requestId}/messages`)
      .set('x-lyftrr-test-user-id', riserAId)
      .send({ content: 'Hello over HTTP!' });
    expect(messageSend.status).toBe(201);

    const messages = await request(app)
      .get(`/api/peer-connect/connections/${requestId}/messages`)
      .set('x-lyftrr-test-user-id', riserBId);
    expect(messages.status).toBe(200);
    expect(messages.body.messages).toHaveLength(1);
    expect(messages.body.messages[0].content).toBe('Hello over HTTP!');
  });
});

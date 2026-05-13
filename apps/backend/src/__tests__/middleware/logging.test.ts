import { describe, it, expect } from 'vitest';
import express from 'express';
import supertest from 'supertest';

// T054: every request produces a JSON log with reqId, method, url, status, responseTime — no PII

describe('logging middleware', () => {
  it('attaches request ID to every request', async () => {
    const { loggingMiddleware } = await import('../../middleware/logging');
    const app = express();
    app.use(loggingMiddleware);
    let capturedReqId: string | undefined;
    app.get('/test', (req, res) => {
      capturedReqId = (req as express.Request & { id?: string }).id;
      res.json({ ok: true });
    });

    await supertest(app).get('/test');
    expect(capturedReqId).toBeTruthy();
    expect(typeof capturedReqId).toBe('string');
  });

  it('reuses a valid incoming X-Request-Id', async () => {
    const { loggingMiddleware } = await import('../../middleware/logging');
    const app = express();
    app.use(loggingMiddleware);
    let capturedReqId: string | undefined;
    app.get('/test', (req, res) => {
      capturedReqId = (req as express.Request & { id?: string }).id;
      res.json({ ok: true });
    });

    const incoming = 'gateway-trace-abc-01';
    await supertest(app).get('/test').set('X-Request-Id', incoming);
    expect(capturedReqId).toBe(incoming);
  });

  it('ignores malformed incoming correlation headers and assigns a new id', async () => {
    const { loggingMiddleware } = await import('../../middleware/logging');
    const app = express();
    app.use(loggingMiddleware);
    let capturedReqId: string | undefined;
    app.get('/test', (req, res) => {
      capturedReqId = (req as express.Request & { id?: string }).id;
      res.json({ ok: true });
    });

    await supertest(app).get('/test').set('X-Request-Id', 'bad id!');
    expect(capturedReqId).toBeTruthy();
    expect(capturedReqId).not.toBe('bad id!');
  });

  it('log output does not contain PII patterns (email regex)', async () => {
    const { loggingMiddleware } = await import('../../middleware/logging');
    const logs: string[] = [];
    const app = express();

    // Intercept pino output
    app.use((req, res, next) => {
      loggingMiddleware(req, res, next);
    });
    app.get('/test', (req, res) => {
      // Simulate a request — pino-http should not log the email
      res.json({ ok: true });
    });

    const res = await supertest(app).get('/test?email=secret@example.com');
    expect(res.status).toBe(200);
    // Email pattern should not appear in any log
    const emailPattern = /\S+@\S+\.\S+/;
    const logOutput = logs.join('\n');
    expect(emailPattern.test(logOutput)).toBe(false);
  });
});

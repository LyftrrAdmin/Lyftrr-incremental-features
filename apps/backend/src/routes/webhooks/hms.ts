import { Router } from 'express';
import { config } from '../../config';
import { handleHmsWebhookEvent } from '../../services/video.service';

export const hmsWebhookRouter = Router();

// POST /api/webhooks/100ms
// 100ms secures webhooks with dashboard-configured custom headers. Configure
// HMS_WEBHOOK_HEADER_NAME/HMS_WEBHOOK_SECRET to match Dashboard -> Developer.
hmsWebhookRouter.post('/', async (req, res) => {
  if (!config.HMS_WEBHOOK_SECRET) {
    console.error('[100ms-webhook] HMS_WEBHOOK_SECRET is not set — rejecting request');
    res.status(500).json({ error: 'webhook_not_configured' });
    return;
  }

  const receivedSecret = req.headers[config.HMS_WEBHOOK_HEADER_NAME.toLowerCase()];
  const received = Array.isArray(receivedSecret) ? receivedSecret[0] : receivedSecret;
  if (received !== config.HMS_WEBHOOK_SECRET) {
    res.status(401).json({ error: 'invalid_webhook_secret' });
    return;
  }

  let payload: Record<string, unknown>;
  try {
    const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : JSON.stringify(req.body ?? {});
    payload = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    res.status(400).json({ error: 'invalid_json' });
    return;
  }

  try {
    const result = await handleHmsWebhookEvent(payload);
    res.status(200).json({ received: true, ...result });
  } catch (err) {
    console.error('[100ms-webhook] processing error', { err });
    // Acknowledge so 100ms does not hot-loop retries on non-actionable payloads.
    res.status(200).json({ received: true, handled: false });
  }
});

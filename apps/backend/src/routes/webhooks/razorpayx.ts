import express, { Router } from 'express';
import crypto from 'crypto';
import { config } from '../../config';
import { updatePayoutStatus } from '../../services/session-payment';

export const razorpayx_webhookRouter = Router();

// POST /api/webhooks/razorpayx
// HMAC-validated RazorPayX webhook handler.
// Handles: payout.processed, payout.failed, payout.reversed
razorpayx_webhookRouter.post('/', express.raw({ type: 'application/json' }), async (req, res) => {
  const signature = req.headers['x-razorpay-signature'] as string;
  const webhookSecret = config.RAZORPAYX_WEBHOOK_SECRET;

  if (!webhookSecret) {
    console.error('[razorpayx-webhook] RAZORPAYX_WEBHOOK_SECRET not set — rejecting');
    res.status(500).json({ error: 'webhook_not_configured' });
    return;
  }

  if (!signature) {
    res.status(400).json({ error: 'missing_signature' });
    return;
  }

  const body = req.body as Buffer;
  const expectedSig = crypto
    .createHmac('sha256', webhookSecret)
    .update(body)
    .digest('hex');

  if (signature !== expectedSig) {
    res.status(400).json({ error: 'invalid_signature' });
    return;
  }

  let event: Record<string, unknown>;
  try {
    event = JSON.parse(body.toString()) as Record<string, unknown>;
  } catch {
    res.status(400).json({ error: 'invalid_json' });
    return;
  }

  const eventType = event['event'] as string;
  const payoutEntity = (
    (event['payload'] as Record<string, unknown>)?.['payout'] as Record<string, unknown>
  )?.['entity'] as Record<string, unknown> | undefined;

  if (!payoutEntity) {
    res.status(200).json({ received: true });
    return;
  }

  const payoutId = payoutEntity['id'] as string;

  try {
    switch (eventType) {
      case 'payout.processed':
        await updatePayoutStatus(
          payoutId,
          'processed',
          payoutEntity['utr'] as string | undefined,
        );
        break;

      case 'payout.failed':
        await updatePayoutStatus(
          payoutId,
          'failed',
          undefined,
          payoutEntity['failure_reason'] as string | undefined,
        );
        break;

      case 'payout.reversed':
        await updatePayoutStatus(payoutId, 'reversed');
        break;

      default:
        break;
    }
  } catch (err) {
    console.error('[razorpayx-webhook] processing error', { eventType, payoutId, err });
  }

  res.status(200).json({ received: true });
});

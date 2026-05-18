import Razorpay from 'razorpay';
import { config } from '../config';

let _client: Razorpay | null = null;

export function getRazorpay(): Razorpay {
  if (_client) return _client;

  if (!config.RAZORPAY_KEY_ID || !config.RAZORPAY_KEY_SECRET) {
    throw new Error('RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must be set');
  }

  _client = new Razorpay({
    key_id: config.RAZORPAY_KEY_ID,
    key_secret: config.RAZORPAY_KEY_SECRET,
  });

  return _client;
}

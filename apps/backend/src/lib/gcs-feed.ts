import { Storage } from '@google-cloud/storage';
import { config } from '../config';

// Feed-specific storage helpers. Uploads land in the PRIVATE bucket first
// (unscanned, unreachable by URL); the media-scan worker re-encodes them and
// publishes the safe WebP variants to the PUBLIC bucket under `feed/`.

let storage: Storage | null = null;
function getStorage(): Storage {
  if (!storage) storage = new Storage();
  return storage;
}

export function isFeedStorageConfigured(): boolean {
  return Boolean(config.GCS_BUCKET && config.GCS_PRIVATE_BUCKET);
}

/** v4 signed PUT URL into the private bucket. The size cap is enforced by GCS itself via the
 * `x-goog-content-length-range` header, which the client must send with the PUT. */
export async function createSignedUploadUrl(opts: {
  key: string;
  contentType: string;
  maxBytes: number;
  ttlSeconds: number;
}): Promise<{ url: string; headers: Record<string, string> }> {
  const bucket = config.GCS_PRIVATE_BUCKET;
  if (!bucket) throw new Error('gcs_private_not_configured');
  const headers = { 'x-goog-content-length-range': `1,${opts.maxBytes}` };
  const [url] = await getStorage()
    .bucket(bucket)
    .file(opts.key)
    .getSignedUrl({
      version: 'v4',
      action: 'write',
      expires: Date.now() + opts.ttlSeconds * 1000,
      contentType: opts.contentType,
      extensionHeaders: headers,
    });
  return { url, headers: { 'Content-Type': opts.contentType, ...headers } };
}

export async function downloadPrivateObject(key: string): Promise<Buffer | null> {
  const bucket = config.GCS_PRIVATE_BUCKET;
  if (!bucket) throw new Error('gcs_private_not_configured');
  const file = getStorage().bucket(bucket).file(key);
  const [exists] = await file.exists();
  if (!exists) return null;
  const [buf] = await file.download();
  return buf;
}

/** Public URL of a processed feed object. */
export function publicFeedUrl(key: string): string {
  return `https://storage.googleapis.com/${config.GCS_BUCKET}/${key}`;
}

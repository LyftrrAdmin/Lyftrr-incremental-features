import { Storage } from '@google-cloud/storage';
import { config } from '../config';

// Authenticates via Application Default Credentials — the same
// GOOGLE_APPLICATION_CREDENTIALS service-account key already used for Vertex.
// No explicit credentials needed here.
let storage: Storage | null = null;
function getStorage(): Storage {
  if (!storage) storage = new Storage();
  return storage;
}

/** True when a target bucket is configured; uploads are disabled otherwise. */
export function isGcsConfigured(): boolean {
  return Boolean(config.GCS_BUCKET);
}

/**
 * Uploads a buffer to the configured public bucket and returns its public URL.
 * The bucket grants ``allUsers`` object-viewer at the bucket level (uniform
 * bucket-level access), so objects are world-readable without per-object ACLs
 * — we must NOT call ``makePublic()`` (ACLs are disabled under UBLA).
 */
export async function uploadPublicObject(opts: {
  key: string;
  buffer: Buffer;
  contentType: string;
}): Promise<string> {
  const bucketName = config.GCS_BUCKET;
  if (!bucketName) throw new Error('gcs_not_configured');

  await getStorage()
    .bucket(bucketName)
    .file(opts.key)
    .save(opts.buffer, {
      resumable: false,
      contentType: opts.contentType,
      metadata: { cacheControl: 'public, max-age=31536000' },
    });

  return `https://storage.googleapis.com/${bucketName}/${opts.key}`;
}

/** Deletes an object by key. No-op if the bucket is unset or the object is gone. */
export async function deleteObject(key: string): Promise<void> {
  const bucketName = config.GCS_BUCKET;
  if (!bucketName) return;
  await getStorage().bucket(bucketName).file(key).delete({ ignoreNotFound: true });
}

/** True when a private-attachment target bucket is configured; upload is disabled otherwise. */
export function isPrivateGcsConfigured(): boolean {
  return Boolean(config.GCS_PRIVATE_BUCKET);
}

/**
 * Uploads a buffer to the configured private bucket. Unlike ``uploadPublicObject``,
 * this bucket has NO ``allUsers`` IAM binding — objects are not reachable by a bare
 * URL, only via a short-lived signed URL from ``getSignedReadUrl``. There is no
 * public URL to return.
 */
export async function uploadPrivateObject(opts: {
  key: string;
  buffer: Buffer;
  contentType: string;
}): Promise<void> {
  const bucketName = config.GCS_PRIVATE_BUCKET;
  if (!bucketName) throw new Error('gcs_private_not_configured');

  await getStorage()
    .bucket(bucketName)
    .file(opts.key)
    .save(opts.buffer, {
      resumable: false,
      contentType: opts.contentType,
    });
}

/** Generates a v4 signed read URL for a private object, valid for `expiresInMs`. */
export async function getSignedReadUrl(key: string, expiresInMs: number): Promise<string> {
  const bucketName = config.GCS_PRIVATE_BUCKET;
  if (!bucketName) throw new Error('gcs_private_not_configured');

  const [url] = await getStorage()
    .bucket(bucketName)
    .file(key)
    .getSignedUrl({
      version: 'v4',
      action: 'read',
      expires: Date.now() + expiresInMs,
    });
  return url;
}

/** Deletes a private object by key. No-op if the bucket is unset or the object is gone. */
export async function deletePrivateObject(key: string): Promise<void> {
  const bucketName = config.GCS_PRIVATE_BUCKET;
  if (!bucketName) return;
  await getStorage().bucket(bucketName).file(key).delete({ ignoreNotFound: true });
}

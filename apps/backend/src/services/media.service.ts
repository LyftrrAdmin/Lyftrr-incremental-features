import { randomUUID } from 'crypto';
import { and, eq } from 'drizzle-orm';
import sharp from 'sharp';
import { config } from '../config';
import { getDb } from '../db';
import { postMedia } from '../db/schema';
import { createSignedUploadUrl, downloadPrivateObject, isFeedStorageConfigured } from '../lib/gcs-feed';
import { deleteObject, deletePrivateObject, uploadPublicObject } from '../lib/gcs';
import { scheduleMediaScan } from '../workers/media-scan.queue';
import { FeedError, badRequest, forbidden, notFound } from './feed-common';

const VARIANT_WIDTHS = [400, 800, 1600] as const;
const MAX_INPUT_PIXELS = 50_000_000;
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp']);

export interface UploadUrlResult {
  media_id: string;
  upload_url: string;
  method: 'PUT';
  headers: Record<string, string>;
  expires_in: number;
  max_bytes: number;
}

export async function createUploadUrl(
  userId: string,
  input: { content_type: string; size_bytes: number; purpose: string },
): Promise<UploadUrlResult> {
  if (!isFeedStorageConfigured()) throw new FeedError(503, 'uploads_not_configured');
  if (input.size_bytes > config.FEED_MAX_IMAGE_BYTES) throw badRequest('file_too_large', { max_bytes: config.FEED_MAX_IMAGE_BYTES });

  const id = randomUUID();
  const key = `feed/pending/${userId}/${id}.${EXT[input.content_type] ?? 'bin'}`;
  const signed = await createSignedUploadUrl({
    key,
    contentType: input.content_type,
    maxBytes: config.FEED_MAX_IMAGE_BYTES,
    ttlSeconds: config.FEED_UPLOAD_URL_TTL_SECONDS,
  });

  await getDb().insert(postMedia).values({
    id,
    owner_id: userId,
    media_type: 'image',
    storage_key: key,
    mime_type: input.content_type,
    size_bytes: input.size_bytes,
    status: 'pending',
  });

  return {
    media_id: id,
    upload_url: signed.url,
    method: 'PUT',
    headers: signed.headers,
    expires_in: config.FEED_UPLOAD_URL_TTL_SECONDS,
    max_bytes: config.FEED_MAX_IMAGE_BYTES,
  };
}

async function ownedMedia(userId: string, mediaId: string) {
  const [row] = await getDb().select().from(postMedia).where(eq(postMedia.id, mediaId)).limit(1);
  if (!row) throw notFound('media_not_found');
  if (row.owner_id !== userId) throw forbidden();
  return row;
}

/** Client calls this after its direct PUT to storage finishes; it queues the scan/resize job. */
export async function completeUpload(userId: string, mediaId: string) {
  const row = await ownedMedia(userId, mediaId);
  if (row.status === 'pending') await scheduleMediaScan(mediaId);
  return mediaStatusView(row);
}

export async function getMediaStatus(userId: string, mediaId: string) {
  return mediaStatusView(await ownedMedia(userId, mediaId));
}

function mediaStatusView(row: typeof postMedia.$inferSelect) {
  return {
    media_id: row.id,
    status: row.status,
    url: row.url,
    variants: row.variants,
    width: row.width,
    height: row.height,
  };
}

/** Returns the public URL of a ready, owned, not-yet-attached image (used for article covers). */
export async function resolveReadyMediaUrl(userId: string, mediaId: string): Promise<string> {
  const row = await ownedMedia(userId, mediaId);
  if (row.status === 'rejected') throw badRequest('media_rejected');
  if (row.status !== 'ready' || !row.url) throw new FeedError(409, 'media_not_ready');
  return row.url;
}

async function reject(mediaId: string, privateKey: string, reason: string): Promise<'rejected'> {
  await getDb().update(postMedia).set({ status: 'rejected' }).where(eq(postMedia.id, mediaId));
  await deletePrivateObject(privateKey).catch(() => undefined);
  console.warn('[media-scan] rejected', { mediaId, reason });
  return 'rejected';
}

/**
 * Media-scan job body. Re-encodes the upload from its REAL decoded format (the declared content type is
 * never trusted), which also strips EXIF/location metadata, then publishes 400/800/1600px WebP variants.
 * Throws when the object has not arrived yet so BullMQ retries with backoff.
 */
export async function processMedia(mediaId: string): Promise<'ready' | 'rejected' | 'skipped'> {
  const db = getDb();
  const [m] = await db.select().from(postMedia).where(and(eq(postMedia.id, mediaId), eq(postMedia.status, 'pending'))).limit(1);
  if (!m) return 'skipped';

  const input = await downloadPrivateObject(m.storage_key);
  if (!input) throw new Error('object_not_uploaded_yet');
  if (input.length > config.FEED_MAX_IMAGE_BYTES) return reject(m.id, m.storage_key, 'too_large');

  let meta: sharp.Metadata;
  try {
    meta = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
  } catch {
    return reject(m.id, m.storage_key, 'undecodable');
  }
  if (!meta.format || !ALLOWED_FORMATS.has(meta.format) || !meta.width || !meta.height) {
    return reject(m.id, m.storage_key, `format_${meta.format ?? 'unknown'}`);
  }

  const variants: Record<string, string> = {};
  let largest: { url: string; width: number; height: number } | null = null;
  const widths = VARIANT_WIDTHS.filter((w, i) => i === 0 || w <= (meta.width ?? 0));

  for (const w of widths) {
    // rotate() applies EXIF orientation; sharp drops all other metadata (incl. GPS) unless asked to keep it.
    const { data, info } = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS })
      .rotate()
      .resize({ width: w, withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer({ resolveWithObject: true });
    const key = `feed/${m.owner_id}/${m.id}/${w}.webp`;
    const url = await uploadPublicObject({ key, buffer: data, contentType: 'image/webp' });
    variants[`w${w}`] = url;
    largest = { url, width: info.width, height: info.height };
  }
  if (!largest) return reject(m.id, m.storage_key, 'no_variant');

  await db
    .update(postMedia)
    .set({ status: 'ready', url: largest.url, variants, width: largest.width, height: largest.height, mime_type: 'image/webp' })
    .where(eq(postMedia.id, m.id));
  await deletePrivateObject(m.storage_key).catch(() => undefined);
  return 'ready';
}

/** Best-effort removal of every stored variant (used when an owner deletes unattached uploads). */
export async function deleteMediaObjects(ownerId: string, mediaId: string): Promise<void> {
  for (const w of VARIANT_WIDTHS) {
    await deleteObject(`feed/${ownerId}/${mediaId}/${w}.webp`).catch(() => undefined);
  }
}


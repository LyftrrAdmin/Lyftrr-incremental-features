/**
 * Runs a queue operation without ever blocking or failing the request: the database is the
 * source of truth for the Feed and every job has a sweep or retry path, so a Redis hiccup is only logged.
 */
export async function bestEffort(label: string, fn: () => Promise<unknown>, timeoutMs = 2000): Promise<void> {
  try {
    await Promise.race([
      fn(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('queue_timeout')), timeoutMs).unref()),
    ]);
  } catch (err) {
    console.warn(`[feed] ${label} not enqueued`, err instanceof Error ? err.message : err);
  }
}

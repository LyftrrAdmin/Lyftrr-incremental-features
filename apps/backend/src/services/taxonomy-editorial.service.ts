import { eq } from 'drizzle-orm';
import { getDb } from '../db';
import { taxonomyEditorialQueue } from '../db/schema';

export async function listPendingTaxonomyProposals(limit = 50) {
  const db = getDb();
  return db
    .select()
    .from(taxonomyEditorialQueue)
    .where(eq(taxonomyEditorialQueue.status, 'pending'))
    .limit(limit);
}

export async function reviewTaxonomyProposal(
  id: number,
  reviewerId: string,
  decision: 'approved' | 'rejected',
  notes?: string,
) {
  const db = getDb();
  const [row] = await db
    .update(taxonomyEditorialQueue)
    .set({
      status: decision,
      reviewed_by: reviewerId,
      review_notes: notes ?? null,
      reviewed_at: new Date(),
    })
    .where(eq(taxonomyEditorialQueue.id, id))
    .returning();
  return row ?? null;
}

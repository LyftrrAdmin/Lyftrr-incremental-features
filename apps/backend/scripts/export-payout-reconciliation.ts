/**
 * Standalone version of the admin "Payout reconciliation" Excel download
 * (GET /api/admin/session-payments/export, the Export button on
 * /admin/payout-reconciliation).
 *
 * It calls the same buildReconciliationExport() the route uses — same query,
 * same filters, same columns, same "Filters applied" banner — so the file it
 * writes is what an admin would download, without needing an admin login.
 * Read-only: it only runs SELECTs.
 *
 * Usage (from apps/backend), against whatever DATABASE_URL points at:
 *   npx tsx -r dotenv/config scripts/export-payout-reconciliation.ts
 *   npx tsx -r dotenv/config scripts/export-payout-reconciliation.ts --status in_escrow --from 2026-09-01 --out ./tmp
 *
 * Flags (all optional, same as the page's filters):
 *   --status <created|paid|in_escrow|released|disputed|refunded|payout_reversed>
 *   --from <YYYY-MM-DD>   --to <YYYY-MM-DD>   --search <name or email>
 *   --out <dir>           where to write the .xlsx (default: current directory)
 *
 * The file contains names, emails and payment amounts — treat it as sensitive.
 */
import { mkdirSync } from 'fs';
import { join } from 'path';
import { z } from 'zod';
import { buildReconciliationExport } from '../src/routes/admin/session-payments';

const STATUSES = ['created', 'paid', 'in_escrow', 'released', 'disputed', 'refunded', 'payout_reversed'] as const;

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
}

async function main(): Promise<void> {
  const filters = z
    .object({
      status: z.enum(STATUSES).optional(),
      from: z.coerce.date().optional(),
      to: z.coerce.date().optional(),
      search: z.string().max(200).optional(),
    })
    .parse({ status: arg('status'), from: arg('from'), to: arg('to'), search: arg('search') });

  const { workbook, filenameSuffix, rowCount } = await buildReconciliationExport(filters);

  const outDir = arg('out') ?? '.';
  mkdirSync(outDir, { recursive: true });
  const file = join(outDir, `session-payment-reconciliation-${filenameSuffix}-${new Date().toISOString().slice(0, 10)}.xlsx`);
  await workbook.xlsx.writeFile(file);

  console.log(`Wrote ${file}`);
  console.log(`Rows: ${rowCount} (${filenameSuffix === 'full' ? 'no filters' : 'filtered'})`);
}

main()
  .then(() => process.exit(0))
  .catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });

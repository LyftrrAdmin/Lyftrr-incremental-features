/**
 * T100: CI lint check — onboarding dirs must not import Clerk directly.
 * All Clerk access must route via @/lib/clerk-react (not @clerk/* in these dirs).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ONBOARDING_DIRS = [
  join(process.cwd(), 'src/app/onboarding'),
  join(process.cwd(), 'src/components/onboarding'),
];

const CLERK_IMPORT_PATTERNS = [
  /from\s+['"]@clerk\//,
  /import\s+.*\s+from\s+['"]clerk['"]/,
];

function collectFiles(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

describe('CI: no direct Clerk imports in onboarding (T100)', () => {
  it('onboarding app and components dirs have no direct @clerk/ or clerk imports', () => {
    const violations: string[] = [];

    for (const dir of ONBOARDING_DIRS) {
      let files: string[];
      try {
        files = collectFiles(dir);
      } catch {
        // directory may not exist yet — pass silently
        continue;
      }

      for (const file of files) {
        const content = readFileSync(file, 'utf8');
        for (const pattern of CLERK_IMPORT_PATTERNS) {
          if (pattern.test(content)) {
            violations.push(`${file}: matches ${pattern}`);
          }
        }
      }
    }

    if (violations.length > 0) {
      throw new Error(
        `Direct Clerk imports found in onboarding directories — use @/lib/clerk-react instead:\n${violations.join('\n')}`
      );
    }

    expect(violations).toHaveLength(0);
  });
});

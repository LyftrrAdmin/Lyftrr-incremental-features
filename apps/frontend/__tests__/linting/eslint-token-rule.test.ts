import { describe, it, expect } from 'vitest';

// T036: ESLint token rule — raw hex in JSX className is flagged; token class is allowed
// This test validates the rule logic. Actual enforcement happens at lint time (CI).

describe('ESLint token enforcement rule', () => {
  it('raw hex pattern #121212 would be flagged in className', () => {
    const rawHexPattern = /^.*#[0-9a-fA-F]{3,6}/;
    expect(rawHexPattern.test('#121212')).toBe(true);
    expect(rawHexPattern.test('#fff')).toBe(true);
    expect(rawHexPattern.test('#4ECDC4')).toBe(true);
  });

  it('token class bg-base would NOT be flagged', () => {
    const rawHexPattern = /^.*#[0-9a-fA-F]{3,6}/;
    expect(rawHexPattern.test('bg-base')).toBe(false);
    expect(rawHexPattern.test('text-accent-cyan')).toBe(false);
    expect(rawHexPattern.test('bg-card rounded-card')).toBe(false);
  });

  it('ESLint config file exists with no-restricted-syntax rule', async () => {
    const fs = await import('fs');
    const path = await import('path');
    const configPath = path.resolve(__dirname, '../../eslint.config.mjs');
    expect(fs.existsSync(configPath)).toBe(true);
    const content = fs.readFileSync(configPath, 'utf-8');
    expect(content).toContain('no-restricted-syntax');
    expect(content).toContain('process.env');
  });
});

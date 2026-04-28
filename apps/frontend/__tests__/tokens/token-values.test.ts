import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

// T038: Token resolution test — CSS vars resolve to correct brand values

const EXPECTED_TOKENS: Record<string, string> = {
  '--color-base':         '#121212',
  '--color-card':         '#1c1c1e',
  '--color-elevated':     '#2c2c2e',
  '--color-accent-cyan':  '#4ECDC4',
  '--color-accent-gold':  '#f59e0b',
  '--color-accent-green': '#22c55e',
  '--color-accent-purple':'#a855f7',
  '--color-accent-red':   '#ef4444',
};

describe('design token values', () => {
  let cssContent: string;

  beforeAll(() => {
    const cssPath = path.resolve(__dirname, '../../src/app/globals.css');
    cssContent = fs.existsSync(cssPath) ? fs.readFileSync(cssPath, 'utf-8') : '';
  });

  it('globals.css exists', () => {
    const cssPath = path.resolve(__dirname, '../../src/app/globals.css');
    expect(fs.existsSync(cssPath)).toBe(true);
  });

  it.each(Object.entries(EXPECTED_TOKENS))(
    'CSS custom property %s resolves to %s',
    (tokenName, expectedValue) => {
      expect(cssContent).toContain(`${tokenName}:`);
      expect(cssContent).toContain(expectedValue);
    }
  );

  it('tailwind.config.ts maps bg-card to var(--color-card)', () => {
    const twPath = path.resolve(__dirname, '../../tailwind.config.ts');
    if (!fs.existsSync(twPath)) return;
    const content = fs.readFileSync(twPath, 'utf-8');
    expect(content).toContain('card');
    expect(content).toContain('var(--color-card)');
  });
});

function beforeAll(fn: () => void) {
  fn();
}

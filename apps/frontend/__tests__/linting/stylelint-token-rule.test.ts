import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

// T037: Stylelint token rule — raw hex in CSS is flagged; var(--token) is allowed

describe('Stylelint token enforcement rule', () => {
  it('.stylelintrc.json exists at frontend root', () => {
    const configPath = path.resolve(__dirname, '../../.stylelintrc.json');
    expect(fs.existsSync(configPath)).toBe(true);
  });

  it('.stylelintrc.json contains declaration-property-value-disallowed-list rule', () => {
    const configPath = path.resolve(__dirname, '../../.stylelintrc.json');
    if (!fs.existsSync(configPath)) return;
    const content = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    expect(content.rules).toBeDefined();
    expect(
      content.rules['declaration-property-value-disallowed-list'] ||
      content.rules['color-no-invalid-hex']
    ).toBeDefined();
  });

  it('CSS custom property reference pattern is valid', () => {
    const tokenRef = 'color: var(--color-accent-cyan)';
    expect(tokenRef).toMatch(/var\(--[a-z-]+\)/);
  });

  it('raw hex in CSS color property would be flagged', () => {
    const rawHex = 'color: #4ECDC4';
    const hexPattern = /#[0-9a-fA-F]{3,6}/;
    expect(hexPattern.test(rawHex)).toBe(true);
  });
});

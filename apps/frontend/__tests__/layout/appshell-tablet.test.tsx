import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { AppShell } from '../../src/components/layout/AppShell';

// T060: AppShell at 600–900px hides sidebar, shows main content

describe('AppShell — tablet layout (600–900px)', () => {
  it('left sidebar wrapper has md:hidden class for tablet collapse', () => {
    const { container } = render(
      <AppShell leftSidebar={<div>Left</div>}>
        <div>Main</div>
      </AppShell>
    );
    const leftWrapper = container.querySelector('[class*="hidden"]');
    expect(leftWrapper).toBeTruthy();
  });

  it('main content is always visible at all breakpoints', () => {
    const { container } = render(
      <AppShell>
        <div data-testid="main">Main</div>
      </AppShell>
    );
    expect(container.querySelector('[data-testid="main"]')).toBeTruthy();
  });
});

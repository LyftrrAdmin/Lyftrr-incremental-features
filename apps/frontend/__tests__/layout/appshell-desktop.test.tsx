import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { AppShell } from '../../src/components/layout/AppShell';

// T059: AppShell at 901–1200px renders same 3-column layout

describe('AppShell — standard desktop layout (901–1200px)', () => {
  it('renders all three layout sections', () => {
    const { container } = render(
      <AppShell
        leftSidebar={<div data-testid="left">Left</div>}
        rightSidebar={<div data-testid="right">Right</div>}
      >
        <div data-testid="main">Main</div>
      </AppShell>
    );
    expect(container.querySelector('[data-testid="left"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="main"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="right"]')).toBeTruthy();
  });

  it('AppShell wrapper is a flex container', () => {
    const { container } = render(
      <AppShell>
        <div>Main</div>
      </AppShell>
    );
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.className).toContain('flex');
  });
});

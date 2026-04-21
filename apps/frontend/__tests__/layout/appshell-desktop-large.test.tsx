import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { AppShell } from '../../src/components/layout/AppShell';

// T058: AppShell at >1200px renders leftSidebar (240px), main (flex), rightSidebar (300px)

describe('AppShell — large desktop layout', () => {
  it('renders left sidebar, main content, and right sidebar', () => {
    const { container } = render(
      <AppShell
        leftSidebar={<div data-testid="left-sidebar">Left</div>}
        rightSidebar={<div data-testid="right-sidebar">Right</div>}
      >
        <div data-testid="main-content">Main</div>
      </AppShell>
    );
    expect(container.querySelector('[data-testid="left-sidebar"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="main-content"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="right-sidebar"]')).toBeTruthy();
  });

  it('left sidebar wrapper has 240px width class', () => {
    const { container } = render(
      <AppShell leftSidebar={<div>Left</div>}>
        <div>Main</div>
      </AppShell>
    );
    const leftWrapper = container.querySelector('[class*="w-60"]');
    expect(leftWrapper).toBeTruthy();
  });

  it('right sidebar wrapper has 300px width class', () => {
    const { container } = render(
      <AppShell rightSidebar={<div>Right</div>}>
        <div>Main</div>
      </AppShell>
    );
    const rightWrapper = container.querySelector('[class*="w-\\[300px\\]"]');
    expect(rightWrapper).toBeTruthy();
  });
});

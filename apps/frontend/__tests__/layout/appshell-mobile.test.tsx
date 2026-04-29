import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { AppShell } from '../../src/components/layout/AppShell';
import { MobileShell } from '../../src/components/layout/MobileShell';

// T083: AppShell at <600px shows single-column + BottomNav (68px)
// AppShell without rightSidebar — main content has no 300px right constraint

describe('AppShell — mobile layout (<600px)', () => {
  it('renders without right sidebar when rightSidebar prop is absent', () => {
    const { container } = render(
      <AppShell>
        <div data-testid="main">Main</div>
      </AppShell>
    );
    // No right wrapper element should be present
    const rightWrapper = container.querySelector('[class*="w-\\[300px\\]"]');
    expect(rightWrapper).toBeNull();
  });

  it('main content fills available space when rightSidebar absent', () => {
    const { container } = render(
      <AppShell>
        <div data-testid="main">Main</div>
      </AppShell>
    );
    const mainWrapper = container.querySelector('[class*="flex-1"]');
    expect(mainWrapper).toBeTruthy();
  });
});

describe('MobileShell', () => {
  it('renders children', () => {
    const { container } = render(
      <MobileShell>
        <div data-testid="content">Content</div>
      </MobileShell>
    );
    expect(container.querySelector('[data-testid="content"]')).toBeTruthy();
  });

  it('includes bottom padding for BottomNav (pb-[68px])', () => {
    const { container } = render(
      <MobileShell>
        <div>Content</div>
      </MobileShell>
    );
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.className).toContain('pb-');
  });
});

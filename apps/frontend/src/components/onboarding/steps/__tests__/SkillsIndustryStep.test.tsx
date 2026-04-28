import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SkillsIndustryStep } from '../SkillsIndustryStep';

describe('SkillsIndustryStep', () => {
  it('does NOT render any element with skills_to_develop text', () => {
    render(<SkillsIndustryStep onComplete={vi.fn()} onBack={vi.fn()} />);
    expect(screen.queryByText(/skills_to_develop/i)).toBeNull();
    expect(screen.queryByTestId('skills-to-develop')).toBeNull();
  });

  it('renders industry select', () => {
    render(<SkillsIndustryStep onComplete={vi.fn()} onBack={vi.fn()} />);
    expect(screen.getByLabelText(/industry/i)).toBeTruthy();
  });

  it('renders professional_function select', () => {
    render(<SkillsIndustryStep onComplete={vi.fn()} onBack={vi.fn()} />);
    expect(screen.getByLabelText(/professional function/i)).toBeTruthy();
  });

  it('renders current skills section', () => {
    render(<SkillsIndustryStep onComplete={vi.fn()} onBack={vi.fn()} />);
    expect(screen.getByText(/current skills/i)).toBeTruthy();
  });

  it('"Continue" is always enabled (all fields optional)', () => {
    render(<SkillsIndustryStep onComplete={vi.fn()} onBack={vi.fn()} />);
    const btn = screen.getByRole('button', { name: /continue/i });
    expect(btn).not.toBeDisabled();
  });
});

import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Button } from '../../src/components/ui/Button';

// T064: <Button loading> renders loading indicator and onClick does not fire

describe('Button', () => {
  it('renders children text', () => {
    render(<Button>Click me</Button>);
    expect(screen.getByText('Click me')).toBeDefined();
  });

  it('calls onClick when clicked (not loading)', () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Click me</Button>);
    fireEvent.click(screen.getByText('Click me'));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('renders loading spinner when loading=true', () => {
    render(<Button loading>Click me</Button>);
    expect(screen.getByRole('status')).toBeDefined();
  });

  it('does NOT fire onClick when loading=true', () => {
    const onClick = vi.fn();
    render(<Button loading onClick={onClick}>Click me</Button>);
    fireEvent.click(screen.getByRole('button'));
    expect(onClick).not.toHaveBeenCalled();
  });

  it('renders as disabled when loading=true', () => {
    render(<Button loading>Loading</Button>);
    expect(screen.getByRole('button')).toHaveProperty('disabled', true);
  });
});

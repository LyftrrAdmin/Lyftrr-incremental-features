import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ServiceOfferingsStep } from '../ServiceOfferingsStep';

describe('ServiceOfferingsStep', () => {
  it('"Next" is disabled when offerings list is empty', () => {
    render(<ServiceOfferingsStep onComplete={vi.fn()} onBack={vi.fn()} />);
    const btn = screen.getByRole('button', { name: /^next$/i });
    expect(btn).toBeDisabled();
  });

  it('adding a valid offering enables "Next"', async () => {
    const user = userEvent.setup();
    render(<ServiceOfferingsStep onComplete={vi.fn()} onBack={vi.fn()} />);

    await user.type(screen.getByLabelText(/offering title/i), 'Resume Review');
    await user.type(screen.getByLabelText(/description/i), 'Detailed review with feedback and action items');
    await user.selectOptions(screen.getByLabelText(/duration/i), '30');
    await user.clear(screen.getByLabelText(/price/i));
    await user.type(screen.getByLabelText(/price/i), '500');

    await user.click(screen.getByRole('button', { name: /add offering/i }));

    await waitFor(() => {
      const btn = screen.getByRole('button', { name: /^next$/i });
      expect(btn).not.toBeDisabled();
    });
  });

  it('added offering appears in the rendered list', async () => {
    const user = userEvent.setup();
    render(<ServiceOfferingsStep onComplete={vi.fn()} onBack={vi.fn()} />);

    await user.type(screen.getByLabelText(/offering title/i), 'Mock Interview');
    await user.type(screen.getByLabelText(/description/i), 'Practice interview with detailed feedback on answers');
    await user.selectOptions(screen.getByLabelText(/duration/i), '45');
    await user.clear(screen.getByLabelText(/price/i));
    await user.type(screen.getByLabelText(/price/i), '799');

    await user.click(screen.getByRole('button', { name: /add offering/i }));

    await waitFor(() => expect(screen.getByText('Mock Interview')).toBeTruthy());
  });

  it('clicking remove removes the offering', async () => {
    const user = userEvent.setup();
    render(<ServiceOfferingsStep onComplete={vi.fn()} onBack={vi.fn()} />);

    await user.type(screen.getByLabelText(/offering title/i), 'Career Guidance');
    await user.type(screen.getByLabelText(/description/i), 'Holistic career guidance for your next big move');
    await user.selectOptions(screen.getByLabelText(/duration/i), '60');
    await user.clear(screen.getByLabelText(/price/i));
    await user.type(screen.getByLabelText(/price/i), '999');

    await user.click(screen.getByRole('button', { name: /add offering/i }));
    await waitFor(() => expect(screen.getByText('Career Guidance')).toBeTruthy());

    await user.click(screen.getByRole('button', { name: /remove/i }));
    await waitFor(() => expect(screen.queryByText('Career Guidance')).toBeNull());
  });
});

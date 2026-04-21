import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { VerificationPendingScreen } from '../VerificationPendingScreen';

describe('VerificationPendingScreen', () => {
  it('renders 24–48 hours message', () => {
    render(<VerificationPendingScreen />);
    expect(screen.getByText(/24.48 hours/i)).toBeTruthy();
  });

  it('renders review message without isBothUser banner by default', () => {
    render(<VerificationPendingScreen />);
    expect(screen.queryByText(/explore the platform as a riser/i)).toBeNull();
  });

  it('renders isBothUser banner when isBothUser=true', () => {
    render(<VerificationPendingScreen isBothUser={true} />);
    expect(screen.getByText(/explore the platform as a riser/i)).toBeTruthy();
  });

  it('renders statusBadge when provided', () => {
    render(<VerificationPendingScreen statusBadge={<span>Pending Review</span>} />);
    expect(screen.getByTestId('status-badge')).toBeTruthy();
    expect(screen.getByText('Pending Review')).toBeTruthy();
  });
});

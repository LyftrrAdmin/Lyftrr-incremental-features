'use client';

interface VerificationPendingScreenProps {
  isBothUser?: boolean;
  statusBadge?: React.ReactNode;
}

export function VerificationPendingScreen({ isBothUser, statusBadge }: VerificationPendingScreenProps) {
  return (
    <div className="flex flex-col gap-6 max-w-lg mx-auto text-center">
      {statusBadge && (
        <div className="flex justify-center">
          <span data-testid="status-badge">{statusBadge}</span>
        </div>
      )}

      <div className="flex flex-col gap-3">
        <div className="text-4xl">⏳</div>
        <h1 className="text-2xl font-bold text-text-primary">
          Your Lifter profile is under review
        </h1>
        <p className="text-text-secondary">
          We review all Lifter profiles within{' '}
          <strong className="text-text-primary">24–48 hours</strong> to ensure quality.
          You&apos;ll receive an email once your profile is approved.
        </p>
      </div>

      {isBothUser && (
        <div className="p-4 rounded-card bg-card border border-accent-cyan">
          <p className="text-sm text-text-primary">
            Explore the platform as a Riser while we review your Lifter profile.
            Your Riser access is active now.
          </p>
        </div>
      )}

      <div className="flex flex-col gap-2 text-sm text-text-secondary">
        <p>While you wait, you can:</p>
        <ul className="list-disc list-inside text-left space-y-1">
          <li>Complete your Riser profile</li>
          <li>Browse available Lifters</li>
          <li>Set your learning goals</li>
        </ul>
      </div>
    </div>
  );
}

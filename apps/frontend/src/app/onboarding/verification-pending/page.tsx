import { VerificationPendingScreen } from '@/components/onboarding/VerificationPendingScreen';

export default function VerificationPendingPage() {
  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <VerificationPendingScreen isBothUser={false} />
    </div>
  );
}

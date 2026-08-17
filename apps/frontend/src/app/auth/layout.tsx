import { Suspense } from "react";
import { AuthRedirectGuard } from "../../components/auth/AuthRedirectGuard";
import { TwoPanelShell } from "../../components/auth/TwoPanelShell";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <TwoPanelShell>
      <Suspense>
        <AuthRedirectGuard />
        {children}
      </Suspense>
    </TwoPanelShell>
  );
}

"use client";

import { useSearchParams, useRouter } from "next/navigation";
import { Suspense } from "react";
import { LinkAccountScreen } from "../../../components/auth/LinkAccountScreen";
import type { OAuthProvider } from "@lyftrr/types";

function LinkAccountContent() {
  const params = useSearchParams();
  const router = useRouter();

  const existingProvider = (params.get("existing") ?? "google") as OAuthProvider;
  const pendingProvider = (params.get("pending") ?? "linkedin") as OAuthProvider;
  const nonce = params.get("nonce") ?? "";
  const pendingProviderId = params.get("pendingProviderId") ?? "";

  function handleLink() {
    const url = `/api/auth/link-account?originalProvider=${existingProvider}&pendingProviderId=${encodeURIComponent(pendingProviderId)}&nonce=${encodeURIComponent(nonce)}`;
    window.location.href = url;
  }

  function handleCancel() {
    router.push("/auth");
  }

  return (
    <LinkAccountScreen
      existingProvider={existingProvider}
      pendingProvider={pendingProvider}
      onLink={handleLink}
      onCancel={handleCancel}
    />
  );
}

export default function LinkAccountPage() {
  return (
    <Suspense>
      <LinkAccountContent />
    </Suspense>
  );
}

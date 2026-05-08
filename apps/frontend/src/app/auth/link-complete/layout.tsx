import type { ReactNode } from "react";
import { AppTopBar } from "@/components/ui/AppTopBar";

export default function LinkCompleteLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-background">
      <AppTopBar />
      <main className="flex-1 flex flex-col">{children}</main>
    </div>
  );
}

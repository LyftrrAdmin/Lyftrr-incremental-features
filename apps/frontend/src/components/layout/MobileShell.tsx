import type { ReactNode } from 'react';

interface MobileShellProps {
  children: ReactNode;
}

export function MobileShell({ children }: MobileShellProps) {
  return (
    <div className="flex flex-col min-h-screen bg-base pb-[68px]">
      {children}
    </div>
  );
}

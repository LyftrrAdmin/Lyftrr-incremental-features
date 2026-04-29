import type { ReactNode } from 'react';

interface AppShellProps {
  children: ReactNode;
  leftSidebar?: ReactNode;
  rightSidebar?: ReactNode;
}

export function AppShell({ children, leftSidebar, rightSidebar }: AppShellProps) {
  return (
    <div className="flex h-full min-h-screen bg-base">
      {leftSidebar && (
        <aside className="w-60 hidden lg:flex flex-col flex-shrink-0">
          {leftSidebar}
        </aside>
      )}
      <main className="flex-1 min-w-0 overflow-y-auto">
        {children}
      </main>
      {rightSidebar && (
        <aside className="w-[300px] hidden xl:flex flex-col flex-shrink-0">
          {rightSidebar}
        </aside>
      )}
    </div>
  );
}

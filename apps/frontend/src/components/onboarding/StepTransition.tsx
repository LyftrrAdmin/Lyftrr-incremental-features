'use client';

import type { ReactNode } from 'react';

interface StepTransitionProps {
  children: ReactNode;
  direction: 1 | -1;
}

export function StepTransition({ children, direction }: StepTransitionProps) {
  const translateClass = direction === 1
    ? 'animate-slide-in-right'
    : 'animate-slide-in-left';

  return (
    <div className={`transition-all duration-200 ease-in-out ${translateClass}`}>
      {children}
    </div>
  );
}

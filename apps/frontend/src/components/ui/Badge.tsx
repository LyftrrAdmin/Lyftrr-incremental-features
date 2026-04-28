import type { ReactNode } from 'react';

type BadgeVariant = 'cyan' | 'gold' | 'green' | 'purple' | 'red';

interface BadgeProps {
  children: ReactNode;
  variant: BadgeVariant;
  className?: string;
}

const variantClasses: Record<BadgeVariant, string> = {
  cyan:   'bg-accent-cyan/20 text-accent-cyan',
  gold:   'bg-accent-gold/20 text-accent-gold',
  green:  'bg-accent-green/20 text-accent-green',
  purple: 'bg-accent-purple/20 text-accent-purple',
  red:    'bg-accent-red/20 text-accent-red',
};

export function Badge({ children, variant, className = '' }: BadgeProps) {
  return (
    <span
      className={[
        'inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium',
        variantClasses[variant],
        className,
      ].join(' ')}
    >
      {children}
    </span>
  );
}

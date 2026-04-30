import { useState } from 'react';

interface AvatarProps {
  name: string;
  src?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const sizeClasses = {
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-14 w-14 text-base',
};

export function Avatar({ name, src, size = 'md', className = '' }: AvatarProps) {
  const [imgError, setImgError] = useState(false);
  const initials = getInitials(name);

  if (src && !imgError) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- Arbitrary external URL; next/image needs allowlist
      <img
        src={src}
        alt={name}
        className={['rounded-full object-cover', sizeClasses[size], className].join(' ')}
        onError={() => setImgError(true)}
      />
    );
  }

  return (
    <div
      role="img"
      aria-label={name}
      className={[
        'rounded-full bg-elevated flex items-center justify-center font-semibold text-text-primary',
        sizeClasses[size],
        className,
      ].join(' ')}
    >
      {initials}
    </div>
  );
}

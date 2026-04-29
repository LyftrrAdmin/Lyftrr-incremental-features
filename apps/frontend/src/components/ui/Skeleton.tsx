interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className = '' }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={[
        'bg-elevated animate-pulse rounded-md',
        className,
      ].join(' ')}
    />
  );
}

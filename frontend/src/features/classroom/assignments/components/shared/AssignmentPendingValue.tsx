import { Skeleton } from '@/components/ui/LoadingScreen';

/** Keep the surrounding text line box and replace only its data. */
export function AssignmentPendingValue({ className = 'w-24' }: { className?: string }) {
  return (
    <span className={`relative inline-block align-baseline max-w-full ${className}`} aria-hidden="true">
      <span className="invisible">0</span>
      <Skeleton className="absolute! inset-x-0 top-1/2 -translate-y-1/2 h-[.65em]!" />
    </span>
  );
}

export function AssignmentPendingBadge({ className = 'w-16' }: { className?: string }) {
  return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border">
    <AssignmentPendingValue className={className} />
  </span>;
}

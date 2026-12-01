export interface ElasticProgressBarProps {
  loading: boolean;
  className?: string;
}

/** 2px indeterminate progress sweep bar anchored along a tab/nav track bottom edge. */
export function ElasticProgressBar({ loading, className }: ElasticProgressBarProps) {
  return (
    <div
      className={className ? `elastic-nav-progress ${className}` : 'elastic-nav-progress'}
      data-loading={loading ? 'true' : 'false'}
      aria-hidden="true"
    >
      <div className="elastic-nav-progress-bar" />
    </div>
  );
}

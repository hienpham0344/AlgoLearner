import { useState, useEffect } from 'react';
import { Flame } from 'lucide-react';
import { Skeleton } from '@/components/ui/LoadingScreen';

interface LiveProfilePreviewProps {
  avatarSrc: string | null;
  displayName: string;
  username: string;
  bio: string;
  isPublic: boolean;
  solvedCount?: number;
  streakDays?: number | null;
}

const formatStatNumber = (value: number | null | undefined): string => {
  if (value === null || value === undefined) return '00';
  if (value > 0 && value < 10) return `0${value}`;
  return String(value);
};

const EMPTY_BIO = 'Learning to build, one small step at a time.';

export function LiveProfilePreview(props: LiveProfilePreviewProps | { loading: true }) {
  const preview = 'loading' in props ? undefined : props;
  const loading = !preview;
  const {
    avatarSrc = null,
    displayName = '',
    username = '',
    bio = '',
    isPublic = false,
    solvedCount = 0,
    streakDays = 0,
  } = preview ?? {};
  const initial = username.slice(0, 1).toUpperCase();
  const effectiveName = displayName.trim() || username;
  const [imageError, setImageError] = useState(false);

  useEffect(() => {
    setImageError(false);
  }, [avatarSrc]);

  return (
    <aside className="folder-identity-preview" aria-label="Live profile editorial preview">
      {/* Header Eyebrow */}
      <div className="identity-preview-header">
        <span className="identity-preview-eyebrow">LIVE PREVIEW</span>
        <span className="identity-visibility-pill" data-public={loading ? undefined : isPublic}>
          {loading ? <Skeleton className="profile-value-skeleton profile-value-skeleton--visibility" /> : <>
          <span className="identity-visibility-dot" aria-hidden="true" />
          {isPublic ? 'Public' : 'Private'}
          </>}
        </span>
      </div>

      {/* Identity Card Specimen */}
      <div className="identity-specimen-card">
        {/* Subtle monochrome generative contour waves in top-right */}
        <div className="identity-contour-waves" aria-hidden="true">
          <svg viewBox="0 0 280 190" fill="none" xmlns="http://www.w3.org/2000/svg">
            {Array.from({ length: 12 }, (_, index) => (
              <path
                key={index}
                d={`M ${40 + index * 7} ${-18 + index * 5} C ${140 + index * 3} ${8 + index * 4} ${162 + index * 2} ${104 + index * 3} 290 ${77 + index * 7}`}
                stroke="currentColor"
                strokeWidth="0.7"
              />
            ))}
          </svg>
        </div>

        {/* Squircle Profile Photo */}
        <div className="identity-avatar-squircle">
          {loading ? <Skeleton className="profile-value-skeleton profile-value-skeleton--avatar" /> : avatarSrc && !imageError ? (
            <img
              src={avatarSrc}
              alt={effectiveName}
              className="identity-avatar-img"
              onError={() => setImageError(true)}
            />
          ) : (
            <span className="identity-avatar-fallback">{initial}</span>
          )}
        </div>

        {/* Display Name and Username */}
        <div className="identity-meta">
          <h3 className="identity-name" data-username={!displayName.trim()} title={loading ? undefined : effectiveName} aria-hidden={loading || undefined}>
            {loading ? <Skeleton className="profile-value-skeleton profile-value-skeleton--name" /> : effectiveName}
          </h3>
          <span className="identity-handle" title={loading ? undefined : `@${username}`}>
            {loading ? <Skeleton className="profile-value-skeleton profile-value-skeleton--handle" /> : `@${username}`}
          </span>
        </div>

        {/* Bio Text */}
        <div className="identity-bio-area">
          {loading ? (
            <p className="identity-bio-placeholder profile-pending-bio">
              <span className="profile-pending-bio-measure" aria-hidden="true">{EMPTY_BIO}</span>
              <Skeleton className="profile-value-skeleton profile-value-skeleton--bio" />
            </p>
          ) : bio.trim() ? (
            <p className="identity-bio-text">{bio.trim()}</p>
          ) : (
            <p className="identity-bio-placeholder">
              {EMPTY_BIO}
            </p>
          )}
        </div>

        {/* Hairline Divider */}
        <div className="identity-specimen-divider" aria-hidden="true" />

        {/* Coding Statistics Specimen */}
        <div className="identity-stats-row">
          <div className="identity-stat-cell">
            <strong className="identity-stat-num">{loading ? <Skeleton className="profile-value-skeleton profile-value-skeleton--stat" /> : solvedCount}</strong>
            <span className="identity-stat-label">Solved</span>
          </div>
          <div className="identity-stats-separator" aria-hidden="true" />
          <div className="identity-stat-cell">
            <div className="identity-stat-value-row">
              <strong className="identity-stat-num">{loading ? <Skeleton className="profile-value-skeleton profile-value-skeleton--stat" /> : formatStatNumber(streakDays)}</strong>
              <Flame size={16} className="identity-streak-icon" aria-hidden="true" />
            </div>
            <span className="identity-stat-label">Day streak</span>
          </div>
        </div>
      </div>
    </aside>
  );
}

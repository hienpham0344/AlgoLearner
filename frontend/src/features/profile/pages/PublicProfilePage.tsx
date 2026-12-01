import { useState, useEffect, useRef, type MouseEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Copy, RotateCcw } from 'lucide-react';
import { profileKeys } from '@/features/dashboard/api/dashboardApi';
import { useAuth } from '@/hooks/useAuth';
import { profileApi } from '../api/profileApi';
import { LoadingValue, Skeleton } from '@/components/ui/LoadingScreen';
import { PublicProfileSections } from '../components/PublicProfileSections';
import '../styles/profile.css';
import '../styles/public-folio.css';

export function PublicProfilePage() {
  const { username = '' } = useParams();
  const { isLoading: isRestoringSession } = useAuth();
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [isExtracted, setIsExtracted] = useState(false);
  const [avatarLoadError, setAvatarLoadError] = useState(false);
  const [parallax, setParallax] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const extractTimerRef = useRef<ReturnType<typeof setTimeout>>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout>>(null);

  useEffect(() => {
    setCopied(false);
    setCopyError(false);
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, [username]);

  const query = useQuery({
    queryKey: profileKeys.public(username),
    queryFn: ({ signal }) => profileApi.public(username, signal),
    // Session restoration may clear the query cache when the visitor has no session.
    enabled: Boolean(username) && !isRestoringSession,
    retry: false,
  });

  const isNotFound = isAxiosError(query.error) && query.error.response?.status === 404;
  const avatarSrc = query.data?.avatarUrl
    ? `${query.data.avatarUrl}?t=${query.dataUpdatedAt}`
    : null;

  useEffect(() => {
    setAvatarLoadError(false);
  }, [avatarSrc]);

  // Physical extraction choreograph: document glides up from behind the folder backing
  useEffect(() => {
    if (query.isSuccess) {
      setIsExtracted(false);
      extractTimerRef.current = setTimeout(() => {
        setIsExtracted(true);
      }, 760);
    }
    return () => {
      if (extractTimerRef.current) clearTimeout(extractTimerRef.current);
    };
  }, [query.isSuccess, query.data?.username]);

  // Restrained desktop pointer parallax (1-3px tactile paper depth)
  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (!isExtracted) return;
    // Disable on touch / coarse pointers or when motion is reduced
    if (window.matchMedia('(hover: none) or (prefers-reduced-motion: reduce)').matches) return;

    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const normX = Math.max(-1, Math.min(1, (e.clientX - centerX) / (rect.width / 2)));
    const normY = Math.max(-1, Math.min(1, (e.clientY - centerY) / (rect.height / 2)));
    setParallax({ x: normX, y: normY });
  };

  const handleMouseLeave = () => {
    setParallax({ x: 0, y: 0 });
  };

  const handleCopyLink = async () => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    setCopied(false);
    setCopyError(false);
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(window.location.href);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = window.location.href;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        try {
          if (!document.execCommand('copy')) throw new Error('Copy failed');
        } finally {
          textarea.remove();
        }
      }
      setCopied(true);
      copyTimerRef.current = setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopyError(true);
    }
  };

  return (
    <main className="public-profile-page" lang="en">
      <div className="public-folio-wrap">
        {/* Minimal Editorial Top Navigation */}
        <header className="public-folio-header">
          <Link to="/dashboard" className="public-folio-back">
            <ArrowLeft size={16} aria-hidden="true" />
            <span>AlgoLearn</span>
          </Link>
          <span className="public-folio-badge">COMMUNITY PROFILE</span>
        </header>

        {query.isError ? (
          /* ERROR & PRIVATE STATE: Editorial presentation on tactile paper */
          <div className="public-folio-stage" role="alert">
            <div className="folio-charcoal-backing" aria-hidden="true" />
            <div className="folio-underlay-sheet" aria-hidden="true" />
            <article className="folio-document folio-state-document">
              <div className="folio-doc-header">
                <div className="folio-eyebrow">
                  <span className="folio-eyebrow-brand">ALGOLEARN</span>
                  <span className="folio-eyebrow-slash">/</span>
                  <span className="folio-eyebrow-type">
                    {isNotFound ? 'PRIVATE FOLIO' : 'SYSTEM NOTICE'}
                  </span>
                </div>
              </div>

              <div className="folio-state-body">
                <h1 className="folio-state-title">
                  {isNotFound ? 'Profile unavailable.' : 'Could not load this profile.'}
                </h1>
                <p className="folio-state-desc">
                  {isNotFound
                    ? 'This learner profile is set to private or does not exist.'
                    : 'A network error occurred while retrieving this folio. Please try again.'}
                </p>
                {isNotFound ? (
                  <Link to="/dashboard" className="folio-state-action">
                    <ArrowLeft size={14} aria-hidden="true" />
                    <span>Back to Workspace</span>
                  </Link>
                ) : (
                  <button
                    type="button"
                    className="folio-state-action"
                    onClick={() => query.refetch()}
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                    <span>Try again</span>
                  </button>
                )}
              </div>

              <footer className="folio-footer-signature">
                <span className="folio-footer-motto">THINK. CODE. REPEAT.</span>
                <span className="folio-footer-mark">ALGOLEARN</span>
              </footer>
            </article>
          </div>
        ) : (
          /* SUCCESS STATE: THE LEARNER FOLIO — Extracted Paper Portfolio */
          <div
            className="public-folio-stage"
            onMouseMove={handleMouseMove}
            onMouseLeave={handleMouseLeave}
          >
            {/* LAYER 1: Charcoal Folder Cover (Angled dark backing with smooth radii) */}
            <div
              className="folio-charcoal-backing"
              aria-hidden="true"
              style={{
                transform: `rotate(-1.5deg) translate3d(${parallax.x * 0.8}px, ${parallax.y * 0.8}px, 0)`,
              }}
            />

            {/* LAYER 2: Secondary Warm Paper Sheet (Subtle offset underlay) */}
            <div
              className="folio-underlay-sheet"
              aria-hidden="true"
              style={{
                transform: `rotate(-0.6deg) translate3d(${parallax.x * 1.4}px, ${parallax.y * 1.4}px, 0)`,
              }}
            />

            {/* LAYER 3: The Learner Folio Document (Extracted foreground sheet) */}
            <article
              className="folio-document folio-document-settled"
              aria-busy={query.isPending}
              style={{
                transform: isExtracted
                  ? `translate3d(${parallax.x * 2.5}px, ${parallax.y * 2.5}px, 0)`
                  : undefined,
              }}
            >
              {/* Subtle Monochrome Generative Waves Texture */}
              <div className="folio-contour-waves" aria-hidden="true">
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

              {/* TOP: Document Identity Header & Copy Action */}
              <div className="folio-doc-header">
                <div className="folio-eyebrow">
                  <span className="folio-eyebrow-brand">ALGOLEARN</span>
                  <span className="folio-eyebrow-slash">/</span>
                  <span className="folio-eyebrow-type">LEARNER FOLIO</span>
                </div>

                <button
                  type="button"
                  className="folio-copy-btn"
                  onClick={handleCopyLink}
                  disabled={query.isPending}
                  aria-label={copied ? 'Copied link: public profile link copied' : 'Share profile: copy public profile link'}
                  data-copied={copied}
                >
                  {copied ? (
                    <>
                      <Check size={12} aria-hidden="true" />
                      <span>Copied link</span>
                    </>
                  ) : (
                    <>
                      <Copy size={12} aria-hidden="true" />
                      <span>Share profile</span>
                    </>
                  )}
                </button>
              </div>
              <p className="folio-copy-status" role="status">
                {copyError ? 'Could not copy the link. Copy the address from your browser.' : copied ? 'Profile link copied.' : ''}
              </p>

              {/* MIDDLE: Learner Identity (Prominent Squircle Avatar + Bold Name + Handle) */}
              <div className="folio-identity-row">
                <div className="folio-avatar-squircle">
                  {query.isPending ? <Skeleton className="public-folio-avatar-loading" /> : avatarSrc && !avatarLoadError ? (
                    <img
                      src={avatarSrc}
                      alt={query.data?.username ?? ''}
                      className="folio-avatar-image"
                      onError={() => setAvatarLoadError(true)}
                    />
                  ) : (
                    <span className="folio-avatar-fallback">
                      {query.data?.username.slice(0, 1).toUpperCase()}
                    </span>
                  )}
                </div>

                <div className="folio-identity-text">
                  <h1 className="folio-learner-title" aria-hidden={query.isPending || undefined}>{query.isPending ? <LoadingValue width="70%" /> : query.data?.username}</h1>
                  <span className="folio-learner-handle">{query.isPending ? <LoadingValue width="16ch" /> : `@${query.data?.username}`}</span>
                  <p className="folio-bio-content">
                    {query.isPending ? <LoadingValue width="90%" /> : query.data?.shortBio?.trim() || 'Learning to build, one small step at a time.'}
                  </p>
                </div>
              </div>

              <PublicProfileSections profile={query.data} />
              {query.isPending && <span className="sr-only" role="status">Loading learner folio…</span>}

              {/* FOOTER: Restrained Editorial Document Signature */}
              <footer className="folio-footer-signature">
                <span className="folio-footer-motto">THINK. CODE. REPEAT.</span>
                <span className="folio-footer-mark">ALGOLEARN</span>
              </footer>
            </article>
          </div>
        )}
      </div>
    </main>
  );
}

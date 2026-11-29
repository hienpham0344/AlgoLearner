import { useRef, useState } from 'react';
import { LoadingScreen } from '@/components/ui/LoadingScreen';
import { ProfileSkeleton } from '@/features/profile/components/ProfileSkeleton';
import { ClassroomCardSkeleton } from '@/features/classroom/components/ClassroomCardView';
import './loading-preview.css';

const previews = [
  { id: 'profile', label: 'Profile skeleton' },
  { id: 'content', label: 'List skeleton' },
  { id: 'transition', label: 'Thin progress line' },
] as const;

export function LoadingPreviewPage() {
  const [preview, setPreview] = useState<typeof previews[number]['id']>('profile');
  const [fullscreen, setFullscreen] = useState(false);
  const fullscreenTriggerRef = useRef<HTMLButtonElement>(null);

  return (
    <div className="loading-preview">
      <div className="loading-preview-wrap" inert={fullscreen}>
        <header className="loading-preview-header">
          <div>
            <span className="loading-preview-eyebrow">ALGOLEARN / LOADING</span>
            <h1>Less noise. Same workspace.</h1>
            <p>Layout skeletons for content. A thin line for session and route transitions.</p>
          </div>
          <button ref={fullscreenTriggerRef} type="button" onClick={() => setFullscreen(true)}>Preview fullscreen</button>
        </header>

        <div className="loading-preview-switcher" role="group" aria-label="Loading patterns">
          {previews.map(item => (
            <button
              key={item.id}
              type="button"
              aria-pressed={preview === item.id}
              onClick={() => setPreview(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="loading-preview-stage" role="group" aria-label={previews.find(item => item.id === preview)?.label}>
          <div className="loading-preview-topbar">
            <span>Workspace</span>
            <span className="loading-preview-eyebrow">ALGOLEARN / ACCOUNT</span>
          </div>
          {preview === 'profile' && <ProfileSkeleton />}
          {preview === 'content' && (
            <div role="status" className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
              <span className="sr-only">Loading classrooms…</span>
              {[0, 1, 2].map(card => <ClassroomCardSkeleton key={card} />)}
            </div>
          )}
          {preview === 'transition' && <LoadingScreen variant="page" appearance="line" message="Loading your profile…" />}
        </div>

        <section className="loading-preview-inline" aria-label="Inline loading preview">
          <span className="loading-preview-eyebrow">WITHIN A PANEL</span>
          <LoadingScreen variant="inline" message="Loading notifications…" />
        </section>
      </div>

      {fullscreen && (
        <>
          <LoadingScreen variant="fullscreen" message="Preparing your workspace…" />
          <button className="loading-preview-close" type="button" onClick={() => {
            setFullscreen(false);
            requestAnimationFrame(() => fullscreenTriggerRef.current?.focus());
          }} autoFocus>
            Close fullscreen preview
          </button>
        </>
      )}
    </div>
  );
}

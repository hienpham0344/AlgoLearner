import { useState } from 'react';
import { ComponentLoading } from '@/components/ui/ComponentLoading';
import { ProfileSkeleton } from '@/features/profile/components/ProfileSkeleton';
import { ClassroomCardSkeleton } from '@/features/classroom/components/ClassroomCardView';
import './loading-preview.css';

const previews = [
  { id: 'profile', label: 'Profile skeleton' },
  { id: 'content', label: 'List skeleton' },
  { id: 'component', label: 'Component loading' },
] as const;

export function LoadingPreviewPage() {
  const [preview, setPreview] = useState<typeof previews[number]['id']>('profile');

  return (
    <div className="loading-preview">
      <div className="loading-preview-wrap">
        <header className="loading-preview-header">
          <div>
            <span className="loading-preview-eyebrow">ALGOLEARN / LOADING</span>
            <h1>Less noise. Same workspace.</h1>
            <p>Loading stays where the content will appear.</p>
          </div>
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
          {preview === 'component' && <ComponentLoading message="Loading your profile…" />}
        </div>
      </div>
    </div>
  );
}

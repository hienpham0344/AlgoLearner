import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { classifyPracticeError } from '../../api/practiceApi';
import type { SavedDraftMetadata } from '../../types';
import { buildProblemWorkspacePath } from '../../utils/practiceFormatters';
import { PatternRenderer } from '../generative-patterns/PatternRenderer';
import { resolvePattern } from '../generative-patterns/patternCore';

interface ClassroomEntry {
  id: string;
  name: string;
  description?: string | null;
}

interface Props {
  classrooms: ClassroomEntry[];
  total: number;
  page: number;
  totalPages: number;
  pending: boolean;
  error: unknown;
  recentDraft: SavedDraftMetadata | null;
  onRetry: () => void;
  onPageChange: (page: number) => void;
  onSwitchToPublic: () => void;
}

function AtelierCover({ classroom }: { classroom: ClassroomEntry }) {
  const pattern = resolvePattern(classroom);
  const libraryHref = `/student/classrooms/${encodeURIComponent(classroom.id)}/practice`;

  return (
    <article
      className="atelier-cover"
      data-tone={pattern.surface}
      data-family={pattern.family}
    >
      <div className="atelier-illustration">
        <PatternRenderer config={pattern} />
      </div>
      <div className="atelier-content">
        <h2>{classroom.name}</h2>
        <p title={classroom.description || undefined}>
          {classroom.description || 'Classroom coding practice'}
        </p>
      </div>
      <div className="atelier-action">
        <Link to={libraryHref}>
          <span>Open library</span>
          <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}

export function ClassroomAtelier({
  classrooms,
  total,
  page,
  totalPages,
  pending,
  error,
  recentDraft,
  onRetry,
  onPageChange,
  onSwitchToPublic,
}: Props) {
  return (
    <div className="atelier-page practice-view-enter">
      <div className="practice-source-nav-bar">
        <nav className="practice-source-nav" aria-label="Practice source">
          <span aria-current="page">Classroom practice</span>
          <button
            type="button"
            className="practice-source-nav-btn"
            onClick={onSwitchToPublic}
          >
            Public catalog
          </button>
        </nav>

        {recentDraft && (
          <Link
            className="practice-inline-resume"
            to={buildProblemWorkspacePath(
              recentDraft.scope,
              recentDraft.classroomId,
              recentDraft.problemId,
            )}
          >
            <span className="practice-inline-resume-tag">CONTINUE DRAFT</span>
            <strong>{recentDraft.title}</strong>
            <ArrowRight size={13} aria-hidden="true" />
          </Link>
        )}
      </div>

      <header className="atelier-page-head">
        <div>
          <h1>Your classrooms.</h1>
          <p>Choose an enrolled classroom to browse and practice its problem set.</p>
        </div>
        {!pending && !error && <span className="atelier-enrolled">{total} enrolled</span>}
      </header>

      {pending ? (
        <div role="status" className="atelier-grid">
          <div className="atelier-skeleton" />
          <div className="atelier-skeleton" />
          <span className="sr-only">Loading enrolled classrooms…</span>
        </div>
      ) : error ? (
        <div role="alert" className="atelier-notice">
          <h2>{classifyPracticeError(error).heading}</h2>
          <p>{classifyPracticeError(error).message}</p>
          <button type="button" onClick={onRetry}>
            Retry
          </button>
        </div>
      ) : classrooms.length === 0 ? (
        <div className="atelier-notice">
          <h2>No enrolled classrooms yet.</h2>
          <p>Join a classroom with an invite code to access its coding problem library.</p>
          <div className="flex flex-wrap gap-2 mt-4">
            <Link to="/student/classrooms">Open My classes</Link>
            <button type="button" onClick={onSwitchToPublic}>
              Browse Public catalog
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="atelier-grid">
            {classrooms.map(classroom => (
              <AtelierCover key={classroom.id} classroom={classroom} />
            ))}
          </div>

          {totalPages > 1 && (
            <nav className="atelier-pagination" aria-label="Classroom pages">
              <span>
                Page {page + 1} of {totalPages}
              </span>
              <div>
                <button
                  type="button"
                  disabled={page === 0}
                  onClick={() => onPageChange(page - 1)}
                >
                  <ArrowLeft size={14} aria-hidden="true" />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages - 1}
                  onClick={() => onPageChange(page + 1)}
                >
                  <span>Next</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </button>
              </div>
            </nav>
          )}
        </>
      )}
    </div>
  );
}

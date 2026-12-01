import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { PracticeDetail, PracticeSummary, TeacherTestcase } from '../../types';
import { formatCompactDateTimeUtc7, formatPracticeStatusLabel } from '../../utils/practiceFormatters';
import { evaluatePublishReadiness } from '../../utils/practiceValidation';
import { ActionMenu, type ActionMenuItem } from './ActionMenu';
import { PracticeSwitcher } from './PracticeSwitcher';

interface PracticeDetailHeaderProps {
  classroomId: string;
  libraryBackTo: string;
  detail: PracticeDetail;
  allPractices: PracticeSummary[];
  recentPracticeIds: string[];
  testcases: TeacherTestcase[];
  loadingTestcases: boolean;
  classroomArchived: boolean;
  isBusy: boolean;
  onSwitchPractice: (practiceId: string) => void;
  onGoToTestcases: () => void;
  onRequestPublish: () => void;
  onRequestArchive: () => void;
  onRequestDelete: () => void;
}

/**
 * Editorial 4-layer detail header:
 * 1. Back to Library + Switch exercise popover
 * 2. Publication status dot + testcase version + publish readiness hint
 * 3. Confident wrapping title (28-34px) + primary action + overflow menu
 * 4. Secondary policy & timestamps metadata
 */
export const PracticeDetailHeader: React.FC<PracticeDetailHeaderProps> = ({
  classroomId,
  libraryBackTo,
  detail,
  allPractices,
  recentPracticeIds,
  testcases,
  loadingTestcases,
  classroomArchived,
  isBusy,
  onSwitchPractice,
  onGoToTestcases,
  onRequestPublish,
  onRequestArchive,
  onRequestDelete,
}) => {
  const readiness = evaluatePublishReadiness(testcases);
  const editUrl = `/teacher/classrooms/${encodeURIComponent(classroomId)}/practice/${encodeURIComponent(detail.id)}/edit`;

  const overflowItems: ActionMenuItem[] = [];
  if (detail.status === 'PUBLISHED' && !classroomArchived) {
    overflowItems.push({
      id: 'archive',
      label: 'Archive exercise',
      onSelect: onRequestArchive,
    });
  }
  if (detail.status === 'DRAFT' && !classroomArchived) {
    overflowItems.push({
      id: 'delete',
      label: 'Delete draft',
      tone: 'danger',
      onSelect: onRequestDelete,
    });
  }

  return (
    <header className="ps-detail-header">
      <div className="ps-detail-nav-row">
        <Link to={libraryBackTo} className="ps-back-library-link">
          <ArrowLeft size={14} aria-hidden="true" />
          <span>Practice Library</span>
        </Link>

        {allPractices.length > 0 && (
          <PracticeSwitcher
            practices={allPractices}
            currentPracticeId={detail.id}
            currentTitle={detail.title}
            recentIds={recentPracticeIds}
            onSelect={onSwitchPractice}
          />
        )}
      </div>

      <div className="ps-detail-status-line">
        <span className="ps-status-indicator" data-status={detail.status}>
          <span className="ps-status-dot" aria-hidden="true" />
          <span>{formatPracticeStatusLabel(detail.status)}</span>
        </span>
        <span className="ps-dot-sep" aria-hidden="true">
          ·
        </span>
        <span>Testcases v{detail.testcaseVersion}</span>

        {detail.status === 'DRAFT' && !loadingTestcases && !readiness.ready && (
          <>
            <span className="ps-dot-sep" aria-hidden="true">
              ·
            </span>
            <button type="button" className="ps-inline-link-warn" onClick={onGoToTestcases}>
              {readiness.missingReasons.join(' ')} Open testcases
            </button>
          </>
        )}
      </div>

      <div className="ps-detail-title-row">
        <div className="ps-detail-title-col">
          <h1 className="ps-detail-title">{detail.title}</h1>
          <p className="ps-detail-meta">
            Ungraded · No deadline · Unlimited attempts · Updated {formatCompactDateTimeUtc7(detail.updatedAt)}
          </p>
        </div>

        <div className="ps-detail-actions">
          {detail.status === 'DRAFT' && !classroomArchived && (
            <button
              type="button"
              className="ps-btn-primary"
              disabled={isBusy || loadingTestcases || !readiness.ready}
              title={
                readiness.ready
                  ? 'Publish exercise for enrolled students'
                  : readiness.missingReasons.join(' ')
              }
              onClick={onRequestPublish}
            >
              Publish
            </button>
          )}

          {detail.status !== 'ARCHIVED' && !classroomArchived && (
            <Link
              to={editUrl}
              className={detail.status === 'PUBLISHED' ? 'ps-btn-primary' : 'ps-btn-secondary'}
            >
              Edit exercise
            </Link>
          )}

          <ActionMenu
            items={overflowItems}
            triggerLabel={`More actions for ${detail.title}`}
            triggerClassName="ps-btn-secondary ps-more-trigger"
            disabled={isBusy}
          />
        </div>
      </div>
    </header>
  );
};


import React from 'react';
import { Eye } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { PracticeSummary } from '../../types';
import {
  formatCompactDateUtc7,
  formatLanguageLabel,
  formatPracticeStatusLabel,
  formatProblemTypeLabel,
  formatVietnamDateTime,
} from '../../utils/practiceFormatters';
import { ActionMenu, type ActionMenuItem } from './ActionMenu';

interface PracticeTableProps {
  classroomId: string;
  items: PracticeSummary[];
  lessonTitles: Map<string, string>;
  classroomArchived: boolean;
  previewPracticeId: string | null;
  onOpenDetail: (practiceId: string) => void;
  onPreview: (practiceId: string, trigger?: HTMLElement | null) => void;
  onEdit: (practiceId: string) => void;
  onManageTestcases: (practiceId: string) => void;
  onRequestArchive: (practice: PracticeSummary) => void;
  onRequestDelete: (practice: PracticeSummary) => void;
}

/**
 * Full-width natural-flow Exercise Collection with adaptive column sizing,
 * consolidated mobile metadata, and zero horizontal/vertical internal scrollbars.
 */
export const PracticeTable: React.FC<PracticeTableProps> = ({
  classroomId,
  items,
  lessonTitles,
  classroomArchived,
  previewPracticeId,
  onOpenDetail,
  onPreview,
  onEdit,
  onManageTestcases,
  onRequestArchive,
  onRequestDelete,
}) => (
  <div className="ps-collection-surface">
    <table className="ps-data-table ps-library-table">
      <colgroup>
        <col className="ps-col-w-exercise" />
        <col className="ps-col-w-status" />
        <col className="ps-col-w-lesson" />
        <col className="ps-col-w-updated" />
        <col className="ps-col-w-actions" />
      </colgroup>
      <thead>
        <tr>
          <th scope="col">Exercise</th>
          <th scope="col" className="ps-col-status">
            Status
          </th>
          <th scope="col" className="ps-col-lesson">
            Lesson
          </th>
          <th scope="col" className="ps-col-updated">
            Updated
          </th>
          <th scope="col" className="ps-col-actions">
            <span className="sr-only">Actions</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {items.map(item => {
          const detailUrl = `/teacher/classrooms/${encodeURIComponent(classroomId)}/practice/${encodeURIComponent(item.id)}`;
          const isPreviewed = previewPracticeId === item.id;
          const linkedLesson = item.lessonId ? lessonTitles.get(item.lessonId) : null;

          const rowMenuItems: ActionMenuItem[] = [
            {
              id: 'preview',
              label: 'Quick preview',
              onSelect: () => onPreview(item.id),
            },
            {
              id: 'open',
              label: 'Open exercise',
              onSelect: () => onOpenDetail(item.id),
            },
            {
              id: 'testcases',
              label: 'Manage testcases',
              onSelect: () => onManageTestcases(item.id),
            },
          ];

          if (item.status !== 'ARCHIVED' && !classroomArchived) {
            rowMenuItems.push({
              id: 'edit',
              label: 'Edit configuration',
              onSelect: () => onEdit(item.id),
            });
          }

          if (item.status === 'PUBLISHED' && !classroomArchived) {
            rowMenuItems.push({
              id: 'archive',
              label: 'Archive exercise',
              onSelect: () => onRequestArchive(item),
            });
          }

          if (item.status === 'DRAFT' && !classroomArchived) {
            rowMenuItems.push({
              id: 'delete',
              label: 'Delete draft',
              tone: 'danger',
              onSelect: () => onRequestDelete(item),
            });
          }

          return (
            <tr
              key={item.id}
              className="ps-clickable-row ps-library-row"
              data-selected={isPreviewed ? 'true' : 'false'}
              onClick={event => {
                if ((event.target as HTMLElement).closest('a, button')) return;
                onOpenDetail(item.id);
              }}
            >
              <td>
                <div className="ps-row-title-cell">
                  <Link
                    to={detailUrl}
                    title={item.title}
                    className="ps-row-title-link ps-clamp-2"
                    onClick={event => {
                      event.preventDefault();
                      onOpenDetail(item.id);
                    }}
                  >
                    {item.title}
                  </Link>
                  <div className="ps-row-meta-stack">
                    <span className="ps-row-submeta">
                      {formatProblemTypeLabel(item.problemType)} ·{' '}
                      {item.allowedLanguages.map(formatLanguageLabel).join(' · ')}
                    </span>
                    <span className="ps-row-limits ps-mono-val">
                      {item.timeLimitMs} ms · {item.memoryLimitMb} MB
                    </span>
                    <span className="ps-row-responsive-meta">
                      <span className="ps-status-indicator" data-status={item.status}>
                        <span className="ps-status-dot" aria-hidden="true" />
                        <span>{formatPracticeStatusLabel(item.status)}</span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{linkedLesson || 'Independent'}</span>
                      <span aria-hidden="true">·</span>
                      <time dateTime={item.updatedAt}>{formatCompactDateUtc7(item.updatedAt)}</time>
                    </span>
                  </div>
                </div>
              </td>

              <td className="ps-col-status">
                <span className="ps-status-indicator" data-status={item.status}>
                  <span className="ps-status-dot" aria-hidden="true" />
                  <span>{formatPracticeStatusLabel(item.status)}</span>
                </span>
              </td>

              <td className="ps-col-lesson">
                {linkedLesson ? (
                  <span className="ps-lesson-name" title={linkedLesson}>
                    {linkedLesson}
                  </span>
                ) : (
                  <span className="ps-muted-dash">Independent</span>
                )}
              </td>

              <td className="ps-col-updated">
                <time dateTime={item.updatedAt} title={formatVietnamDateTime(item.updatedAt)}>
                  {formatCompactDateUtc7(item.updatedAt)}
                </time>
              </td>

              <td className="ps-col-actions">
                <div className="ps-row-actions-cluster">
                  <button
                    type="button"
                    className="ps-icon-btn ps-row-preview-btn"
                    aria-label={`Quick preview ${item.title}`}
                    title="Quick preview"
                    onClick={event => {
                      event.stopPropagation();
                      onPreview(item.id, event.currentTarget);
                    }}
                  >
                    <Eye size={15} aria-hidden="true" />
                  </button>

                  <ActionMenu
                    items={rowMenuItems}
                    triggerLabel={`Actions for ${item.title}`}
                    align="end"
                  />
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
);

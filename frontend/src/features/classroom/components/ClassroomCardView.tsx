import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';
import type { ClassroomStatus, JoinMode } from '../types';
import { UserAvatar } from './UserAvatar';
import {
  BookOpenText,
  Users,
  Copy,
  Check,
  Lock,
  ArrowRight,
  Archive,
  LogOut,
  Share2,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { LoadingValue } from '@/components/ui/LoadingScreen';

interface ClassroomCardLayoutProps {
  titleId?: string;
  notice?: ReactNode;
  header: ReactNode;
  title: ReactNode;
  description: ReactNode;
  metadata?: ReactNode;
  actions: ReactNode;
  loading?: boolean;
}

function ClassroomCardLayout({ titleId, notice, header, title, description, metadata, actions, loading }: ClassroomCardLayoutProps) {
  return (
    <article className="classroom-card group" aria-labelledby={titleId} aria-hidden={loading || undefined}>
      <div>
        {notice}
        <div className="classroom-card-header">{header}</div>
        <h3 id={titleId} className="classroom-card-title">{title}</h3>
        <div className="classroom-card-desc">{description}</div>
      </div>
      <div>
        {metadata}
        <div className="classroom-card-foot">{actions}</div>
      </div>
    </article>
  );
}

/** Placeholders occupy the same slots as the card they replace. */
export function ClassroomCardSkeleton({ showClassCode = false, isEnrolled = false }: { showClassCode?: boolean; isEnrolled?: boolean }) {
  return (
    <ClassroomCardLayout
      loading
      header={<>
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="inline-flex items-center text-[10.5px] font-bold px-2.5 py-0.5 rounded-md"><LoadingValue width="6ch" /></span>
          <span className="inline-flex items-center text-[10.5px] font-medium px-2 py-0.5 rounded-md bg-white/80 text-slate-600 border border-slate-200/80"><LoadingValue width="8ch" /></span>
          {isEnrolled && <span className="inline-flex items-center text-[10.5px] font-bold px-2 py-0.5 rounded-md bg-slate-900 text-white">Enrolled</span>}
        </div>
        {showClassCode && <span className="classroom-code-chip"><LoadingValue width="8ch" /><Copy size={11} className="text-slate-400" aria-hidden="true" /></span>}
      </>}
      title={<LoadingValue width="75%" />}
      description={<LoadingValue width="100%" />}
      actions={<><span /> <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 px-3 py-1.5 rounded-lg bg-white/80 border border-slate-200/80 shadow-2xs"><span>Open Classroom</span><ArrowRight size={13} aria-hidden="true" /></span></>}
    />
  );
}

interface ClassroomCardViewProps {
  classroom: { id: string; name: string; description: string | null; status: ClassroomStatus; classCode: string | null; codeLocked: boolean; joinMode: JoinMode; joiningOpen: boolean };
  destinationUrl: string;
  showClassCode?: boolean;
  isEnrolled?: boolean;
  isPendingApproval?: boolean;
  ownerName?: string;
  activeMembersCount?: number;
  lessonSummary?: { totalCount: number; publishedCount: number; completedCount: number };
  onArchive?: () => void;
  onLeave?: () => void;
  onTransfer?: () => void;
  additionalAction?: ReactNode;
}

/** Shared visual card. All metadata comes from its caller, never from a prototype store. */
export const ClassroomCardView: React.FC<ClassroomCardViewProps> = ({
  classroom, destinationUrl, showClassCode = false, isEnrolled = false, isPendingApproval = false,
  ownerName, activeMembersCount, lessonSummary, onArchive, onLeave, onTransfer, additionalAction,
}) => {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);

  const handleCopyCode = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!classroom.classCode) return;
    try {
      await navigator.clipboard.writeText(classroom.classCode);
      setCopied(true);
      setCopyError(false);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyError(true);
    }
  };

  return (
      <ClassroomCardLayout
        titleId={`class-title-${classroom.id}`}
        notice={copyError && <p role="alert" className="text-xs text-rose-700">Could not copy class code.</p>}
        header={<>
          <div className="flex items-center gap-1.5 flex-wrap">
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                classroom.status === 'ACTIVE'
                  ? 'text-slate-700'
                  : 'text-slate-500'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  classroom.status === 'ACTIVE' ? 'bg-emerald-500' : 'bg-slate-400'
                }`}
                aria-hidden="true"
              />
              {classroom.status === 'ACTIVE' ? 'Active' : classroom.status === 'ARCHIVED' ? 'Archived' : String(classroom.status).toLowerCase()}
            </span>

            <span className="inline-flex items-center text-[10.5px] font-medium px-2 py-0.5 rounded-md bg-white/80 text-slate-600 border border-slate-200/80">
              {!classroom.joiningOpen ? 'Joining Closed' : classroom.joinMode === 'AUTO_JOIN' ? 'Auto Join' : 'Approval Required'}
            </span>

            {isEnrolled && (
              <span className="inline-flex items-center text-[10.5px] font-bold px-2 py-0.5 rounded-md bg-slate-900 text-white">
                Enrolled
              </span>
            )}

            {isPendingApproval && (
              <span className="inline-flex items-center text-[10.5px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-300">
                Pending Approval
              </span>
            )}
          </div>

          {showClassCode && classroom.classCode && (
            <button
              type="button"
              onClick={event => void handleCopyCode(event)}
              className="classroom-code-chip"
              title="Click to copy Class Code"
              aria-label={`Copy class code ${classroom.classCode}`}
            >
              {classroom.codeLocked ? (
                <Lock size={12} className="text-slate-600" aria-hidden="true" />
              ) : null}
              <span>{classroom.classCode}</span>
              {copied ? (
                <Check size={12} className="text-slate-900" aria-hidden="true" />
              ) : (
                <Copy size={11} className="text-slate-400" aria-hidden="true" />
              )}
            </button>
          )}
        </>}

        title={
          <Link
            to={destinationUrl}
            className="hover:text-slate-600 transition-colors"
          >
            {classroom.name}
          </Link>
        }

        description={classroom.description || 'No description provided yet.'}

        metadata={(ownerName || lessonSummary || activeMembersCount !== undefined) && <div className="classroom-card-meta">
          {ownerName && <div className="flex items-center gap-2 min-w-0" title={`Instructor: ${ownerName}`}>
            <UserAvatar name={ownerName} size="xs" presence="ACTIVE" />
            <span className="font-semibold text-slate-800 truncate text-xs">{ownerName}</span>
          </div>}

          <div className="flex items-center gap-3 shrink-0 text-xs text-slate-600 font-medium ml-auto">
            {lessonSummary && <span className="inline-flex items-center gap-1" title="Classroom Lessons">
              <BookOpenText size={13} className="text-slate-400 shrink-0" aria-hidden="true" />
              <strong className="font-semibold text-slate-900">{lessonSummary.totalCount}</strong>{' '}
              {lessonSummary.totalCount === 1 ? 'lesson' : 'lessons'}
              {isEnrolled && lessonSummary.publishedCount > 0 && (
                <span className="text-slate-400">
                  ({lessonSummary.completedCount}/{lessonSummary.publishedCount})
                </span>
              )}
            </span>}

            {activeMembersCount !== undefined && <span className="inline-flex items-center gap-1" title="Active Enrolled Students">
              <Users size={13} className="text-slate-400 shrink-0" aria-hidden="true" />
              <span>
                <strong className="font-semibold text-slate-900">{activeMembersCount}</strong>{' '}
                {activeMembersCount === 1 ? 'student' : 'students'}
              </span>
            </span>}
          </div>
        </div>}

        actions={<>
          <div className="flex items-center gap-2">
            {isEnrolled && onLeave && (
              <Button
                variant="ghost"
                size="sm"
                className="text-xs text-slate-600 hover:bg-slate-100 hover:text-slate-900 h-8 px-2.5"
                onClick={onLeave}
              >
                <LogOut size={13} className="mr-1 shrink-0" aria-hidden="true" />
                Leave
              </Button>
            )}

            {classroom.status === 'ACTIVE' &&
              onArchive && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-xs text-slate-500 hover:text-slate-800 h-8 px-2.5"
                  onClick={onArchive}
                  title="Archive this classroom"
                >
                  <Archive size={13} className="mr-1 shrink-0" aria-hidden="true" />
                  Archive
                </Button>
              )}

            {onTransfer && (
              <Button
                variant="ghost"
                size="sm"
                className="text-xs text-slate-600 hover:bg-slate-100 hover:text-slate-900 h-8 px-2.5"
                onClick={onTransfer}
                title="Transfer classroom ownership"
              >
                <Share2 size={13} className="mr-1 shrink-0" aria-hidden="true" />
                Transfer
              </Button>
            )}
            {additionalAction}
          </div>

          <Link
            to={destinationUrl}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 hover:text-slate-700 px-3 py-1.5 rounded-lg bg-white/80 hover:bg-white transition-all border border-slate-200/80 shadow-2xs"
          >
            <span>Open Classroom</span>
            <ArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </Link>
        </>}
      />
  );
};

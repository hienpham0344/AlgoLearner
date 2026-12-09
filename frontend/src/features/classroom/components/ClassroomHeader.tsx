import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Check, Copy, KeyRound, Lock, Users } from 'lucide-react';
import { adminAccountsApi, adminAccountKeys } from '@/features/admin/api/adminAccountsApi';
import { formatUtcToVn } from '@/features/admin/utils/adminFormatters';
import { AdminStatusPill } from '@/features/admin/components/AdminEditorialPrimitives';
import { InteractiveCourseBackground } from '@/features/dashboard/components/InteractiveCourseBackground';
import type { ClassroomShellModel } from '../hooks/useClassroomShellData';
import { ClassroomPendingText } from './ClassroomContentSkeletons';
import { ClassroomHeaderActions } from './ClassroomHeaderActions';
import { UserAvatar } from './UserAvatar';

export function AdminClassroomGovernanceHeader({ model }: { model: ClassroomShellModel }) {
  const { classroom, classId, counts, isLoading } = model;
  const [copyState, setCopyState] = useState<'copied' | 'failed'>();
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current);
  }, []);
  const teacherDirectory = useQuery({
    queryKey: [...adminAccountKeys.all, 'classroom-teacher-directory'],
    enabled: Boolean(model.canAccess && classroom && !('ownerName' in classroom)),
    staleTime: 60_000,
    queryFn: async () => {
      const params = { role: 'TEACHER', size: 100 } as const;
      const first = await adminAccountsApi.list(params);
      const teachers = [...first.items];
      for (let page = 1; page < first.pagination.totalPages; page += 1) {
        const next = await adminAccountsApi.list({ ...params, page });
        teachers.push(...next.items);
      }
      return teachers;
    },
  });

  if (!classroom) return isLoading ? (
    <header
      className="classroom-summary-card relative overflow-hidden mb-7 p-6 sm:p-8 rounded-2xl bg-[#090909] text-white border border-white/12 shadow-[0_16px_36px_-12px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.12)] cursor-default"
      role="status"
      aria-busy="true"
    >
      <span className="sr-only">Loading classroom…</span>
      <InteractiveCourseBackground variant="hero" />
      <div className="relative z-10 space-y-3.5">
        <div className="flex items-center gap-2">
          <ClassroomPendingText className="w-16" />
          <ClassroomPendingText className="w-24" />
        </div>
        <ClassroomPendingText className="h-8 w-64 max-w-full" />
        <ClassroomPendingText className="w-96 max-w-full" />
      </div>
    </header>
  ) : null;

  const { classCode } = classroom;
  const owner = teacherDirectory.data?.find(teacher => teacher.id === classroom.ownerId);
  const ownerName = 'ownerName' in classroom ? classroom.ownerName : owner?.fullName || owner?.username;
  const ownerEmail = 'ownerEmail' in classroom ? classroom.ownerEmail : owner?.email;
  const joinPolicy = classroom.codeLocked ? 'Code Locked'
    : !classroom.joiningOpen ? 'Joining Closed'
      : classroom.joinMode === 'REQUIRE_APPROVAL' ? 'Approval Required' : 'Auto Join';
  const activeMembersCount = counts.members.status === 'ready' ? counts.members.value : null;

  async function copyCode() {
    if (!classCode) return;
    if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current);
    try {
      await navigator.clipboard.writeText(classCode);
      setCopyState('copied');
      copyTimerRef.current = setTimeout(() => {
        copyTimerRef.current = null;
        setCopyState(current => (current === 'copied' ? undefined : current));
      }, 2000);
    } catch {
      setCopyState('failed');
    }
  }

  return (
    <header
      className="classroom-summary-card relative overflow-hidden mb-7 p-6 sm:p-8 rounded-2xl bg-[#090909] text-white border border-white/12 shadow-[0_16px_36px_-12px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.12)] cursor-default"
      aria-labelledby="classroom-title"
    >
      <InteractiveCourseBackground variant="hero" />
      <div
        className="absolute inset-0 pointer-events-none rounded-2xl"
        aria-hidden="true"
        style={{
          background:
            'radial-gradient(58% 92% at 14% 48%, rgba(9, 9, 9, 0.72) 0%, rgba(9, 9, 9, 0) 100%)',
        }}
      />

      <div className="relative z-10 flex flex-col lg:flex-row lg:items-start justify-between gap-5">
        <div className="space-y-3.5 flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <nav aria-label="Classroom governance breadcrumb" className="inline-flex items-center gap-1.5 text-[11.5px] text-[#A0A0A0] mr-1">
              <Link to="/admin/classrooms" className="font-semibold text-[#E5E5E5] hover:text-white underline underline-offset-2">Classrooms</Link>
              <span aria-hidden="true">/</span>
              <span aria-current="page" className="break-all font-mono text-[#A0A0A0]">{classCode || classId}</span>
            </nav>

            <span
              className={`inline-flex items-center text-[11.5px] font-semibold px-2.5 py-0.5 rounded-md border ${
                classroom.status === 'ACTIVE'
                  ? 'bg-white/10 text-[#FFFFFF] border-white/20'
                  : 'bg-[#171717] text-[#A0A0A0] border-white/10'
              }`}
            >
              {classroom.status}
            </span>

            <span className="text-[11.5px] font-medium px-2.5 py-0.5 rounded-md bg-white/5 text-[#E5E5E5] border border-white/10">
              {joinPolicy}
            </span>

            {classroom.codeLocked && (
              <span className="inline-flex items-center gap-1 text-[11.5px] font-medium px-2.5 py-0.5 rounded-md bg-white/5 text-[#E5E5E5] border border-white/10">
                <Lock size={11} className="shrink-0 text-[#A0A0A0]" />
                Code Locked
              </span>
            )}
          </div>

          <h1
            id="classroom-title"
            className="min-w-0 break-words text-2xl sm:text-3xl font-extrabold text-[#FFFFFF] tracking-tight leading-tight"
          >
            {classroom.name}
          </h1>

          <div className="flex items-center gap-3 pt-0.5">
            <UserAvatar
              name={ownerName || classroom.ownerId}
              size="md"
              presence="ACTIVE"
              ringColor="ring-[#141517]"
              className="[&>div:first-child]:bg-[#1c1c1c] [&>div:first-child]:border-white/15 [&>div:first-child]:text-[#E5E5E5] [&>div:first-child]:shadow-inner"
            />
            <div className="min-w-0">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#A0A0A0] block leading-tight">
                Instructor
              </span>
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-sm font-bold text-[#FFFFFF] leading-tight break-all">
                  {ownerName || classroom.ownerId}
                </span>
                {ownerEmail && <span className="text-xs text-[#A0A0A0] break-all">{ownerEmail}</span>}
              </div>
            </div>
          </div>

          {classroom.description && (
            <p className="break-words text-xs sm:text-sm text-[#A0A0A0] max-w-3xl leading-relaxed pt-1">
              {classroom.description}
            </p>
          )}
        </div>

        <div className="classroom-header-actions flex flex-col items-start lg:items-end gap-2 shrink-0 self-start pt-1">
          <ClassroomHeaderActions key={classId} model={model} showPreviewExit={false} teacherDirectory={teacherDirectory} />
        </div>
      </div>

      <div className="relative z-10 mt-6 pt-4 border-t border-white/10 flex flex-wrap items-center gap-4 sm:gap-6 text-xs text-[#A0A0A0]">
        <div className="inline-flex items-center gap-1.5" aria-busy={counts.members.status === 'loading'}>
          <Users size={14} className="text-[#A0A0A0] shrink-0" />
          <span>
            <strong className="font-semibold text-[#FFFFFF] tabular-nums">
              {counts.members.status === 'loading' ? <span role="status">Loading…</span> : activeMembersCount ?? '—'}
            </strong>{' '}
            {activeMembersCount === 1 ? 'student enrolled' : 'students enrolled'}
          </span>
        </div>

        {classCode && (
          <div className="inline-flex items-center gap-1.5 font-mono">
            <KeyRound size={14} className="text-[#A0A0A0] shrink-0" />
            <span className="text-[#A0A0A0]">Code:</span>
            <button
              type="button"
              onClick={copyCode}
              className="classroom-code-copy-btn inline-flex items-center gap-1.5 font-bold text-[#FFFFFF] hover:text-[#E5E5E5] bg-white/10 hover:bg-white/15 border border-white/15 px-2.5 py-0.5 rounded transition-colors"
              title="Copy class code"
              aria-label={`Copy class code ${classCode}`}
            >
              <span>{classCode}</span>
              {copyState === 'copied' ? (
                <Check size={12} className="text-[#FFFFFF]" />
              ) : (
                <Copy size={11} className="text-[#A0A0A0]" />
              )}
            </button>
          </div>
        )}

        <span role="status" className={copyState === 'failed' ? 'text-xs text-rose-300' : 'sr-only'}>
          {copyState === 'copied' ? 'Class code copied.' : copyState === 'failed' ? 'Copy failed. Select the code to copy it manually.' : ''}
        </span>
      </div>
    </header>
  );
}

type AuditSummary = {
  id: string;
  action: string;
  actor: string;
  outcome: 'SUCCESS' | 'FAILURE';
  reason: string;
  target: string;
  createdAt: string;
};

export function RecentClassroomAuditTrail({ entries, href, loading, onRetry, demo }: {
  entries: AuditSummary[];
  href: string;
  loading?: boolean;
  onRetry?: () => void;
  demo?: boolean;
}) {
  return (
    <section className="admin-card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="admin-card-title">Recent Classroom Audit Trail</h2>
        <Link className="text-sm font-semibold underline" to={href}>View audit logs</Link>
      </div>
      {demo && <p className="text-xs text-slate-600">Sample audit entries</p>}
      {loading ? <p role="status" aria-busy="true" className="text-sm text-slate-700">Loading classroom audit entries…</p>
        : onRetry ? <p role="alert" className="rounded bg-rose-50 p-3 text-sm text-rose-800">
          Could not load the classroom audit trail. <button className="font-semibold underline" type="button" onClick={onRetry}>Retry</button>
        </p>
          : entries.length ? <ol className="divide-y divide-slate-200">
            {entries.map(entry => <li key={entry.id} className="flex flex-wrap items-start justify-between gap-2 py-2 text-sm">
              <div className="min-w-0">
                <strong className="break-words">{entry.action.replace(/_/g, ' ')}</strong>
                <p className="break-words text-slate-700">{entry.actor} · {entry.reason || entry.target}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <AdminStatusPill tone={entry.outcome === 'SUCCESS' ? 'sage' : 'crimson'}>{entry.outcome}</AdminStatusPill>
                <time dateTime={entry.createdAt} className="text-xs tabular-nums text-slate-700">{formatUtcToVn(entry.createdAt)} (UTC+7)</time>
              </div>
            </li>)}
          </ol> : <p className="text-sm text-slate-700">No classroom audit entries yet.</p>}
    </section>
  );
}

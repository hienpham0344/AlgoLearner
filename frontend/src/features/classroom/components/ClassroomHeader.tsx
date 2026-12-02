import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { adminAccountsApi, adminAccountKeys } from '@/features/admin/api/adminAccountsApi';
import { formatUtcToVn } from '@/features/admin/utils/adminFormatters';
import { AdminStatusPill } from '@/features/admin/components/AdminEditorialPrimitives';
import type { ClassroomShellModel } from '../hooks/useClassroomShellData';
import { ClassroomHeaderActions } from './ClassroomHeaderActions';

export function AdminClassroomGovernanceHeader({ model }: { model: ClassroomShellModel }) {
  const { classroom, classId, counts, isLoading } = model;
  const [copyState, setCopyState] = useState<'copied' | 'failed'>();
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
    <header className="admin-card space-y-3" role="status" aria-busy="true">
      <span className="sr-only">Loading classroom…</span>
      <div className="h-3 w-28 animate-pulse rounded bg-slate-200" />
      <div className="h-7 w-52 max-w-full animate-pulse rounded bg-slate-200" />
      <div className="h-5 w-80 max-w-full animate-pulse rounded bg-slate-200" />
    </header>
  ) : null;

  const { classCode } = classroom;
  const owner = teacherDirectory.data?.find(teacher => teacher.id === classroom.ownerId);
  const ownerName = 'ownerName' in classroom ? classroom.ownerName : owner?.fullName || owner?.username;
  const ownerEmail = 'ownerEmail' in classroom ? classroom.ownerEmail : owner?.email;
  const joinPolicy = classroom.codeLocked ? 'Code Locked'
    : !classroom.joiningOpen ? 'Joining Closed'
      : classroom.joinMode === 'REQUIRE_APPROVAL' ? 'Approval Required' : 'Open';

  async function copyCode() {
    if (!classCode) return;
    try {
      await navigator.clipboard.writeText(classCode);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  }

  return (
    <header className="admin-card space-y-3">
      <nav aria-label="Classroom governance breadcrumb" className="flex flex-wrap items-center gap-2 text-sm">
        <Link to="/admin/classrooms" className="font-semibold underline">Classrooms</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page" className="break-all font-mono">{classCode || classId}</span>
      </nav>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="min-w-0 break-words text-2xl font-bold tracking-tight">{classroom.name}</h1>
        <AdminStatusPill tone={classroom.status === 'ACTIVE' ? 'sage' : 'amber'} dot>{classroom.status}</AdminStatusPill>
      </div>
      <dl className="flex flex-wrap items-start gap-x-8 gap-y-3 text-sm">
        <div className="min-w-0">
          <dt className="text-xs text-slate-600">Owner Teacher</dt>
          <dd className="break-all">
            <strong>{ownerName || classroom.ownerId}</strong>
            {ownerEmail && <span className="ml-2 text-slate-700">{ownerEmail}</span>}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-slate-600">Class Code</dt>
          <dd className="flex flex-wrap items-center gap-2">
            <code>{classCode || '—'}</code>
            {classCode && <button type="button" className="rounded border border-slate-300 px-2 py-0.5 text-xs font-semibold" aria-label="Copy class code" onClick={copyCode}>
              {copyState === 'copied' ? 'Copied' : 'Copy'}
            </button>}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-slate-600">Active Students</dt>
          <dd className="font-semibold tabular-nums" aria-busy={counts.members.status === 'loading'}>
            {counts.members.status === 'loading' ? <span role="status">Loading…</span> : counts.members.value ?? '—'}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-slate-600">Join Policy</dt>
          <dd className="font-semibold">{joinPolicy}</dd>
        </div>
      </dl>
      <span role="status" className={copyState === 'failed' ? 'block text-sm text-rose-800' : 'sr-only'}>
        {copyState === 'copied' ? 'Class code copied.' : copyState === 'failed' ? 'Copy failed. Select the code to copy it manually.' : ''}
      </span>
      {classroom.description && <p className="break-words text-sm text-slate-700">{classroom.description}</p>}
      <div className="border-t border-slate-200 pt-3">
        <ClassroomHeaderActions key={classId} model={model} showPreviewExit={false} teacherDirectory={teacherDirectory} />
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

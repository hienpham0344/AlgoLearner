import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Globe2, Lock, Search, Users } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useClassroomSource } from '../context/ClassroomSourceContext';
import { classmatesKey, getClassmates, type ClassmateItem } from '../student/classmatesApi';
import { UserAvatar } from './UserAvatar';

const PAGE_SIZE = 12;
const joinedDate = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeZone: 'Asia/Ho_Chi_Minh',
});
const controlClass = 'rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-700 disabled:text-slate-600';

function ClassmateCard({ member, isCurrentUser }: { member: ClassmateItem; isCurrentUser: boolean }) {
  const [failedAvatar, setFailedAvatar] = useState<string | null>(null);
  const name = member.displayName || member.username;
  const date = new Date(member.joinedAt);

  return (
    <li className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        {member.avatarUrl && member.avatarUrl !== failedAvatar ? (
          <img
            src={member.avatarUrl}
            alt=""
            loading="lazy"
            onError={() => setFailedAvatar(member.avatarUrl)}
            className="size-9 shrink-0 rounded-xl object-cover"
          />
        ) : (
          <UserAvatar name={name} size="md" />
        )}
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="break-words text-sm font-semibold text-slate-900">{name}</p>
            {isCurrentUser && <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-semibold text-blue-900">You</span>}
            {member.role === 'TEACHER' && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-900">Teacher</span>}
          </div>
          <p className="break-words text-xs text-slate-700">@{member.username}</p>
          {!Number.isNaN(date.getTime()) && (
            <p className="text-xs text-slate-600">Joined <time dateTime={member.joinedAt}>{joinedDate.format(date)}</time></p>
          )}
          {member.publicProfile && member.bio && <p className="line-clamp-2 break-words pt-1 text-sm text-slate-700">{member.bio}</p>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {member.publicProfile ? (
          <>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-1 text-xs font-semibold text-emerald-900">
              <Globe2 size={12} aria-hidden="true" /> Public
            </span>
            <Link
              to={`/u/${encodeURIComponent(member.username)}`}
              className="rounded-sm text-xs font-semibold text-blue-800 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-blue-700"
            >
              View profile
            </Link>
          </>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-800">
            <Lock size={12} aria-hidden="true" /> Private profile
          </span>
        )}
      </div>
    </li>
  );
}

export function StudentClassmatesPanel({ classId }: { classId: string }) {
  return <ClassmatesDirectory key={classId} classId={classId} />;
}

function ClassmatesDirectory({ classId }: { classId: string }) {
  const source = useClassroomSource();
  const { user } = useAuth();
  const isDemo = source.classroom === 'mock';
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(0);

  useEffect(() => {
    const value = search.trim();
    if (value === debouncedSearch) return;
    const timer = window.setTimeout(() => {
      setDebouncedSearch(value);
      setPage(0);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search, debouncedSearch]);

  const directory = useQuery({
    queryKey: classmatesKey(classId, page, PAGE_SIZE, debouncedSearch),
    queryFn: ({ signal }) => getClassmates(classId, page, PAGE_SIZE, debouncedSearch, signal),
    enabled: !isDemo && Boolean(classId),
    retry: false,
  });

  const classroom = isDemo ? source.mockStore?.getClassroom(classId) : undefined;
  const persona = source.mockStore?.currentPersona;
  const canViewDemo = classroom && (
    source.isPreview && classroom.ownerId === persona?.id
    || source.authRole === 'STUDENT' && classroom.members.some(member => member.studentId === persona?.id && member.status === 'ACTIVE')
  );
  const demoSearch = debouncedSearch.replace(/^@/, '').toLocaleLowerCase();
  const demoMembers: ClassmateItem[] = canViewDemo ? classroom.members
    .filter(member => member.status === 'ACTIVE' && (
      member.fullName.toLocaleLowerCase().includes(demoSearch)
      || member.username.toLocaleLowerCase().includes(demoSearch)
    ))
    .map(member => ({
      accountId: member.studentId,
      username: member.username,
      displayName: member.fullName,
      avatarUrl: null,
      role: 'STUDENT',
      joinedAt: member.joinedAt,
      publicProfile: false,
      bio: null,
    })) : [];

  const members = isDemo
    ? demoMembers.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)
    : directory.data?.items ?? [];
  const total = isDemo ? demoMembers.length : directory.data?.pagination.totalElements;
  const totalPages = isDemo ? Math.ceil(demoMembers.length / PAGE_SIZE) : directory.data?.pagination.totalPages ?? 0;
  const currentUser = isDemo && !source.isPreview ? persona?.id ?? user?.id : user?.id;
  const pageIndex = isDemo ? page : directory.data?.pagination.page ?? page;

  return (
    <section className="classroom-glass-card space-y-4 p-5 sm:p-6" aria-labelledby="classmates-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="classmates-title" className="text-base font-bold text-slate-900">Enrolled Classmates</h2>
          <p className="text-sm text-slate-600">Peers participating in this classroom</p>
        </div>
        {total !== undefined && <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-800">{total} Active</span>}
      </div>

      <div className="relative">
        <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-3 text-slate-600" />
        <input
          type="search"
          aria-label="Search classmates"
          placeholder="Search classmates by name or @username…"
          value={search}
          onChange={event => setSearch(event.target.value)}
          className="w-full rounded-lg border border-slate-400 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-600 focus-visible:outline-2 focus-visible:outline-blue-700"
        />
      </div>

      {!isDemo && directory.isPending ? (
        <div role="status" aria-label="Loading classmates" className="space-y-2 motion-safe:animate-pulse">
          {[1, 2, 3].map(row => <div key={row} aria-hidden="true" className="h-20 rounded-xl bg-slate-100" />)}
        </div>
      ) : !isDemo && directory.isError ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
          <p>Could not load classmates.</p>
          <button type="button" aria-label="Retry" className={controlClass} onClick={() => void directory.refetch()}>Retry</button>
        </div>
      ) : members.length === 0 ? (
        <div role="status" className="flex items-center gap-3 rounded-xl border border-slate-200 p-4 text-sm text-slate-700">
          <Users size={18} aria-hidden="true" />
          {debouncedSearch ? 'No classmates match your search.' : 'No active classmates.'}
        </div>
      ) : (
        <ul className="grid gap-2">
          {members.map(member => <ClassmateCard key={member.accountId} member={member} isCurrentUser={member.accountId === currentUser} />)}
        </ul>
      )}

      {totalPages > 1 && (
        <nav aria-label="Classmates pages" className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" aria-label="Previous" className={controlClass} disabled={pageIndex <= 0} onClick={() => setPage(pageIndex - 1)}>Previous</button>
          <span className="text-sm text-slate-700" aria-live="polite">Page {pageIndex + 1} of {totalPages}</span>
          <button type="button" aria-label="Next" className={controlClass} disabled={pageIndex + 1 >= totalPages} onClick={() => setPage(pageIndex + 1)}>Next</button>
        </nav>
      )}
    </section>
  );
}

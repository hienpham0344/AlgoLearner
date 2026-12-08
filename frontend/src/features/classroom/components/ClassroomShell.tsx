import type { ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import * as ClassroomSourceContext from '../context/ClassroomSourceContext';
import { useClassroomShellData, type ClassroomShellModel } from '../hooks/useClassroomShellData';
import { resolveClassroomSection, type ClassroomSection } from '../navigation/classroomNavigation';
import type { DemoRole } from '../types';
import { ClassroomLayout } from './ClassroomLayout';
import { ClassroomSummaryCard } from './ClassroomSummaryCard';
import { StudentPreviewBanner } from './StudentPreviewBanner';
import { AdminClassroomGovernanceHeader } from './ClassroomHeader';
import { ClassroomHeaderActions } from './ClassroomHeaderActions';
import { ClassroomNavigation } from './ClassroomNavigation';
import { ClassroomBackBar } from './ClassroomBackBar';

const { ClassroomSourceProvider, useClassroomSource, useOptionalClassroomSource } = ClassroomSourceContext;

export { useClassroomPrimaryOutlet } from './ClassroomPrimaryLayout';

export interface ClassroomShellProps {
  classId: string;
  role: DemoRole;
  level: 'primary' | 'detail';
  section?: ClassroomSection;
  breadcrumbChild?: ReactNode;
  className?: string;
  isNavigationLoading?: boolean;
  hideBackBar?: boolean;
  children: ReactNode | ((model: ClassroomShellModel) => ReactNode);
}

function ClassroomShellContent({ classId, role, level, section, breadcrumbChild, className, isNavigationLoading, hideBackBar = false, children }: ClassroomShellProps) {
  const source = useClassroomSource();
  const model = useClassroomShellData({ classId, role, level });
  const location = useLocation();
  const navigate = useNavigate();
  const activeSection = section ?? resolveClassroomSection({ pathname: location.pathname, search: location.search, role });
  const exitPreview = () => {
    const params = new URLSearchParams(location.search);
    params.delete('preview');
    if (params.get('tab') === 'classmates') params.delete('tab');
    const search = params.toString();
    navigate({ pathname: location.pathname, search: search ? `?${search}` : '', hash: location.hash });
  };
  const { classroom, counts } = model;
  const summary = classroom ? {
    ...classroom, description: classroom.description ?? '',
    classCode: source.effectiveRole === 'STUDENT' ? null : classroom.classCode,
    codeLocked: source.effectiveRole === 'STUDENT' ? false : classroom.codeLocked,
    ...(classroom.ownerId === model.persona.id ? { ownerName: model.persona.fullName } : {}),
  } : undefined;
  const adminPrimary = role === 'ADMIN' && level === 'primary';
  const content = <>
    {role === 'TEACHER' && source.isPreview && <StudentPreviewBanner onExit={exitPreview} />}
    {level === 'primary' ? <>
      {adminPrimary ? <AdminClassroomGovernanceHeader key={classId} model={model} /> : <ClassroomSummaryCard classroom={summary} loading={model.isLoading} currentRole={source.effectiveRole}
        currentUserId={model.persona.id} memberCount={counts.members.status === 'ready' ? counts.members.value : null}
        memberCountLoading={counts.members.status === 'loading'}
        pendingRequestCount={counts.pendingRequests.status === 'ready' ? counts.pendingRequests.value : 0}
        actions={<ClassroomHeaderActions key={classId} model={model} showPreviewExit={false} />} />}
      <ClassroomNavigation classId={classId} role={role} effectiveRole={source.effectiveRole} section={activeSection}
        search={location.search} isPreview={source.isPreview} canManage={model.canManage} counts={counts}
        isLoading={isNavigationLoading} />
    </> : hideBackBar ? null : <ClassroomBackBar classId={classId} role={role} section={activeSection} classroomName={classroom?.name}
      breadcrumbChild={breadcrumbChild} search={location.search} isPreview={source.isPreview} />}
    {model.error ? <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{model.error} <button type="button" className="underline" onClick={model.retry}>Retry</button></p>
      : model.isLoading ? (typeof children === 'function' ? children(model) : <p role="status" className="text-sm text-slate-600">Loading classroom…</p>)
        : model.canAccess ? (typeof children === 'function' ? children(model) : children) : null}
  </>;
  return <ClassroomLayout role={role} persona={model.persona} className={className} breadcrumbChild={classroom?.name}>
    {adminPrimary ? <div className="admin-page">{content}</div> : content}
  </ClassroomLayout>;
}

export function ClassroomShell(props: ClassroomShellProps) {
  const source = useOptionalClassroomSource?.();
  if (source) return <ClassroomShellContent {...props} />;
  return <ClassroomSourceProvider role={props.role}><ClassroomShellContent {...props} /></ClassroomSourceProvider>;
}

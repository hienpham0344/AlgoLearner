import { Link } from 'react-router-dom';
import { Award, BarChart3, Bell, BookOpen, BookOpenText, ClipboardCheck, Code2, FileCode2, Users } from 'lucide-react';
import { useElasticInk } from '@/hooks/useElasticInk';
import { classroomHref, type ClassroomSearch, type ClassroomSection } from '../navigation/classroomNavigation';
import { prefetchClassroomSection } from '../navigation/classroomPrefetch';
import type { ClassroomCountKey, ClassroomCountState } from '../hooks/useClassroomShellData';
import type { DemoRole } from '../types';

export interface ClassroomNavigationProps {
  classId: string;
  role: DemoRole;
  effectiveRole?: DemoRole;
  section: ClassroomSection;
  search?: ClassroomSearch;
  isPreview?: boolean;
  canManage?: boolean;
  counts?: Partial<Record<ClassroomCountKey, ClassroomCountState>>;
  isLoading?: boolean;
  onPrefetchSection?: (role: DemoRole, section: ClassroomSection) => void;
}

/** Navigation is a presenter: permissions, source and counts come from its caller. */
export function ClassroomNavigation({
  classId,
  role,
  effectiveRole,
  section,
  search,
  isPreview,
  counts = {},
  isLoading = false,
  onPrefetchSection = prefetchClassroomSection,
}: ClassroomNavigationProps) {
  const displayRole = effectiveRole ?? (role === 'TEACHER' && isPreview ? 'STUDENT' : role);
  const student = displayRole === 'STUDENT';
  const admin = displayRole === 'ADMIN';
  const items: { section: ClassroomSection; label: string; Icon: typeof BookOpen; count?: ClassroomCountKey }[] = admin ? [
    { section: 'overview', label: 'Overview & Policy', Icon: BookOpen },
    { section: 'members', label: 'Members Audit', Icon: Users, count: 'members' },
    { section: 'inspect', label: 'Inspect & Judge Ops', Icon: FileCode2 },
    { section: 'analytics', label: 'Class Analytics', Icon: BarChart3 },
  ] : [
    { section: 'overview', label: student ? 'Overview' : 'Overview & Modules', Icon: BookOpen },
    { section: 'lessons', label: 'Class lessons', Icon: BookOpenText, count: 'lessons' },
    { section: 'assignments', label: 'Class assignments', Icon: FileCode2, count: 'assignments' },
    { section: 'quizzes', label: 'Class quizzes', Icon: ClipboardCheck, count: 'quizzes' },
    { section: 'practice', label: 'Practice', Icon: Code2 },
    { section: 'announcements', label: 'Announcements', Icon: Bell, count: 'announcements' },
    student ? { section: 'classmates', label: 'Classmates', Icon: Users, count: 'classmates' }
      : { section: 'members', label: 'Members & Access', Icon: Users, count: 'members' },
  ];

  const countSignature = items
    .map((item) => {
      const count = item.count ? counts[item.count] : undefined;
      return count?.status === 'ready' && count.value !== undefined ? `${item.section}:${count.value}` : item.section;
    })
    .join('|');

  const ink = useElasticInk<HTMLElement>({
    activeKey: section,
    layoutKey: `${classId}:${displayRole}:${countSignature}`,
    maxStretch: 95,
  });

  return (
    <div className="classroom-subnav-wrap">
      <nav
        ref={ink.containerRef}
        className="classroom-subnav"
        aria-label="Classroom sections"
        data-elastic-ink={ink.ready ? 'true' : undefined}
      >
        {items.map((item) => {
          const count = item.count ? counts[item.count] : undefined;
          const isActive = section === item.section;
          const handlePrefetch = () => onPrefetchSection(role, item.section);
          return (
            <Link
              key={item.section}
              ref={ink.registerItem(item.section)}
              to={classroomHref({ role, classId, section: item.section, search, preview: isPreview })}
              className="classroom-subnav-link"
              data-active={isActive}
              aria-current={isActive ? 'page' : undefined}
              onMouseEnter={handlePrefetch}
              onFocus={handlePrefetch}
              onPointerDown={handlePrefetch}
            >
              <item.Icon size={16} aria-hidden="true" />
              <span>{item.label}</span>
              {item.count && count && count.status !== 'unavailable' && (
                <span className="inline-flex min-w-[24px] items-center justify-center" aria-hidden="true">
                  {count.status === 'ready' && count.value !== undefined && (
                    <span className="classroom-subnav-badge min-w-[24px] text-center tabular-nums">{count.value}</span>
                  )}
                </span>
              )}
            </Link>
          );
        })}
        {!admin && !isPreview && (
          <Link
            to={`/${displayRole.toLowerCase()}/classrooms/${encodeURIComponent(classId)}/gradebook`}
            className="classroom-subnav-link"
            data-active={false}
          >
            <Award size={16} aria-hidden="true" />
            <span>{student ? 'My grades' : 'Gradebook'}</span>
          </Link>
        )}
        <span className="classroom-subnav-ink" aria-hidden="true" style={ink.style} />
      </nav>
      <div
        className="classroom-subnav-progress"
        data-loading={isLoading ? 'true' : 'false'}
        aria-hidden="true"
      >
        <div className="classroom-subnav-progress-bar" />
      </div>
    </div>
  );
}

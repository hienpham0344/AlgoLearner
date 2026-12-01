import { Link } from 'react-router-dom';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import type { DemoRole } from '../types';
import { classroomHref, type ClassroomSearch, type ClassroomSection } from '../navigation/classroomNavigation';

export interface ClassroomBackBarProps {
  classId: string;
  role: DemoRole;
  section: ClassroomSection;
  classroomName?: string;
  breadcrumbChild?: ReactNode;
  search?: ClassroomSearch;
  isPreview?: boolean;
}

export function ClassroomBackBar({ classId, role, section, classroomName, breadcrumbChild, search, isPreview }: ClassroomBackBarProps) {
  const label = section === 'overview' ? 'Classroom' : section.charAt(0).toUpperCase() + section.slice(1);
  const href = (target: ClassroomSection) => classroomHref({ role, classId, section: target, search, preview: isPreview });
  return <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
    <Link to={href(section)} className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900">
      <ArrowLeft size={14} aria-hidden="true" />Back to {label}
    </Link>
    <nav aria-label="Classroom breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
      <Link to={href('overview')} className="hover:underline">{classroomName || 'Classroom'}</Link>
      {section !== 'overview' && <><ChevronRight size={13} aria-hidden="true" /><Link to={href(section)} className="hover:underline">{label}</Link></>}
      {breadcrumbChild && <><ChevronRight size={13} aria-hidden="true" /><span aria-current="page">{breadcrumbChild}</span></>}
    </nav>
  </div>;
}

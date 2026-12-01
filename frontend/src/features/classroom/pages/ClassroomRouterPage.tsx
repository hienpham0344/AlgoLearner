import React from 'react';
import { Navigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { classroomHref, normalizeClassroomSearch, resolveClassroomSection } from '../navigation/classroomNavigation';

/**
 * Smart router for generic /classrooms, /classrooms/:id, and /classrooms/:id/announcements/:announcementId entrypoints.
 * Resolves destination role-specific workspace based on:
 * 1. Optional dev / demo query parameter (?role=admin|teacher|student)
 * 2. Authenticated user's role (user.role from AuthContext)
 * 3. Default fallback: 'teacher'
 */
export const ClassroomRouterPage: React.FC<{ section?: 'gradebook' }> = ({ section: routeSection }) => {
  const { id, announcementId } = useParams<{ id?: string; announcementId?: string }>();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();

  const queryRole = searchParams.get('role')?.toUpperCase();
  const effectiveRole =
    queryRole === 'ADMIN' || queryRole === 'STUDENT' || queryRole === 'TEACHER'
      ? queryRole
      : user?.role || 'TEACHER';

  const nextParams = new URLSearchParams(searchParams);
  nextParams.delete('role');
  if (announcementId) {
    nextParams.set('tab', 'announcements');
    nextParams.set('announcementId', announcementId);
  }
  const pathname = `/${effectiveRole.toLowerCase()}/classrooms`;
  if (id && routeSection === 'gradebook') {
    const query = nextParams.toString();
    const baseGradebook =
      effectiveRole === 'ADMIN'
        ? `${pathname}/${encodeURIComponent(id)}`
        : `${pathname}/${encodeURIComponent(id)}/gradebook`;
    return <Navigate to={`${baseGradebook}${query ? `?${query}` : ''}`} replace />;
  }

  const section = resolveClassroomSection({ pathname, search: nextParams, role: effectiveRole });
  const params = normalizeClassroomSearch({ pathname, search: nextParams, role: effectiveRole, section });
  const query = params.toString();
  const destination = id
    ? classroomHref({ role: effectiveRole, classId: id, section, search: params })
    : `${pathname}${query ? `?${query}` : ''}`;

  return <Navigate to={destination} replace />;
};

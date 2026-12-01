import React, { useState } from 'react';
import { InteractiveCourseBackground } from '@/features/dashboard/components/InteractiveCourseBackground';
import { ClassroomPendingText } from './ClassroomContentSkeletons';
import { Classroom, DemoRole } from '../types';
import { UserAvatar } from './UserAvatar';
import { Users, KeyRound, Copy, Check, Lock, Clock, UserCheck } from 'lucide-react';

export type SummaryClassroom = Pick<Classroom, 'name' | 'description' | 'status' | 'joinMode' | 'codeLocked'> & {
  classCode?: string | null;
  ownerName?: string;
  members?: Pick<Classroom['members'][number], 'studentId' | 'status'>[];
  joinRequests?: Pick<Classroom['joinRequests'][number], 'status'>[];
};

export interface ClassroomSummaryCardProps {
  classroom?: SummaryClassroom;
  loading?: boolean;
  memberCountLoading?: boolean;
  currentRole: DemoRole;
  currentUserId?: string;
  actions?: React.ReactNode;
  memberCount?: number | null;
  pendingRequestCount?: number;
}

export const ClassroomSummaryCard: React.FC<ClassroomSummaryCardProps> = ({
  classroom,
  loading = false,
  memberCountLoading = false,
  currentRole,
  currentUserId,
  actions,
  memberCount,
  pendingRequestCount,
}) => {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  const activeMembersCount = memberCount === undefined
    ? classroom?.members?.filter(m => m.status === 'ACTIVE').length
    : memberCount;
  const pendingRequestsCount = pendingRequestCount ?? classroom?.joinRequests?.filter(
    r => r.status === 'PENDING_APPROVAL',
  ).length ?? 0;

  const isEnrolledStudent =
    currentRole === 'STUDENT' &&
    classroom?.members?.some(m => m.studentId === currentUserId && m.status === 'ACTIVE');

  const handleCopyCode = (e: React.MouseEvent) => {
    e.preventDefault();
    const classCode = classroom?.classCode;
    if (!classCode) return;
    setCopyFailed(false);
    void navigator.clipboard.writeText(classCode).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch(() => { setCopied(false); setCopyFailed(true); });
  };

  return (
    <section
      className="classroom-summary-card relative overflow-hidden mb-7 p-6 sm:p-8 rounded-2xl bg-[#090909] text-white border border-white/12 shadow-[0_16px_36px_-12px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.12)] cursor-default"
      aria-labelledby="classroom-title"
      aria-busy={loading}
    >
      {loading && <span role="status" className="sr-only">Loading classroom…</span>}
      {/* 01 / Interactive Hybrid Constellation & Fluid Particle Field */}
      <InteractiveCourseBackground variant="hero" />
      <div
        className="absolute inset-0 pointer-events-none rounded-2xl"
        aria-hidden="true"
        style={{
          background:
            'radial-gradient(58% 92% at 14% 48%, rgba(9, 9, 9, 0.72) 0%, rgba(9, 9, 9, 0) 100%)',
        }}
      />

      {/* 02 / Main Content Layout */}
      <div className="relative z-10 flex flex-col lg:flex-row lg:items-start justify-between gap-5">
        {/* Left: Primary Information Hierarchy */}
        <div className="space-y-3.5 flex-1 min-w-0">
          {/* Status & Metadata Badges - Minimal Monochrome */}
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`inline-flex items-center text-[11.5px] font-semibold px-2.5 py-0.5 rounded-md border ${
                classroom?.status === 'ACTIVE'
                  ? 'bg-white/10 text-[#FFFFFF] border-white/20'
                  : 'bg-[#171717] text-[#A0A0A0] border-white/10'
              }`}
            >
              {loading ? <ClassroomPendingText className="w-14" /> : classroom?.status}
            </span>

            <span className="text-[11.5px] font-medium px-2.5 py-0.5 rounded-md bg-white/5 text-[#E5E5E5] border border-white/10">
              {loading ? <ClassroomPendingText className="w-24" /> : !classroom ? 'Enrollment unavailable' : classroom.joinMode === 'AUTO_JOIN' ? 'Auto Join' : 'Approval Required'}
            </span>

            {classroom?.codeLocked && (
              <span className="inline-flex items-center gap-1 text-[11.5px] font-medium px-2.5 py-0.5 rounded-md bg-white/5 text-[#E5E5E5] border border-white/10">
                <Lock size={11} className="shrink-0 text-[#A0A0A0]" />
                Code Locked
              </span>
            )}

            {isEnrolledStudent && (
              <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold px-2.5 py-0.5 rounded-md bg-white/10 text-[#FFFFFF] border border-white/20">
                <UserCheck size={12} className="shrink-0 text-[#E5E5E5]" />
                Enrolled
              </span>
            )}
          </div>

          {/* Primary Focus: Course Title */}
          <h1
            id="classroom-title"
            className="text-2xl sm:text-3xl font-extrabold text-[#FFFFFF] tracking-tight leading-tight"
          >
            {loading ? <><span className="sr-only">Classroom</span><ClassroomPendingText className="w-64 max-w-full" /></> : classroom?.name ?? 'Classroom unavailable'}
          </h1>

          {/* Directly Associated Instructor */}
          {(classroom?.ownerName || (loading && currentRole === 'TEACHER')) && <div className="flex items-center gap-3 pt-0.5">
            {loading ? <span className="loading-bone w-9 h-9! rounded-xl!" aria-hidden="true" /> :
            <UserAvatar
              name={classroom?.ownerName ?? ''}
              size="md"
              presence="ACTIVE"
              ringColor="ring-[#141517]"
              className="[&>div:first-child]:bg-[#1c1c1c] [&>div:first-child]:border-white/15 [&>div:first-child]:text-[#E5E5E5] [&>div:first-child]:shadow-inner"
            />}
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#A0A0A0] block leading-tight">
                Instructor
              </span>
              <span className="text-sm font-bold text-[#FFFFFF] leading-tight">
                {loading ? <ClassroomPendingText className="w-32" /> : classroom?.ownerName}
              </span>
            </div>
          </div>}

          {/* Course Syllabus / Summary */}
          {(loading || classroom?.description) && (
            <p className="text-xs sm:text-sm text-[#A0A0A0] max-w-3xl leading-relaxed pt-1">
              {loading ? <ClassroomPendingText className="w-96 max-w-full" /> : classroom?.description}
            </p>
          )}
        </div>

        {/* Right: Role-Specific Action Controls */}
        {actions && (
          <div className="classroom-header-actions flex items-center gap-2.5 shrink-0 self-start pt-1">
            {actions}
          </div>
        )}
      </div>

      {/* 03 / Summary Statistics & Metadata Row */}
      <div className="relative z-10 mt-6 pt-4 border-t border-white/10 flex flex-wrap items-center gap-4 sm:gap-6 text-xs text-[#A0A0A0]">
        {(activeMembersCount != null || ((loading || memberCountLoading) && currentRole !== 'STUDENT')) && <div className="inline-flex items-center gap-1.5" aria-busy={memberCountLoading || undefined}>
          <Users size={14} className="text-[#A0A0A0] shrink-0" />
          <span>
            <strong className="font-semibold text-[#FFFFFF]">{loading || memberCountLoading ? <ClassroomPendingText className="w-6" /> : activeMembersCount}</strong>{' '}
            {activeMembersCount === 1 ? 'student enrolled' : 'students enrolled'}
          </span>
        </div>}

        {classroom?.classCode && <div className="inline-flex items-center gap-1.5 font-mono">
          <KeyRound size={14} className="text-[#A0A0A0] shrink-0" />
          <span className="text-[#A0A0A0]">Code:</span>
          <button
            type="button"
            onClick={handleCopyCode}
            className="classroom-code-copy-btn inline-flex items-center gap-1.5 font-bold text-[#FFFFFF] hover:text-[#E5E5E5] bg-white/10 hover:bg-white/15 border border-white/15 px-2.5 py-0.5 rounded transition-colors"
            title="Copy class code"
            aria-label={`Copy class code ${classroom?.classCode}`}
          >
            <span>{classroom?.classCode}</span>
            {copied ? (
              <Check size={12} className="text-[#FFFFFF]" />
            ) : (
              <Copy size={11} className="text-[#A0A0A0]" />
            )}
          </button>
          {copyFailed && <span role="status" className="text-xs text-white">Could not copy. Select the code to copy it manually.</span>}
        </div>}

        {/* Pending Requests Indicator */}
        {(currentRole === 'TEACHER' || currentRole === 'ADMIN') && pendingRequestsCount > 0 && (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 text-[#E5E5E5] border border-white/15 font-semibold text-[11.5px]">
            <Clock size={12} className="shrink-0 text-[#A0A0A0]" />
            <span>
              {pendingRequestsCount} pending join request{pendingRequestsCount > 1 ? 's' : ''}
            </span>
          </div>
        )}
      </div>
    </section>
  );
};

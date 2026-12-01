import { useEffect, useState } from 'react';
import type { PaginatedData } from '@/types/api';
import type { DemoRole } from '../types';
import type { ClassroomMemberRecord, JoinRequestRecord, InvitationRecord } from '../api/classroomApi';
import { ClassroomMembersList } from './ClassroomMembersList';
import { ClassroomJoinRequestsPanel } from './ClassroomJoinRequestsPanel';
import { ClassroomInvitationsPanel } from './ClassroomInvitationsPanel';
import { DirectAddStudentModal } from './DirectAddStudentModal';
import { InviteStudentModal } from './InviteStudentModal';
import { ConfirmationModal } from './ConfirmationModal';
import { ClassroomPeopleTabs, type PeopleSection } from './ClassroomPeopleTabs';

interface BackendClassroomPeoplePanelProps {
  role: DemoRole;
  isArchived: boolean;
  pending: boolean;
  error?: string;
  members?: PaginatedData<ClassroomMemberRecord>;
  membersLoading: boolean;
  membersError?: string;
  memberPage: number;
  onMemberPage: (page: number) => void;
  requests?: PaginatedData<JoinRequestRecord>;
  requestsLoading: boolean;
  requestsError?: string;
  requestPage: number;
  onRequestPage: (page: number) => void;
  invitations?: PaginatedData<InvitationRecord>;
  invitationsLoading: boolean;
  invitationsError?: string;
  invitationPage: number;
  onInvitationPage: (page: number) => void;
  onRemove: (id: string) => Promise<boolean>;
  onDirectAdd: (identifier: string) => Promise<boolean>;
  onApprove: (id: string) => Promise<boolean>;
  onReject: (id: string) => Promise<boolean>;
  onInvite: (email: string, expiresAt: string) => Promise<boolean>;
  onRevoke: (id: string) => Promise<boolean>;
  initialAction?: 'add' | 'invite' | null;
  onActionHandled?: () => void;
}

function PeoplePages({ page, data, onPage }: {
  page: number;
  data?: PaginatedData<unknown>;
  onPage: (page: number) => void;
}) {
  const totalPages = data?.pagination.totalPages ?? 0;
  if (totalPages <= 1) return null;
  return <nav aria-label="Membership pagination" className="mt-4 flex items-center justify-between gap-3 border-t border-[#e7e7e5] pt-4 text-xs text-slate-600">
    <span>Page {page + 1} of {totalPages} · {data?.pagination.totalElements} records</span>
    <div className="flex gap-2">
      <button type="button" className="rounded border border-slate-200 px-3 py-2 disabled:opacity-50" disabled={page <= 0} onClick={() => onPage(page - 1)}>Previous</button>
      <button type="button" className="rounded border border-slate-200 px-3 py-2 disabled:opacity-50" disabled={page + 1 >= totalPages} onClick={() => onPage(page + 1)}>Next</button>
    </div>
  </nav>;
}

/** Backend records feed the same roster, request and invitation presenters as the demo. */
export function BackendClassroomPeoplePanel(props: BackendClassroomPeoplePanelProps) {
  const [section, setSection] = useState<PeopleSection>('ROSTER');
  const [dialog, setDialog] = useState<'add' | 'invite' | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<InvitationRecord | null>(null);
  const canManage = props.role === 'TEACHER' && !props.isArchived;

  useEffect(() => {
    if (canManage && props.initialAction) {
      setSection(props.initialAction === 'invite' ? 'INVITATIONS' : 'ROSTER');
      setDialog(props.initialAction);
      props.onActionHandled?.();
    }
  }, [canManage, props.initialAction, props.onActionHandled]);

  if (props.role === 'STUDENT') return null;

  return <div className="space-y-5">
    <ClassroomPeopleTabs active={section} onChange={setSection}
      rosterCount={props.members?.pagination.totalElements}
      requestCount={props.requests?.pagination.totalElements}
      invitationCount={props.invitations?.pagination.totalElements}
      allowRequests={props.role === 'TEACHER'}
    />

    {section === 'ROSTER' && <section role="tabpanel" aria-label="Roster">
      {props.membersError && <p role="alert">{props.membersError}</p>}
      {(props.members || props.membersLoading) && <>
        <ClassroomMembersList
          members={(props.members?.items ?? []).map(member => ({ ...member, fullName: member.username }))}
          loading={props.membersLoading && !props.members}
          isOwnerOrAdmin={canManage}
          isArchived={props.isArchived}
          pending={props.pending}
          errorMessage={props.error}
          pageScoped={(props.members?.pagination.totalPages ?? 0) > 1}
          showStatusFilter={false}
          onRemoveMember={props.onRemove}
          onOpenDirectAddModal={() => setDialog('add')}
        />
        <PeoplePages page={props.memberPage} data={props.members} onPage={props.onMemberPage} />
      </>}
    </section>}

    {section === 'REQUESTS' && props.role === 'TEACHER' && <section role="tabpanel" aria-label="Join Requests">
      {props.requestsError && <p role="alert">{props.requestsError}</p>}
      {(props.requests || props.requestsLoading) && <>
        <ClassroomJoinRequestsPanel
          requests={(props.requests?.items ?? []).map(request => ({ ...request, fullName: request.username, email: '', status: 'PENDING_APPROVAL' }))}
          loading={props.requestsLoading && !props.requests}
          isOwnerOrAdmin={canManage}
          isArchived={props.isArchived}
          pending={props.pending}
          onApprove={id => { void props.onApprove(id); }}
          onReject={id => { void props.onReject(id); }}
        />
        <PeoplePages page={props.requestPage} data={props.requests} onPage={props.onRequestPage} />
      </>}
    </section>}

    {section === 'INVITATIONS' && props.role === 'TEACHER' && <section role="tabpanel" aria-label="Invitations">
      {props.invitationsError && <p role="alert">{props.invitationsError}</p>}
      {(props.invitations || props.invitationsLoading) && <>
        <ClassroomInvitationsPanel
          invitations={props.invitations?.items ?? []}
          loading={props.invitationsLoading && !props.invitations}
          isOwnerOrAdmin={canManage}
          isArchived={props.isArchived}
          pending={props.pending}
          onRevokeInvitation={id => setRevokeTarget(props.invitations?.items.find(invitation => invitation.id === id) ?? null)}
          onOpenInviteModal={() => setDialog('invite')}
        />
        <PeoplePages page={props.invitationPage} data={props.invitations} onPage={props.onInvitationPage} />
      </>}
    </section>}

    {dialog === 'add' && canManage && <DirectAddStudentModal
      isOpen students={[]} pending={props.pending} errorMessage={props.error}
      onClose={() => setDialog(null)} onDirectAdd={props.onDirectAdd}
    />}
    {dialog === 'invite' && canManage && <InviteStudentModal
      isOpen students={[]} pending={props.pending} errorMessage={props.error}
      onClose={() => setDialog(null)} onInvite={props.onInvite}
    />}
    {revokeTarget && canManage && <ConfirmationModal
      isOpen title="Revoke invitation?"
      description={`Cancel the pending invitation for ${revokeTarget.studentEmail}?`}
      confirmLabel="Revoke invitation" variant="warning" isConfirming={props.pending} errorMessage={props.error}
      onCancel={() => setRevokeTarget(null)}
      onConfirm={async () => { if (await props.onRevoke(revokeTarget.id)) setRevokeTarget(null); }}
    />}
  </div>;
}

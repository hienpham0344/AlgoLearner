import type { DemoRole, JoinMode } from '../types';
import { CreateClassroomModal } from './CreateClassroomModal';

export interface BackendCreateClassroomInput {
  name: string;
  description: string;
  joinMode: JoinMode;
  codeExpiresAt: string | null;
  ownerId?: string;
}

interface BackendCreateClassroomModalProps {
  isOpen: boolean;
  role: DemoRole;
  pending: boolean;
  error?: string;
  onClose: () => void;
  onSubmit: (input: BackendCreateClassroomInput) => void;
}

/** The canonical demo form feeds real account identifiers and waits for its API owner to close it. */
export function BackendCreateClassroomModal({ isOpen, role, pending, error, onClose, onSubmit }: BackendCreateClassroomModalProps) {
  if (role === 'STUDENT') return null;
  return <CreateClassroomModal
    isOpen={isOpen}
    currentRole={role}
    teachers={[]}
    ownerSelection="account-id"
    closeOnSubmit={false}
    pending={pending}
    errorMessage={error}
    onClose={onClose}
    onSubmit={input => onSubmit({
      name: input.name,
      description: input.description,
      joinMode: input.joinMode,
      codeExpiresAt: input.codeExpiresAt ?? null,
      ...(role === 'ADMIN' && input.targetTeacherId ? { ownerId: input.targetTeacherId } : {}),
    })}
  />;
}

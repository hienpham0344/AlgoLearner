import React, { useEffect, useId, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, GlobeLock, History, Send } from 'lucide-react';
import { gradebookApi, gradebookError, gradebookErrorCode } from '../api/gradebookApi';
import { gradebookKeys } from '../api/gradebookKeys';
import { createIdempotencyKey, formatVietnamTime } from '../gradebookUtils';
import type { GradePublicationResponse, PublicationScope, VisibilityView } from '../types';

interface GradebookVisibilitySwitchProps {
  classId: string;
  disabled?: boolean;
  onNotice?: (message: string) => void;
  onError?: (message: string) => void;
}

export const GradebookVisibilitySwitch: React.FC<GradebookVisibilitySwitchProps> = ({
  classId,
  disabled: externalDisabled = false,
  onNotice,
  onError,
}) => {
  const queryClient = useQueryClient();

  const visibilityQuery = useQuery<VisibilityView>({
    queryKey: gradebookKeys.visibility(classId),
    queryFn: ({ signal }) => gradebookApi.getVisibility(classId, signal),
    staleTime: 10_000,
    retry: false,
  });

  const toggleMutation = useMutation({
    mutationFn: (current: VisibilityView) =>
      gradebookApi.updateVisibility(classId, {
        showOverall: !current.showOverall,
        expectedVersion: current.version,
      }),
    onSuccess: updated => {
      queryClient.setQueryData(gradebookKeys.visibility(classId), updated);
      void queryClient.invalidateQueries({ queryKey: gradebookKeys.scheme(classId) });
      void queryClient.invalidateQueries({ queryKey: gradebookKeys.me(classId) });
      void queryClient.invalidateQueries({ queryKey: gradebookKeys.history(classId, 0, 50) });
      onNotice?.(
        updated.showOverall
          ? 'Overall standing is now visible to students.'
          : 'Overall standing is now hidden from student gradebooks.',
      );
    },
    onError: error => {
      if (gradebookErrorCode(error) === 'GRADEBOOK_VERSION_CONFLICT') {
        void queryClient.invalidateQueries({ queryKey: gradebookKeys.visibility(classId) });
        void queryClient.invalidateQueries({ queryKey: gradebookKeys.scheme(classId) });
        onError?.(
          'Visibility settings changed in another session. Reloaded latest version — toggle again to confirm.',
        );
        return;
      }
      onError?.(gradebookError(error));
    },
  });

  if (visibilityQuery.isError) {
    return null;
  }

  const current = visibilityQuery.data;
  const isOn = Boolean(current?.showOverall);
  const disabled =
    externalDisabled || visibilityQuery.isLoading || !current || toggleMutation.isPending;

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isOn}
      aria-label="Show overall grade to students"
      className="gb-visibility-toggle"
      disabled={disabled}
      onClick={() => {
        if (current) {
          toggleMutation.mutate(current);
        }
      }}
    >
      <span className="gb-switch-track" data-on={isOn} aria-hidden="true">
        <span className="gb-switch-thumb" />
      </span>
      <span>
        {visibilityQuery.isLoading
          ? 'Loading visibility...'
          : isOn
            ? 'Student overall: Visible'
            : 'Student overall: Hidden'}
      </span>
      {current && (
        <span
          className="gb-tabular"
          style={{
            color: '#63666b',
            font: "600 10.5px / 1 'JetBrains Mono', monospace",
          }}
        >
          v{current.version}
        </span>
      )}
    </button>
  );
};

export interface PublishStudentOption {
  studentId: string;
  studentName: string;
}

interface GradebookPublishPopoverProps {
  classId: string;
  schemeVersion: number;
  studentOptions?: PublishStudentOption[];
  disabled?: boolean;
  onPublished?: (response: GradePublicationResponse, message: string) => void;
  onError?: (message: string) => void;
}

export const GradebookPublishPopover: React.FC<GradebookPublishPopoverProps> = ({
  classId,
  schemeVersion,
  studentOptions = [],
  disabled = false,
  onPublished,
  onError,
}) => {
  const queryClient = useQueryClient();
  const titleId = useId();
  const studentSelectId = useId();
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<PublicationScope>('CLASS');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<GradePublicationResponse | null>(null);

  // Preserve the exact same Idempotency-Key when retrying an unchanged payload.
  const idempotencyKeyRef = useRef<{ signature: string; key: string } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!selectedStudentId && studentOptions.length > 0) {
      setSelectedStudentId(studentOptions[0].studentId);
    }
  }, [selectedStudentId, studentOptions]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const getStableKey = (targetScope: PublicationScope, studentId: string | null) => {
    const signature = `${classId}:${schemeVersion}:${targetScope}:${studentId ?? ''}`;
    if (idempotencyKeyRef.current?.signature !== signature) {
      idempotencyKeyRef.current = { signature, key: createIdempotencyKey() };
    }
    return idempotencyKeyRef.current.key;
  };

  const publishMutation = useMutation({
    mutationFn: () => {
      const resolvedStudentId = scope === 'STUDENT' ? selectedStudentId || null : null;
      const key = getStableKey(scope, resolvedStudentId);
      return gradebookApi.publish(classId, key, {
        scope,
        ...(scope === 'STUDENT' && resolvedStudentId ? { studentId: resolvedStudentId } : {}),
        expectedVersion: schemeVersion,
      });
    },
    onSuccess: response => {
      idempotencyKeyRef.current = null;
      setLocalError(null);
      setLastResult(response);
      void queryClient.invalidateQueries({ queryKey: gradebookKeys.classroom(classId) });
      const msg = `Published ${response.publishedCount} grade${response.publishedCount === 1 ? '' : 's'} at ${formatVietnamTime(response.publishedAt)} (${response.ineligibleCount} skipped).`;
      onPublished?.(response, msg);
    },
    onError: error => {
      const code = gradebookErrorCode(error);
      if (code === 'GRADEBOOK_IDEMPOTENCY_CONFLICT') {
        idempotencyKeyRef.current = null;
      }
      if (code === 'GRADEBOOK_VERSION_CONFLICT') {
        void queryClient.invalidateQueries({ queryKey: gradebookKeys.scheme(classId) });
        void queryClient.invalidateQueries({ queryKey: gradebookKeys.visibility(classId) });
        void queryClient.invalidateQueries({ queryKey: gradebookKeys.roster(classId, 0, '') });
      }
      const msg = gradebookError(error);
      setLocalError(msg);
      onError?.(msg);
    },
  });

  const canPublish =
    !disabled &&
    !publishMutation.isPending &&
    (scope === 'CLASS' || Boolean(selectedStudentId));

  return (
    <div ref={containerRef} className="gb-popover-card">
      <button
        type="button"
        className="gb-action-primary"
        aria-expanded={open}
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={() => {
          setLocalError(null);
          setOpen(prev => !prev);
        }}
      >
        <Send size={14} aria-hidden="true" />
        <span>Publish final grades</span>
      </button>

      {open && (
        <div
          className="gb-publish-popover"
          role="dialog"
          aria-labelledby={titleId}
        >
          <h3 id={titleId}>Confirm grade publication</h3>
          <p>
            Freezes an immutable final snapshot from scheme v{schemeVersion}. Does not bypass overall visibility settings.
          </p>

          {studentOptions.length > 0 && (
            <div style={{ marginBottom: 12 }}>
              <div
                className="gb-scope-filter"
                role="group"
                aria-label="Publication scope"
              >
                <button
                  type="button"
                  aria-pressed={scope === 'CLASS'}
                  style={{ flex: 1 }}
                  onClick={() => {
                    setScope('CLASS');
                    setLocalError(null);
                  }}
                >
                  Entire class
                </button>
                <button
                  type="button"
                  aria-pressed={scope === 'STUDENT'}
                  style={{ flex: 1 }}
                  onClick={() => {
                    setScope('STUDENT');
                    setLocalError(null);
                  }}
                >
                  Single student
                </button>
              </div>

              {scope === 'STUDENT' && (
                <div>
                  <label className="gb-field-label" htmlFor={studentSelectId}>
                    <span>Student</span>
                  </label>
                  <select
                    id={studentSelectId}
                    className="gb-select-field"
                    value={selectedStudentId}
                    onChange={event => {
                      setSelectedStudentId(event.target.value);
                      setLocalError(null);
                    }}
                  >
                    {studentOptions.map(option => (
                      <option key={option.studentId} value={option.studentId}>
                        {option.studentName}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {localError && (
            <div className="gb-error" role="alert" style={{ marginTop: 0, marginBottom: 12 }}>
              {localError}
            </div>
          )}

          {lastResult && !localError && (
            <div className="gb-status-toast" role="status" style={{ marginBottom: 12 }}>
              <CheckCircle2 size={16} aria-hidden="true" />
              <div className="gb-tabular">
                <strong>{lastResult.publishedCount} published</strong> · {lastResult.ineligibleCount} skipped
              </div>
            </div>
          )}

          <div className="gb-publish-actions">
            <button
              type="button"
              className="gb-action-secondary"
              onClick={() => setOpen(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="gb-action-primary"
              disabled={!canPublish}
              onClick={() => publishMutation.mutate()}
            >
              {publishMutation.isPending ? 'Publishing...' : 'Confirm publish'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

interface GradebookGovernanceControlsProps {
  classId: string;
  schemeVersion: number;
  studentOptions?: PublishStudentOption[];
  disabled?: boolean;
  onOpenHistory: () => void;
  onNotice?: (message: string) => void;
  onError?: (message: string) => void;
}

export const GradebookGovernanceControls: React.FC<GradebookGovernanceControlsProps> = ({
  classId,
  schemeVersion,
  studentOptions,
  disabled = false,
  onOpenHistory,
  onNotice,
  onError,
}) => {
  return (
    <div className="gb-gov-bar" aria-label="Gradebook governance controls">
      <GradebookVisibilitySwitch
        classId={classId}
        disabled={disabled}
        onNotice={onNotice}
        onError={onError}
      />

      <button
        type="button"
        className="gb-action-secondary"
        onClick={onOpenHistory}
      >
        <History size={14} aria-hidden="true" />
        <span>Audit history</span>
      </button>

      <GradebookPublishPopover
        classId={classId}
        schemeVersion={schemeVersion}
        studentOptions={studentOptions}
        disabled={disabled}
        onPublished={(_res, msg) => onNotice?.(msg)}
        onError={onError}
      />

      <span className="sr-only">
        <GlobeLock size={12} aria-hidden="true" />
      </span>
    </div>
  );
};


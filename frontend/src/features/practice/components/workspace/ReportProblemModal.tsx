import React, { useEffect, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { AlertCircle, CheckCircle2, Flag, ImagePlus, Trash2, X } from 'lucide-react';
import { Select } from '@/components/ui/Select';
import type { ApiErrorResponse } from '@/types/api';
import { classifyPracticeError, publicPracticeApi } from '../../api/practiceApi';
import type { ProblemReportReason } from '../../types';

const MAX_DESCRIPTION_LENGTH = 5000;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/png', 'image/jpeg']);

const REPORT_REASON_OPTIONS: ReadonlyArray<{
  value: ProblemReportReason;
  label: string;
}> = [
  { value: 'WRONG_TEST_CASE', label: 'Wrong test case' },
  { value: 'INCORRECT_DESCRIPTION', label: 'Incorrect description' },
  { value: 'INCORRECT_EDITORIAL', label: 'Incorrect editorial' },
  { value: 'INAPPROPRIATE_CONTENT', label: 'Inappropriate content' },
  { value: 'OTHER', label: 'Other issue' },
];

export interface ReportProblemModalProps {
  open: boolean;
  problemId: string;
  problemTitle: string;
  onClose: () => void;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function resolveReportErrorMessage(error: unknown): string {
  if (isAxiosError<ApiErrorResponse>(error)) {
    const status = error.response?.status;
    const errorCode = error.response?.data?.errorCode;

    if (errorCode === 'REPORT_ALREADY_OPEN' || status === 409) {
      return 'You already have an open report for this problem. Please wait for moderation review before submitting another report.';
    }
    if (errorCode === 'REPORT_RATE_LIMIT' || status === 429) {
      return 'Report rate limit reached. You can submit up to 5 reports per minute and keep at most 10 open reports at once. Please try again later.';
    }
    if (errorCode === 'REPORT_IMAGE_TOO_LARGE' || status === 413) {
      return 'The attached screenshot exceeds the 5 MB upload limit.';
    }
    if (errorCode === 'IMAGE_REQUIRED' || errorCode === 'IMAGE_NOT_ALLOWED') {
      return 'Please attach a valid PNG or JPEG screenshot (maximum 5 MB).';
    }
  }
  return classifyPracticeError(error).message;
}

export const ReportProblemModal: React.FC<ReportProblemModalProps> = ({
  open,
  problemId,
  problemTitle,
  onClose,
}) => {
  const [reason, setReason] = useState<ProblemReportReason>('WRONG_TEST_CASE');
  const [description, setDescription] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedReportId, setSubmittedReportId] = useState<string | null>(null);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const reasonSelectRef = useRef<HTMLButtonElement | null>(null);
  const descriptionRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const reportMutation = useMutation({
    mutationFn: async (input: {
      reason: ProblemReportReason;
      description: string;
      image: File | null;
    }) => publicPracticeApi.report(problemId, { reason: input.reason, description: input.description }, input.image),
    onSuccess: reportId => {
      setSubmitError(null);
      setValidationError(null);
      setSubmittedReportId(reportId || 'submitted');
    },
    onError: error => {
      setSubmitError(resolveReportErrorMessage(error));
    },
  });

  useEffect(() => {
    if (!open) return;

    setReason('WRONG_TEST_CASE');
    setDescription('');
    setImageFile(null);
    setValidationError(null);
    setSubmitError(null);
    setSubmittedReportId(null);
    reportMutation.reset();

    const previousOverflow = document.body.style.overflow;
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.requestAnimationFrame(() => {
      reasonSelectRef.current?.focus() ?? dialogRef.current?.focus();
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not(:disabled), select:not(:disabled), textarea:not(:disabled), input:not(:disabled):not([type="hidden"]), a[href], [tabindex]:not([tabindex="-1"])',
        ),
      ).filter(el => el.offsetParent !== null);

      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(focusTimer);
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
      previousFocus?.focus();
    };
  }, [open, problemId]);

  if (!open) return null;

  const handleImageChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    setSubmitError(null);

    if (!file) {
      setImageFile(null);
      setValidationError(null);
      return;
    }

    if (!ALLOWED_IMAGE_MIME_TYPES.has(file.type)) {
      setImageFile(null);
      setValidationError('Unsupported image format. Please upload a PNG or JPEG image.');
      event.target.value = '';
      return;
    }

    if (file.size === 0) {
      setImageFile(null);
      setValidationError('The selected image file is empty. Please choose another screenshot.');
      event.target.value = '';
      return;
    }

    if (file.size > MAX_IMAGE_BYTES) {
      setImageFile(null);
      setValidationError('Screenshot exceeds the 5 MB maximum size. Please upload a smaller image.');
      event.target.value = '';
      return;
    }

    setValidationError(null);
    setImageFile(file);
  };

  const handleRemoveImage = () => {
    setImageFile(null);
    setValidationError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);

    const trimmed = description.trim();
    if (!trimmed) {
      setValidationError('Please describe the issue before submitting your report.');
      descriptionRef.current?.focus();
      return;
    }

    if (trimmed.length > MAX_DESCRIPTION_LENGTH) {
      setValidationError(`Description must be at most ${MAX_DESCRIPTION_LENGTH} characters.`);
      descriptionRef.current?.focus();
      return;
    }

    setValidationError(null);
    reportMutation.mutate({
      reason,
      description: trimmed,
      image: imageFile,
    });
  };

  return (
    <div
      className="practice-modal-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget && !reportMutation.isPending) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        className="practice-report-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-problem-modal-title"
        aria-describedby="report-problem-modal-subtitle"
        tabIndex={-1}
      >
        <header className="practice-report-modal-head">
          <div className="min-w-0">
            <span className="practice-kicker" style={{ marginBottom: 4 }}>
              PUBLIC PROBLEM MODERATION
            </span>
            <h2 id="report-problem-modal-title" className="practice-report-modal-title">
              Report problem
            </h2>
            <p id="report-problem-modal-subtitle" className="practice-report-modal-subtitle">
              Flag an issue with <strong>{problemTitle}</strong> for moderator review.
            </p>
          </div>
          <button
            type="button"
            className="practice-report-modal-close"
            aria-label="Close report problem dialog"
            onClick={onClose}
            disabled={reportMutation.isPending}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        {submittedReportId ? (
          <div className="practice-report-modal-body">
            <div role="status" className="practice-report-success">
              <CheckCircle2 size={22} className="text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900 m-0">Report submitted</h3>
                <p className="text-xs text-slate-700 leading-relaxed m-0">
                  Thank you for helping improve the public problem catalog. Our moderation team has
                  logged your report and will review it shortly.
                </p>
              </div>
            </div>
            <div className="practice-report-modal-footer">
              <button type="button" className="practice-btn-primary" onClick={onClose}>
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="practice-report-modal-body" noValidate>
            <div className="practice-report-field">
              <label htmlFor="report-problem-reason">Reason</label>
              <Select
                triggerRef={reasonSelectRef}
                id="report-problem-reason"
                size="sm"
                aria-label="Report reason"
                value={reason}
                onValueChange={value => {
                  setReason(value as ProblemReportReason);
                  setSubmitError(null);
                }}
                disabled={reportMutation.isPending}
              >
                {REPORT_REASON_OPTIONS.map(option => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </div>

            <div className="practice-report-field">
              <div className="practice-report-field-head">
                <label htmlFor="report-problem-description">Description</label>
                <span className="practice-mono text-[11px] text-slate-500">
                  {description.length} / {MAX_DESCRIPTION_LENGTH}
                </span>
              </div>
              <textarea
                ref={descriptionRef}
                id="report-problem-description"
                aria-label="Report description"
                rows={5}
                maxLength={MAX_DESCRIPTION_LENGTH}
                required
                placeholder="Explain what is incorrect (for example, sample output mismatch, ambiguous constraint, or editorial error)…"
                value={description}
                onChange={event => {
                  setDescription(event.target.value);
                  if (validationError) setValidationError(null);
                  if (submitError) setSubmitError(null);
                }}
                disabled={reportMutation.isPending}
              />
            </div>

            <div className="practice-report-field">
              <div className="practice-report-field-head">
                <label htmlFor="report-problem-image">Screenshot (optional)</label>
                <span className="text-[11px] text-slate-500">PNG or JPEG · max 5 MB</span>
              </div>
              <div className="practice-report-upload-row">
                <input
                  ref={fileInputRef}
                  id="report-problem-image"
                  type="file"
                  accept="image/png,image/jpeg"
                  aria-label="Attach optional screenshot"
                  onChange={handleImageChange}
                  disabled={reportMutation.isPending}
                  className="practice-report-file-input"
                />
                <label htmlFor="report-problem-image" className="practice-btn-secondary cursor-pointer">
                  <ImagePlus size={14} aria-hidden="true" />
                  <span>{imageFile ? 'Change screenshot' : 'Attach screenshot'}</span>
                </label>

                {imageFile && (
                  <div className="practice-report-file-chip">
                    <span className="truncate max-w-[200px]" title={imageFile.name}>
                      {imageFile.name}
                    </span>
                    <span className="practice-mono text-[11px] text-slate-500 shrink-0">
                      {formatFileSize(imageFile.size)}
                    </span>
                    <button
                      type="button"
                      className="practice-report-file-remove"
                      aria-label="Remove attached screenshot"
                      onClick={handleRemoveImage}
                      disabled={reportMutation.isPending}
                    >
                      <Trash2 size={13} aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            {(validationError || submitError) && (
              <div role="alert" className="practice-report-error">
                <AlertCircle size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
                <span>{validationError || submitError}</span>
              </div>
            )}

            <div className="practice-report-modal-footer">
              <button
                type="button"
                className="practice-btn-secondary"
                onClick={onClose}
                disabled={reportMutation.isPending}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="practice-btn-primary"
                disabled={reportMutation.isPending}
              >
                <Flag size={13} aria-hidden="true" />
                <span>{reportMutation.isPending ? 'Submitting…' : 'Submit report'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

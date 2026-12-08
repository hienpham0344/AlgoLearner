import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { isAxiosError } from 'axios';
import { AlertCircle, Check, Copy, Eye, EyeOff, GraduationCap, Presentation } from 'lucide-react';
import type { ApiErrorResponse } from '@/types/api';
import type { CreateAdminAccountRequest } from '../api/adminAccountsApi';
import {
  validateAdminAccountCreation,
  type AdminAccountField,
  type AdminAccountFieldErrors,
} from '../store/adminMockStore';
import { AdminSlideDrawer } from './AdminEditorialPrimitives';

type CreateFailure = { field?: AdminAccountField; error: string };

interface AddAccountDrawerProps {
  onClose: () => void;
  onCreate: (input: CreateAdminAccountRequest) => void | CreateFailure | Promise<void>;
}

interface FormIssues {
  fields: AdminAccountFieldErrors;
  message?: string;
}

const fieldOrder = ['role', 'fullName', 'username', 'email', 'password'] as const;
const roles = [
  { value: 'STUDENT', label: 'Student', description: 'Joins classes & solves problems', Icon: GraduationCap },
  { value: 'TEACHER', label: 'Teacher', description: 'Creates classes & grades work', Icon: Presentation },
] as const;
const initialValues = { role: 'STUDENT', fullName: '', username: '', email: '', password: '' } satisfies CreateAdminAccountRequest;

function generatePassword(): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const bytes = new Uint8Array(12);
  let password: string;
  do {
    crypto.getRandomValues(bytes);
    password = Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('');
  } while (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password));
  return password;
}

function getCreationIssues(error: unknown): FormIssues {
  const fallback = 'Unable to create the account. Please try again.';
  if (!isAxiosError<ApiErrorResponse>(error)) return { fields: {}, message: fallback };

  const response = error.response;
  const data = response?.data;
  if (response?.status === 409 || data?.errorCode === 'ACCOUNT_ALREADY_EXISTS') {
    return { fields: {}, message: 'An account with this username or email already exists.' };
  }
  if (response?.status === 403 || data?.errorCode === 'FORBIDDEN_OPERATION') {
    return { fields: {}, message: data?.message || 'You do not have permission to create accounts.' };
  }

  const fields: AdminAccountFieldErrors = {};
  for (const detail of Array.isArray(data?.errors) ? data.errors : []) {
    const field = fieldOrder.find((key) => key === detail.field);
    if (field && !fields[field] && detail.message) fields[field] = detail.message;
  }
  if (Object.keys(fields).length > 0) return { fields };
  return { fields, message: data?.message || fallback };
}

export function AddAccountDrawer({ onClose, onCreate }: AddAccountDrawerProps) {
  const formId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<CreateAdminAccountRequest>(initialValues);
  const [issues, setIssues] = useState<FormIssues>({ fields: {} });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [copyStatus, setCopyStatus] = useState<'copied' | 'failed' | null>(null);
  const submittingRef = useRef(false);
  const focusErrorRef = useRef(false);
  const copyRequestRef = useRef(0);

  useEffect(() => {
    if (!focusErrorRef.current) return;
    focusErrorRef.current = false;
    const firstField = fieldOrder.find((field) => issues.fields[field]);
    const target = firstField ? `[name="${firstField}"]` : '[role="alert"]';
    formRef.current?.querySelector<HTMLElement>(target)?.focus();
  }, [issues]);

  useEffect(() => {
    if (copyStatus !== 'copied') return;
    const timer = window.setTimeout(() => setCopyStatus(null), 1800);
    return () => window.clearTimeout(timer);
  }, [copyStatus]);

  function updateField<Field extends AdminAccountField>(field: Field, value: CreateAdminAccountRequest[Field]) {
    setValues((current) => ({ ...current, [field]: value }));
    setIssues(({ fields }) => ({ fields: { ...fields, [field]: undefined } }));
    if (field === 'password') {
      copyRequestRef.current += 1;
      setCopyStatus(null);
    }
  }

  function handleClose() {
    if (!submittingRef.current) onClose();
  }

  function showIssues(nextIssues: FormIssues) {
    focusErrorRef.current = true;
    setIssues(nextIssues);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current) return;
    const fields = validateAdminAccountCreation(values);
    if (Object.keys(fields).length > 0) {
      showIssues({ fields });
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    setIssues({ fields: {} });
    try {
      const failure = await onCreate({
        ...values,
        fullName: values.fullName?.trim() || null,
        username: values.username.trim(),
        email: values.email.trim(),
      });
      if (!formRef.current) return;
      if (failure) {
        showIssues(failure.field ? { fields: { [failure.field]: failure.error } } : {
          fields: {}, message: failure.error,
        });
      } else {
        onClose();
      }
    } catch (error) {
      if (formRef.current) showIssues(getCreationIssues(error));
    } finally {
      submittingRef.current = false;
      if (formRef.current) setIsSubmitting(false);
    }
  }

  async function copyPassword() {
    const request = ++copyRequestRef.current;
    try {
      await window.navigator.clipboard.writeText(values.password);
      if (formRef.current && request === copyRequestRef.current) setCopyStatus('copied');
    } catch {
      if (formRef.current && request === copyRequestRef.current) {
        setShowPassword(true);
        setCopyStatus('failed');
      }
    }
  }

  function fieldProps(field: AdminAccountField, hasHint = false) {
    const error = issues.fields[field];
    const id = `${formId}-${field}`;
    const descriptions = [hasHint && `${id}-hint`, error && `${id}-error`].filter(Boolean);
    return {
      id, name: field, 'aria-invalid': Boolean(error),
      'aria-describedby': descriptions.join(' ') || undefined,
    };
  }

  function fieldError(field: AdminAccountField) {
    const error = issues.fields[field];
    return error ? <p className="admin-field-error" id={`${formId}-${field}-error`}>{error}</p> : null;
  }

  return (
    <AdminSlideDrawer
      open
      onClose={handleClose}
      width="md"
      panelClassName="admin-add-account-drawer"
      title="Add account"
      subtitle="Create a new student or teacher account with immediate active access."
      footer={
        <>
          <button type="button" className="admin-btn admin-btn-secondary" onClick={handleClose} disabled={isSubmitting}>
            Cancel
          </button>
          <button type="submit" form={formId} className="admin-btn admin-btn-primary" disabled={isSubmitting}>
            {isSubmitting ? 'Creating…' : 'Create account'}
          </button>
        </>
      }
    >
      <form ref={formRef} id={formId} className="admin-add-account-form" onSubmit={handleSubmit} noValidate aria-busy={isSubmitting}>
        {issues.message && (
          <div className="admin-add-account-alert" role="alert" tabIndex={-1}>
            <AlertCircle size={16} aria-hidden="true" />
            {issues.message}
          </div>
        )}
        <fieldset className="admin-add-account-fields" disabled={isSubmitting}>
          <fieldset className="admin-add-account-role">
            <legend className="admin-field-label">Role</legend>
            <div className="admin-role-grid">
              {roles.map(({ value, label, description, Icon }) => {
                const { id, ...props } = fieldProps('role', true);
                const descriptionId = `${id}-${value}-description`;
                return (
                  <label className="admin-role-option" key={value}>
                    <input
                      {...props}
                      type="radio"
                      value={value}
                      checked={values.role === value}
                      onChange={() => updateField('role', value)}
                      aria-label={label}
                      aria-describedby={`${descriptionId} ${props['aria-describedby']}`}
                    />
                    <span className="admin-role-option-card">
                      <span className="admin-role-option-heading">
                        <Icon size={17} aria-hidden="true" />
                        {label}
                        <Check className="admin-role-option-check" size={15} aria-hidden="true" />
                      </span>
                      <span id={descriptionId} className="admin-field-hint">{description}</span>
                    </span>
                  </label>
                );
              })}
            </div>
            <p className="admin-field-hint" id={`${formId}-role-hint`}>Admin accounts are system-provisioned only.</p>
            {fieldError('role')}
          </fieldset>

          <div className="admin-add-account-field">
            <label className="admin-field-label" htmlFor={`${formId}-fullName`}>
              Full name <span className="admin-field-hint">(optional)</span>
            </label>
            <input
              {...fieldProps('fullName')}
              className="admin-input"
              type="text"
              autoComplete="off"
              maxLength={150}
              placeholder="e.g. Linh Nguyen"
              value={values.fullName ?? ''}
              onChange={(event) => updateField('fullName', event.target.value)}
              data-admin-initial-focus
            />
            {fieldError('fullName')}
          </div>

          <div className="admin-add-account-field">
            <label className="admin-field-label" htmlFor={`${formId}-username`}>Username</label>
            <input
              {...fieldProps('username', true)}
              className="admin-input"
              type="text"
              autoComplete="off"
              required
              minLength={3}
              maxLength={50}
              placeholder="e.g. linh_nguyen"
              value={values.username}
              onChange={(event) => updateField('username', event.target.value)}
            />
            <p className="admin-field-hint" id={`${formId}-username-hint`}>3–50 characters, cannot contain @</p>
            {fieldError('username')}
          </div>

          <div className="admin-add-account-field">
            <label className="admin-field-label" htmlFor={`${formId}-email`}>Email</label>
            <input
              {...fieldProps('email')}
              className="admin-input"
              type="email"
              autoComplete="off"
              required
              maxLength={254}
              placeholder="linh.nguyen@algolearn.example"
              value={values.email}
              onChange={(event) => updateField('email', event.target.value)}
            />
            {fieldError('email')}
          </div>

          <div className="admin-add-account-field">
            <label className="admin-field-label" htmlFor={`${formId}-password`}>Temporary password</label>
            <div className="admin-password-group">
              <div className="admin-password-input">
                <input
                  {...fieldProps('password', true)}
                  className="admin-input"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  maxLength={72}
                  value={values.password}
                  onChange={(event) => updateField('password', event.target.value)}
                />
                <button
                  type="button"
                  className="admin-icon-btn"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((visible) => !visible)}
                >
                  {showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                </button>
              </div>
              <div className="admin-password-actions">
                <button
                  type="button"
                  className="admin-btn admin-btn-secondary"
                  onClick={() => {
                    updateField('password', generatePassword());
                    setShowPassword(true);
                  }}
                >
                  Generate
                </button>
                {values.password && (
                  <button type="button" className="admin-btn admin-btn-secondary" onClick={copyPassword}>
                    {copyStatus === 'copied' ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                    {copyStatus === 'copied' ? 'Copied' : 'Copy'}
                  </button>
                )}
              </div>
            </div>
            <p className="admin-field-hint" id={`${formId}-password-hint`}>8–72 characters, at least one letter and one number.</p>
            {fieldError('password')}
            <div role="status" className="admin-add-account-copy-status" data-visible={copyStatus === 'failed' || undefined}>
              {copyStatus === 'copied' && 'Password copied to clipboard.'}
              {copyStatus === 'failed' && <p className="admin-field-error">Could not copy. Select the password and copy it manually.</p>}
            </div>
          </div>
        </fieldset>
      </form>
    </AdminSlideDrawer>
  );
}

import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';
import { RotateCcw, X } from 'lucide-react';
import { resetAdminMockStore } from '../store/adminMockStore';
import '../styles/admin-editorial.css';

const openDialogs: HTMLDivElement[] = [];
let previousBodyOverflow = '';

const focusableSelector = [
  'a[href]', 'button', 'input:not([type="hidden"])', 'select', 'textarea', '[tabindex]', '[contenteditable="true"]',
].join(', ');

function useAdminDialog(open: boolean, onClose: () => void) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);

  useEffect(() => {
    if (!open || !panelRef.current) return;
    const panel = panelRef.current;

    const { body } = document;
    const previousFocus = document.activeElement;
    if (openDialogs.length === 0) {
      previousBodyOverflow = body.style.overflow;
      body.style.overflow = 'hidden';
    }
    openDialogs.push(panel);

    function focusableElements() {
      return [...panel.querySelectorAll<HTMLElement>(focusableSelector)].filter((element) =>
        !element.matches(':disabled') && !element.closest('[hidden], [inert]') && element.tabIndex >= 0 &&
        getComputedStyle(element).visibility !== 'hidden' && getComputedStyle(element).display !== 'none');
    }

    (panel.querySelector<HTMLElement>('[data-admin-initial-focus]') ?? panel).focus();

    function onKeyDown(event: KeyboardEvent) {
      if (openDialogs[openDialogs.length - 1] !== panel || event.defaultPrevented) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;

      const focusables = focusableElements();
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (!first) {
        event.preventDefault();
        panel.focus();
      } else if (!focusables.some((element) => element === active) || active === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    }

    function onFocusIn(event: FocusEvent) {
      if (openDialogs[openDialogs.length - 1] === panel && event.target instanceof Node && !panel.contains(event.target)) {
        (focusableElements()[0] ?? panel).focus();
      }
    }

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('focusin', onFocusIn);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('focusin', onFocusIn);
      const isTop = openDialogs[openDialogs.length - 1] === panel;
      openDialogs.splice(openDialogs.indexOf(panel), 1);
      const underneath = openDialogs[openDialogs.length - 1];
      if (!underneath) body.style.overflow = previousBodyOverflow;
      if (isTop) {
        if (previousFocus instanceof HTMLElement && previousFocus.isConnected && (!underneath || underneath.contains(previousFocus))) {
          previousFocus.focus();
        } else {
          underneath?.focus();
        }
      }
    };
  }, [open]);

  return panelRef;
}

type AdminPillTone = 'sage' | 'amber' | 'crimson' | 'neutral' | 'ink';

export interface AdminSlideDrawerProps {
  open: boolean;
  onClose: () => void;
  eyebrow?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  headerBadge?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  width?: 'md' | 'lg' | 'xl' | 'mobile-sheet';
  closeLabel?: string;
  panelClassName?: string;
  backdropClassName?: string;
  headerContent?: ReactNode;
  navigation?: ReactNode;
  bodyRef?: RefObject<HTMLDivElement | null>;
  closeDisabled?: boolean;
}

export function AdminSlideDrawer({
  open, onClose, eyebrow, title, subtitle, headerBadge, children, footer, width = 'lg', closeLabel = 'Close details',
  panelClassName, backdropClassName, headerContent, navigation, bodyRef, closeDisabled = false,
}: AdminSlideDrawerProps) {
  const titleId = useId();
  const subtitleId = useId();
  const panelRef = useAdminDialog(open, onClose);
  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div className={`admin-drawer-backdrop${backdropClassName ? ` ${backdropClassName}` : ''}`} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div
        className={`admin-drawer admin-drawer--${width}${panelClassName ? ` ${panelClassName}` : ''}`}
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={subtitle ? subtitleId : undefined}
        tabIndex={-1}
      >
        <header className="admin-drawer-header">
          {headerContent ? <>
            <h2 id={titleId} className="sr-only">{title}</h2>
            {headerContent}
          </> : <div className="admin-drawer-heading">
            {(eyebrow || headerBadge) && (
              <div className="admin-drawer-kicker">
                {eyebrow && <span className="admin-eyebrow">{eyebrow}</span>}
                {headerBadge}
              </div>
            )}
            <h2 id={titleId} className="admin-drawer-title">{title}</h2>
            {subtitle && <p id={subtitleId} className="admin-drawer-subtitle">{subtitle}</p>}
          </div>}
          <button type="button" className="admin-icon-btn admin-drawer-close" onClick={onClose} aria-label={closeLabel} disabled={closeDisabled}>
            <X size={16} aria-hidden="true" />
          </button>
        </header>
        {navigation && <div className="admin-drawer-navigation">{navigation}</div>}
        <div className="admin-drawer-body" ref={bodyRef}>{children}</div>
        {footer && <footer className="admin-drawer-footer">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

export interface ReasonConfirmModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  tone?: Exclude<AdminPillTone, 'neutral'>;
  confirmLabel?: string;
  cancelLabel?: string;
  errorMessage?: string | null;
  isSubmitting?: boolean;
  confirmDisabled?: boolean;
  requireReason?: boolean;
}

function ReasonConfirmDialog({
  onClose, onConfirm, title, description, children, tone = 'ink',
  confirmLabel = 'Confirm', cancelLabel = 'Cancel', errorMessage,
  isSubmitting = false, confirmDisabled = false, requireReason = true,
}: Omit<ReasonConfirmModalProps, 'open'>) {
  const baseId = useId();
  const panelRef = useAdminDialog(true, onClose);
  const [reason, setReason] = useState('');
  const [missingReason, setMissingReason] = useState(false);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const error = missingReason ? 'Enter a reason to continue.' : errorMessage;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting || confirmDisabled) return;
    const trimmed = reason.trim();
    if (requireReason && !trimmed) {
      setMissingReason(true);
      reasonRef.current?.focus();
      return;
    }
    onConfirm(trimmed);
  }

  return (
    <div
      className="classroom-modal-backdrop admin-modal-backdrop"
      onClick={(event) => { if (!isSubmitting && event.target === event.currentTarget) onClose(); }}
    >
      <div
        className="classroom-modal-content admin-modal-content"
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${baseId}-title`}
        aria-describedby={description ? `${baseId}-description` : undefined}
        tabIndex={-1}
      >
        <header className="classroom-modal-header admin-modal-header">
          <div>
            <h2 id={`${baseId}-title`} className="classroom-modal-title admin-modal-title">{title}</h2>
            {description && <p id={`${baseId}-description`} className="admin-modal-description">{description}</p>}
          </div>
          <button type="button" className="admin-icon-btn" aria-label="Close confirmation" disabled={isSubmitting} onClick={onClose}>
            <X size={16} aria-hidden="true" />
          </button>
        </header>
        <form onSubmit={handleSubmit}>
          <div className="admin-modal-fields">
            {children}
            {requireReason && (
              <>
                <label htmlFor={`${baseId}-reason`} className="admin-field-label">Reason</label>
                <textarea
                  ref={reasonRef}
                  id={`${baseId}-reason`}
                  className="admin-input admin-reason-input"
                  rows={4}
                  aria-required="true"
                  data-admin-initial-focus
                  aria-invalid={missingReason || undefined}
                  aria-describedby={error ? `${baseId}-error` : undefined}
                  disabled={isSubmitting}
                  value={reason}
                  onChange={(event) => {
                    setReason(event.target.value);
                    if (missingReason && event.target.value.trim()) setMissingReason(false);
                  }}
                />
              </>
            )}
            {error && <p className="admin-field-error" id={`${baseId}-error`} role="alert">{error}</p>}
          </div>
          <footer className="classroom-modal-footer admin-modal-footer">
            <button type="button" className="admin-btn admin-btn-secondary" aria-label={cancelLabel} disabled={isSubmitting} onClick={onClose}>{cancelLabel}</button>
            <button
              type="submit"
              disabled={Boolean(isSubmitting || confirmDisabled)}
              aria-label={confirmLabel}
              data-admin-initial-focus={!requireReason ? true : undefined}
              className={`admin-btn admin-btn-${tone === 'crimson' ? 'danger' : tone === 'ink' ? 'primary' : tone}`}
            >
              {confirmLabel}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
}

export function ReasonConfirmModal({ open, ...props }: ReasonConfirmModalProps) {
  return open && typeof document !== 'undefined' ? createPortal(<ReasonConfirmDialog {...props} />, document.body) : null;
}

export interface AdminStatusPillProps {
  tone: AdminPillTone;
  children: ReactNode;
  dot?: boolean;
  mono?: boolean;
  className?: string;
}

export function AdminStatusPill({ tone, children, dot, mono, className }: AdminStatusPillProps) {
  const classes = ['admin-pill', `admin-pill--${tone}`, mono && 'admin-pill--mono', className].filter(Boolean).join(' ');
  return (
    <span className={classes}>
      {dot && <span className="admin-pill-dot" aria-hidden="true" />}
      {children}
    </span>
  );
}

export interface AdminPageHeaderProps {
  eyebrow?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  meta?: ReactNode;
  className?: string;
}

export function AdminPageHeader({ eyebrow, title, subtitle, actions, meta, className }: AdminPageHeaderProps) {
  return (
    <header className={['admin-page-header', className].filter(Boolean).join(' ')}>
      <div className="admin-header-heading">
        {eyebrow && <p className="admin-eyebrow">{eyebrow}</p>}
        <h1 className="admin-page-title">{title}</h1>
        {subtitle && <p className="admin-page-subtitle">{subtitle}</p>}
        {meta && <div className="admin-header-meta">{meta}</div>}
      </div>
      {actions && <div className="admin-header-actions">{actions}</div>}
    </header>
  );
}

export interface AdminKpiItem {
  id?: string;
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  delta?: ReactNode;
  icon?: ReactNode;
}

export interface AdminKpiStripProps {
  items: readonly AdminKpiItem[];
  columns?: 2 | 3 | 4;
  className?: string;
}

export function AdminKpiStrip({ items, columns = 4, className }: AdminKpiStripProps) {
  return (
    <dl className={['admin-kpi-strip', `admin-kpi-strip--${columns}`, className].filter(Boolean).join(' ')}>
      {items.map(({ id, label, value, detail, delta, icon }) => (
        <div key={id ?? label} className="admin-kpi-card">
          <dt className="admin-kpi-label">
            {label}
            {icon && <span className="admin-kpi-icon" aria-hidden="true">{icon}</span>}
          </dt>
          <dd className="admin-kpi-value">{value}</dd>
          {(detail || delta) && (
            <dd className="admin-kpi-meta">
              {detail && <span>{detail}</span>}
              {delta && <span className="admin-kpi-delta">{delta}</span>}
            </dd>
          )}
        </div>
      ))}
    </dl>
  );
}

export interface AdminPrototypeBannerProps {
  onReset?: () => void;
  dismissible?: boolean;
  label?: ReactNode;
}

export function AdminPrototypeBanner({ onReset = resetAdminMockStore, dismissible = true, label = 'Frontend Prototype Mode · Local Storage' }: AdminPrototypeBannerProps) {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;

  return (
    <aside className="admin-prototype-banner" aria-label="Frontend prototype">
      <span className="admin-prototype-label">
        <span className="admin-prototype-dot" aria-hidden="true" />
        {label}
      </span>
      <div className="admin-prototype-actions">
        <button type="button" className="admin-btn admin-btn-ghost" onClick={onReset}>
          <RotateCcw size={14} aria-hidden="true" />
          Reset Demo Data
        </button>
        {dismissible && (
          <button type="button" className="admin-icon-btn" aria-label="Dismiss prototype notice" onClick={() => setDismissed(true)}>
            <X size={15} aria-hidden="true" />
          </button>
        )}
      </div>
    </aside>
  );
}

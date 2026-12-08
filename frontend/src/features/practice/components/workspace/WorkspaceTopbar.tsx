import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, ChevronRight, LogOut, Play, Send } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import logoMark from '@/assets/logo-mark.svg';
import { NotificationDropdown } from '@/features/notification/components/NotificationDropdown';
import { useAuth } from '@/hooks/useAuth';
import type { WorkspaceMode } from '../../utils/practiceStorage';
import { WorkspaceLayoutSelector } from './WorkspaceLayoutSelector';

interface WorkspaceTopbarProps {
  backHref: string;
  backLabel: string;
  problemTitle: string | null;
  layoutMode: WorkspaceMode;
  onLayoutModeChange: (mode: WorkspaceMode) => void;
  isCompleted: boolean;
  isDraftModified: boolean;
  hasProblem: boolean;
  canRun: boolean;
  canSubmit: boolean;
  isRunning: boolean;
  isSubmitting: boolean;
  onRun: () => void;
  onSubmit: () => void;
}

export const WorkspaceTopbar: React.FC<WorkspaceTopbarProps> = ({
  backHref,
  backLabel,
  problemTitle,
  layoutMode,
  onLayoutModeChange,
  isCompleted,
  isDraftModified,
  hasProblem,
  canRun,
  canSubmit,
  isRunning,
  isSubmitting,
  onRun,
  onSubmit,
}) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const tone = layoutMode === 'focus' ? 'dark' : 'light';

  const activeRole = user?.role ?? 'STUDENT';
  const rawDisplayName = user?.fullName || user?.username || activeRole;
  const displayName = rawDisplayName.replace(/^Demo\s+/i, '') || activeRole;
  const firstName = displayName.split(' ')[0] || displayName;
  const accountName = user?.username || displayName;

  const signOut = async () => {
    setSignOutError(null);
    try {
      await logout();
      navigate('/login', { replace: true });
    } catch {
      setSignOutError('Could not sign out. Check your connection and try again.');
    }
  };

  return (
    <div className="practice-unified-header">
      {/* Layer 1: Dark Global Workspace Navigation */}
      <header className="practice-global-topbar" aria-label="Global workspace navigation">
        <div className="practice-global-left">
          <Link className="practice-global-brand" to="/dashboard" aria-label="AlgoLearn">
            <img src={logoMark} alt="" width="28" height="30" />
            <span>AlgoLearn</span>
          </Link>

          <span className="practice-global-sep" aria-hidden="true" />

          <nav className="practice-global-breadcrumb" aria-label="Workspace breadcrumb">
            <Link to="/dashboard">Workspace</Link>
            <ChevronRight size={13} aria-hidden="true" />
            <span aria-current="page">Coding practice</span>
          </nav>
        </div>

        <div className="practice-global-right">
          {activeRole !== 'ADMIN' && <NotificationDropdown unreadCount={0} />}

          <details className="dashboard-profile practice-global-profile">
            <summary>
              <span className="dashboard-avatar" aria-hidden="true">
                {firstName.slice(0, 1).toUpperCase()}
              </span>
              <span className="dashboard-profile-name">{displayName}</span>
              <span className="sr-only">Account menu</span>
            </summary>
            <div className="dashboard-profile-menu">
              {activeRole !== 'ADMIN' ? (
                <Link to="/profile" className="dashboard-profile-identity">
                  <strong>{accountName}</strong>
                </Link>
              ) : (
                <strong>{accountName}</strong>
              )}
              {user?.email && <span>{user.email}</span>}
              {activeRole !== 'ADMIN' && (
                <Link to="/profile?tab=profile" className="dashboard-profile-setting">
                  Profile settings
                </Link>
              )}
              <Link to="/profile?tab=security" className="dashboard-profile-setting">
                Account security
              </Link>
              {signOutError && (
                <span role="alert" className="text-xs text-rose-700">
                  {signOutError}
                </span>
              )}
              <button type="button" onClick={signOut}>
                <LogOut size={15} aria-hidden="true" /> Sign out
              </button>
            </div>
          </details>
        </div>
      </header>

      {/* Layer 2: Compact White Coding Workspace Toolbar */}
      <header className="practice-ws-topbar" data-tone={tone} aria-label="Coding workspace toolbar">
        <div className="practice-ws-topbar-left">
          <Link to={backHref} className="practice-ws-back" aria-label={backLabel}>
            <ArrowLeft size={14} aria-hidden="true" />
            <span className="practice-ws-back-full">{backLabel}</span>
            <span className="practice-ws-back-short" aria-hidden="true">Back</span>
          </Link>

          <span className="practice-toolbar-sep" aria-hidden="true" />

          {problemTitle && (
            <div className="practice-toolbar-title-wrap">
              <span className="practice-toolbar-title" title={problemTitle}>
                {problemTitle}
              </span>
              {isCompleted ? (
                <span className="practice-ws-status-tag" data-completed="true">
                  <CheckCircle2 size={12} aria-hidden="true" />
                  <span>Completed</span>
                </span>
              ) : isDraftModified ? (
                <span className="practice-ws-status-tag">In progress</span>
              ) : null}
            </div>
          )}
        </div>

        {hasProblem && (
          <div className="practice-ws-topbar-right">
            <div className="practice-ws-layout-control">
              <WorkspaceLayoutSelector
                value={layoutMode}
                onChange={onLayoutModeChange}
                tone="light"
              />
            </div>

            <div className="practice-ws-toolbar-actions">
              <button
                type="button"
                className="practice-ws-run-btn"
                disabled={!canRun}
                onClick={onRun}
              >
                <Play size={13} aria-hidden="true" />
                <span className="practice-ws-btn-full">{isRunning ? 'Running…' : 'Run code'}</span>
                <span className="practice-ws-btn-short">{isRunning ? '…' : 'Run'}</span>
                <kbd className="practice-ws-kbd" aria-hidden="true">Ctrl+Enter</kbd>
              </button>

              <button
                type="button"
                className="practice-ws-submit-btn"
                disabled={!canSubmit}
                onClick={onSubmit}
              >
                <Send size={13} aria-hidden="true" />
                <span className="practice-ws-btn-full">
                  {isSubmitting ? 'Submitting…' : 'Submit solution'}
                </span>
                <span className="practice-ws-btn-short">{isSubmitting ? '…' : 'Submit'}</span>
              </button>
            </div>
          </div>
        )}
      </header>
    </div>
  );
};

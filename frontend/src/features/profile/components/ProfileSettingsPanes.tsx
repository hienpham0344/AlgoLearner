import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { LoadingValue } from '@/components/ui/LoadingScreen';
import type { OwnerProfile } from '../api/profileApi';
import { ProfilePaneHeader } from './ProfileFolderFrame';
import { ChangePasswordForm } from './ChangePasswordForm';
import { DeactivateAccountForm, SessionManager } from './AccountSecurityPanels';

const joinedDateFormatter = new Intl.DateTimeFormat('en', { dateStyle: 'long', timeZone: 'Asia/Ho_Chi_Minh' });

export function ProfilePrivacyPane({ profile, pending = false, onVisibilityChange }: {
  profile?: OwnerProfile;
  pending?: boolean;
  onVisibilityChange?: (value: boolean) => void;
}) {
  return <div className="folder-single-pane">
    <ProfilePaneHeader tab="privacy" />
    <div className="folder-settings-list">
      <div className="folder-editorial-row">
        <div className="folder-row-info">
          <strong className="folder-row-title">Public profile visibility</strong>
          <p className="folder-row-desc">When enabled, other learners can view your username, avatar, bio, solved problem count, and streak at your personal public URL.</p>
        </div>
        <label className="folder-switch" aria-label="Toggle public profile visibility">
          <input type="checkbox" checked={profile?.isPublic ?? false} disabled={!profile || pending} onChange={event => onVisibilityChange?.(event.target.checked)} />
          <span className="folder-switch-slider" />
          {!profile && <span className="profile-pending-switch"><LoadingValue width="100%" /></span>}
        </label>
      </div>
      {profile?.isPublic && <div className="folder-editorial-row folder-url-row">
        <div className="folder-row-info">
          <strong className="folder-row-title">Your public URL</strong>
          <p className="folder-row-desc">Share your learning journey with peers, mentors, or collaborators.</p>
        </div>
        <Link className="folder-url-badge" to={`/u/${encodeURIComponent(profile.username)}`} target="_blank" rel="noopener noreferrer">
          <span>algo.learn/u/{profile.username}</span><ArrowUpRight size={13} aria-hidden="true" />
        </Link>
      </div>}
    </div>
  </div>;
}

export function ProfileSecurityPane({ email, pending = false }: { email?: string; pending?: boolean }) {
  return <div className="folder-single-pane">
    <ProfilePaneHeader tab="security" />
    <ChangePasswordForm disabled={!email} />
    <SessionManager pendingOnly={pending} />
    <div className="security-reset-row">
      <div className="security-reset-info">
        <strong className="security-reset-title">Forgot password?</strong>
        <span className="security-reset-meta">Send password reset code to {email ?? <LoadingValue width="24ch" />}</span>
      </div>
      <Link to="/forgot-password" className="security-btn-secondary"><span>Reset via email</span><ArrowUpRight size={13} aria-hidden="true" /></Link>
    </div>
  </div>;
}

export function ProfileAccountPane({ profile }: { profile?: OwnerProfile }) {
  const rows = [
    ['Username', profile ? `@${profile.username}` : undefined],
    ['Email address', profile?.email],
    ['Account role', profile?.role.toLowerCase()],
    ['Member since', profile ? joinedDateFormatter.format(new Date(profile.joinedAt)) : undefined],
  ];
  return <div className="folder-single-pane">
    <ProfilePaneHeader tab="account" />
    <div className="folder-settings-list">
      {rows.map(([label, value]) => <div className="folder-editorial-row" key={label}>
        <div className="folder-row-info"><span className="folder-term-label">{label}</span></div>
        <span className={label === 'Account role' ? 'folder-role-pill' : 'folder-value-text'}>{value ?? <LoadingValue width={label === 'Account role' ? '8ch' : '20ch'} />}</span>
      </div>)}
    </div>
    <p className="folder-editorial-disclaimer">Username, registered email address, and role permissions are managed at the organization level and cannot be altered directly from this folder.</p>
    <DeactivateAccountForm disabled={!profile} />
  </div>;
}

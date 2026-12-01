import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { FOLDER_TABS, type FolderTabId } from './ProfileFolderFrame';
import { ProfileSkeleton } from './ProfileSkeleton';
import '../styles/profile.css';

export function ProfilePageFrame({ children }: { children: ReactNode }) {
  return <div className="account-page">
    <div className="account-wrap">
      <header className="profile-topbar">
        <Link to="/dashboard" className="profile-back-link">
          <ArrowLeft size={15} aria-hidden="true" /><span>Workspace</span>
        </Link>
        <span className="profile-topbar-tag">ALGOLEARN / ACCOUNT</span>
      </header>
      {children}
    </div>
  </div>;
}

/** Presentation only: no account queries or cached personal data before session verification. */
export function ProfileSessionSkeleton({ tab }: { tab?: FolderTabId }) {
  const [searchParams] = useSearchParams();
  const activeTab = tab ?? FOLDER_TABS.find(item => item.id === searchParams.get('tab'))?.id;
  return <ProfilePageFrame><ProfileSkeleton tab={activeTab} /></ProfilePageFrame>;
}

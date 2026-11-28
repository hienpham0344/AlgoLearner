import type { ReactNode } from 'react';
import { FolderBackingArtwork } from './FolderBackingArtwork';

export type FolderTabId = 'profile' | 'privacy' | 'security' | 'account';

export const FOLDER_TABS: readonly { id: FolderTabId; label: string }[] = [
  { id: 'profile', label: 'Profile' },
  { id: 'privacy', label: 'Privacy' },
  { id: 'security', label: 'Security' },
  { id: 'account', label: 'Account' },
];

const paneCopy = {
  profile: ['01 / EDIT PROFILE', 'Personal information', 'Keep your name and introduction up to date.'],
  privacy: ['02 / VISIBILITY', 'Public profile', 'Control who can see your coding activity and practice accomplishments.'],
  security: ['03 / SECURITY', 'Account security', 'Manage authentication credentials and protect your learning workspace.'],
  account: ['04 / CREDENTIALS', 'Account details', 'Read-only credentials and enrollment information associated with your account.'],
} as const;

export function ProfilePaneHeader({ tab }: { tab: FolderTabId }) {
  const [eyebrow, title, subtitle] = paneCopy[tab];
  return (
    <div className="folder-pane-header">
      <span className="folder-pane-eyebrow">{eyebrow}</span>
      <h2 className="folder-pane-title">{title}</h2>
      <p className="folder-pane-subtitle">{subtitle}</p>
    </div>
  );
}

export function ProfileFolderFrame({ activeTab, tabs, children, feedback, loading = false }: {
  activeTab: FolderTabId;
  tabs: ReactNode;
  children: ReactNode;
  feedback?: ReactNode;
  loading?: boolean;
}) {
  return (
    <div className={`folder-workspace${loading ? ' profile-skeleton' : ''}`}>
      <aside className="folder-editorial-col" aria-label="Profile introduction">
        <div className="folder-editorial-hero">
          <span className="folder-editorial-eyebrow">YOUR PERSONAL SPACE</span>
          <h1 className="folder-editorial-title"><span>Make it</span><span>yours.</span></h1>
          <p className="folder-editorial-description">Shape how you appear across AlgoLearn.</p>
        </div>
      </aside>
      <main className="folder-interactive-col" aria-label="Personal learning folder" aria-busy={loading}>
        <div className="folder-container">
          <FolderBackingArtwork />
          <div className="folder-main" data-active-tab={activeTab}>
            {tabs}
            <div className="folder-sheet">{children}</div>
          </div>
        </div>
        {feedback}
      </main>
      {loading && <span className="sr-only" role="status">Loading your profile…</span>}
    </div>
  );
}

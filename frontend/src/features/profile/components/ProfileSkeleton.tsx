import { Upload } from 'lucide-react';
import { LoadingValue, Skeleton } from '@/components/ui/LoadingScreen';
import { FOLDER_TABS, ProfileFolderFrame, ProfilePaneHeader, type FolderTabId } from './ProfileFolderFrame';
import { FolderTabShape } from './FolderTabShape';
import { LiveProfilePreview } from './LiveProfilePreview';
import { ProfileAccountPane, ProfilePrivacyPane, ProfileSecurityPane } from './ProfileSettingsPanes';
import '../styles/profile.css';
import './profile-skeleton.css';

export function ProfileSkeleton({ tab = 'profile' }: { tab?: FolderTabId }) {
  return (
    <ProfileFolderFrame
      activeTab={tab}
      loading
      tabs={
        <div className="folder-tabs-track" aria-label="Profile folder sections">
          {FOLDER_TABS.map((item, index) => (
            <button className="folder-tab" data-active={tab === item.id} type="button" disabled key={item.id}>
              <FolderTabShape active={tab === item.id} isFirst={index === 0} />
              <span className="folder-tab-label">{item.label}</span>
            </button>
          ))}
        </div>
      }
    >
      <div className="folder-sheet-viewport profile-pending-viewport">
        <div className="folder-panel profile-pending-panel" data-state="active">
          {tab === 'profile' ? (
            <div className="folder-profile-grid">
              <div className="folder-editor-pane">
                <ProfilePaneHeader tab="profile" />
                <div className="folder-form-fields">
                  <div className="folder-avatar-field">
                    <div className="folder-avatar-uploader">
                      <div className="folder-avatar-circle profile-pending-avatar" aria-hidden="true">
                        <Skeleton className="profile-value-skeleton profile-value-skeleton--avatar" />
                      </div>
                      <div className="folder-avatar-actions">
                        <button type="button" className="folder-upload-btn" disabled>
                          <Upload size={16} aria-hidden="true" /><span>Upload new image</span>
                        </button>
                        <span className="folder-avatar-hint">PNG or JPEG · up to 5 MB</span>
                      </div>
                    </div>
                  </div>
                  <label className="folder-field">
                    <span className="folder-field-label-text">Display name</span>
                    <div className="profile-pending-input">
                      <input className="folder-input" value="" readOnly disabled />
                      <LoadingValue width="55%" className="profile-pending-input-value" />
                    </div>
                  </label>
                  <label className="folder-field">
                    <div className="folder-field-header"><span className="folder-field-label-text">Short bio</span></div>
                    <div className="profile-pending-input">
                      <textarea className="folder-textarea" rows={4} value="" readOnly disabled />
                      <LoadingValue width="75%" className="profile-pending-input-value profile-pending-input-value--bio" />
                    </div>
                    <span className="folder-char-count"><span className="profile-pending-count" aria-hidden="true">—</span> / 200</span>
                  </label>
                </div>
                <div className="folder-form-actions"><button type="button" className="folder-btn-save" disabled>Save changes</button></div>
              </div>
              <div className="folder-preview-pane"><LiveProfilePreview loading /></div>
            </div>
          ) : tab === 'privacy' ? <ProfilePrivacyPane /> : tab === 'security' ? <ProfileSecurityPane pending /> : <ProfileAccountPane />}
        </div>
      </div>
    </ProfileFolderFrame>
  );
}

import { clearSession } from '@/services/apiClient';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { Camera, Check, Upload } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { profileApi, type OwnerProfile } from '../api/profileApi';
import { validateAvatar } from '../validateAvatar';
import { profileKeys } from '@/features/dashboard/api/dashboardApi';
import { FOLDER_TABS, ProfileFolderFrame, ProfilePaneHeader, type FolderTabId } from '../components/ProfileFolderFrame';
import { FolderTabShape } from '../components/FolderTabShape';
import { LiveProfilePreview } from '../components/LiveProfilePreview';
import { ProfileSkeleton } from '../components/ProfileSkeleton';
import { ProfilePageFrame } from '../components/ProfilePageFrame';
import { ProfileAccountPane, ProfilePrivacyPane, ProfileSecurityPane } from '../components/ProfileSettingsPanes';
import { AccountSecurityPanels } from '../components/AccountSecurityPanels';
import '../styles/profile.css';

const resolveErrorText = (error: unknown) => {
  if (isAxiosError(error)) {
    if (error.response?.status === 413) return 'Image is larger than the 5 MB limit.';
    if (error.response?.status === 415) return 'This image could not be accepted. Choose a PNG or JPEG file.';
    if (error.response?.status === 403) return 'This account cannot change this setting.';
    if (error.response?.status === 503) return 'Image storage is unavailable. Your previous avatar is unchanged.';
    if (error.response?.status === 400) return 'Check the information and try again.';
  }
  return 'Could not save this change. Please try again.';
};

const MAX_BIO_LENGTH = 200;

function ProfileFolder({ profile }: { profile: OwnerProfile }) {
  const { token } = useAuth();
  const [searchParams] = useSearchParams();
  const initialTab = FOLDER_TABS.find(tab => tab.id === searchParams.get('tab'))?.id ?? 'profile';
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const tabRefs = useRef<Map<FolderTabId, HTMLButtonElement>>(new Map());

  const [activeTab, setActiveTab] = useState<FolderTabId>(initialTab);
  const [hasSwitchedTab, setHasSwitchedTab] = useState(false);
  const panelRefs = useRef<Map<FolderTabId, HTMLDivElement>>(new Map());

  // Form field state
  const [fullName, setFullName] = useState(profile.fullName ?? '');
  const [shortBio, setShortBio] = useState(profile.shortBio ?? '');
  const [feedback, setFeedback] = useState<{ message: string; error: boolean } | null>(null);
  const [avatarError, setAvatarError] = useState('');
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout>>(null);

  // Auto-dismiss feedback notification after 3.5 seconds
  useEffect(() => {
    if (feedback) {
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = setTimeout(() => {
        setFeedback(null);
      }, 3500);
    }
    return () => {
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    };
  }, [feedback]);

  // Selected avatar file pending upload
  const [selectedAvatarFile, setSelectedAvatarFile] = useState<File | null>(null);
  const [previewAvatarUrl, setPreviewAvatarUrl] = useState<string | null>(null);
  const [serverAvatarSrc, setServerAvatarSrc] = useState<string | null>(null);
  const [avatarVersion, setAvatarVersion] = useState(0);
  const [avatarLoadError, setAvatarLoadError] = useState(false);
  const serverBlobRef = useRef<string | null>(null);
  const previewBlobRef = useRef<string | null>(null);
  previewBlobRef.current = previewAvatarUrl;

  // Synchronize form fields with incoming profile
  useEffect(() => {
    setFullName(profile.fullName ?? '');
    setShortBio(profile.shortBio ?? '');
  }, [profile.fullName, profile.shortBio]);

  // Load authenticated server avatar with cache-busting
  useEffect(() => {
    if (!profile.avatarUrl) {
      setServerAvatarSrc(null);
      return;
    }

    // Public external URL or inline data
    if (!profile.avatarUrl.startsWith('/api/v1/')) {
      setServerAvatarSrc(profile.avatarUrl);
      return;
    }

    if (!token) {
      setServerAvatarSrc(null);
      return;
    }

    const controller = new AbortController();
    const fetchUrl = `${profile.avatarUrl}?t=${Date.now()}`;

    fetch(fetchUrl, {
      signal: controller.signal,
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    })
      .then(response => {
        if (!response.ok) throw new Error('Avatar unavailable');
        return response.blob();
      })
      .then(blob => {
        const objectUrl = URL.createObjectURL(blob);
        setServerAvatarSrc(() => {
          if (serverBlobRef.current && serverBlobRef.current !== objectUrl) {
            URL.revokeObjectURL(serverBlobRef.current);
          }
          serverBlobRef.current = objectUrl;
          return objectUrl;
        });
        setAvatarLoadError(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setServerAvatarSrc(null);
      });

    return () => {
      controller.abort();
    };
  }, [profile.avatarUrl, token, avatarVersion]);

  // Reset image error state whenever effective avatar source changes
  useEffect(() => {
    setAvatarLoadError(false);
  }, [previewAvatarUrl, serverAvatarSrc]);

  // Clean up the feedback timer and blob URLs on unmount
  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
      if (previewBlobRef.current) URL.revokeObjectURL(previewBlobRef.current);
      if (serverBlobRef.current) URL.revokeObjectURL(serverBlobRef.current);
    };
  }, []);

  useEffect(() => {
    const activePanel = panelRefs.current.get(activeTab);
    if (activePanel) activePanel.scrollTop = 0;
  }, [activeTab]);

  const updateCache = (next: OwnerProfile) => {
    queryClient.setQueryData(profileKeys.own(), next);
    queryClient.invalidateQueries({ queryKey: profileKeys.public(profile.username) });
  };

  const saveMutation = useMutation({
    mutationFn: profileApi.update,
    onSuccess: next => {
      updateCache(next);
    },
    onError: error => setFeedback({ message: resolveErrorText(error), error: true }),
  });

  const privacyMutation = useMutation({
    mutationFn: profileApi.privacy,
    onSuccess: next => {
      updateCache(next);
      setFeedback({
        message: next.isPublic ? 'Your public profile is visible.' : 'Your public profile is hidden.',
        error: false,
      });
    },
    onError: error => setFeedback({ message: resolveErrorText(error), error: true }),
  });

  const avatarMutation = useMutation({
    mutationFn: profileApi.avatar,
    onSuccess: next => {
      updateCache(next);
      setAvatarError('');
      setSelectedAvatarFile(null);
      setAvatarVersion(v => v + 1);
    },
    onError: error => setAvatarError(resolveErrorText(error)),
  });

  const hasFormChanges =
    fullName.trim() !== (profile.fullName ?? '').trim() ||
    shortBio.trim() !== (profile.shortBio ?? '').trim();
  const bioLength = [...shortBio].length;

  const hasUnsavedChanges = hasFormChanges || selectedAvatarFile !== null;

  const handleTabChange = (nextTab: FolderTabId) => {
    if (nextTab === activeTab) return;

    setHasSwitchedTab(true);
    setActiveTab(nextTab);
  };

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let targetIndex = -1;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      targetIndex = (index + 1) % FOLDER_TABS.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      targetIndex = (index - 1 + FOLDER_TABS.length) % FOLDER_TABS.length;
    } else if (event.key === 'Home') {
      targetIndex = 0;
    } else if (event.key === 'End') {
      targetIndex = FOLDER_TABS.length - 1;
    }

    if (targetIndex >= 0) {
      event.preventDefault();
      const targetTab = FOLDER_TABS[targetIndex];
      handleTabChange(targetTab.id);
      tabRefs.current.get(targetTab.id)?.focus();
    }
  };

  const handleFileSelect = (file?: File) => {
    if (!file) return;
    setAvatarError('');
    setFeedback(null);

    const validationError = validateAvatar(file);
    if (validationError) {
      setAvatarError(validationError);
      return;
    }

    if (previewAvatarUrl) {
      URL.revokeObjectURL(previewAvatarUrl);
    }

    const objectUrl = URL.createObjectURL(file);
    setSelectedAvatarFile(file);
    setPreviewAvatarUrl(objectUrl);
  };

  const handleDiscard = () => {
    setFullName(profile.fullName ?? '');
    setShortBio(profile.shortBio ?? '');
    setAvatarError('');
    setFeedback(null);
    if (previewAvatarUrl) {
      URL.revokeObjectURL(previewAvatarUrl);
      setPreviewAvatarUrl(null);
    }
    setSelectedAvatarFile(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFeedback(null);

    if (fullName.trim().length > 150 || [...shortBio.trim()].length > MAX_BIO_LENGTH) {
      setFeedback({
        message: 'Name must be at most 150 characters and bio at most 200.',
        error: true,
      });
      return;
    }

    setAvatarError('');
    try {
      if (selectedAvatarFile) {
        await avatarMutation.mutateAsync(selectedAvatarFile);
      }

      if (hasFormChanges) {
        await saveMutation.mutateAsync({
          fullName: fullName.trim(),
          shortBio: shortBio.trim(),
        });
      }
      setFeedback({
        message: hasFormChanges ? 'Profile changes saved.' : 'Avatar updated successfully.',
        error: false,
      });
    } catch {
      // Each mutation displays its error; keep unsaved fields available for retry.
    }
  };

  const effectiveAvatarSrc = previewAvatarUrl ?? serverAvatarSrc;
  const displayName = profile.fullName?.trim() || profile.username;
  const initial = profile.username.slice(0, 1).toUpperCase();
  const isPendingSave = saveMutation.isPending || avatarMutation.isPending;

  return (
    <ProfileFolderFrame
      activeTab={activeTab}
      tabs={
        <div
          className="folder-tabs-track"
          role="tablist"
          aria-label="Profile folder sections"
        >
          {FOLDER_TABS.map((tab, index) => {
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={el => {
                  if (el) tabRefs.current.set(tab.id, el);
                  else tabRefs.current.delete(tab.id);
                }}
                id={`folder-tab-${tab.id}`}
                role="tab"
                type="button"
                className="folder-tab"
                data-active={isSelected}
                aria-selected={isSelected}
                aria-controls={`folder-panel-${tab.id}`}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => handleTabChange(tab.id)}
                onKeyDown={e => handleTabKeyDown(e, index)}
              >
                <FolderTabShape active={isSelected} isFirst={index === 0} />
                <span className="folder-tab-label">{tab.label}</span>
              </button>
            );
          })}
        </div>

      }
      feedback={feedback && (
        <div
          className="folder-feedback-toast"
          role={feedback.error ? 'alert' : 'status'}
          onClick={() => setFeedback(null)}
          style={{ cursor: 'pointer' }}
          title="Click to dismiss"
        >
          {!feedback.error && <Check size={14} aria-hidden="true" />}
          <span>{feedback.message}</span>
        </div>
      )}
    >
              <div
                className="folder-sheet-viewport"
                data-motion={hasSwitchedTab ? 'switch' : 'initial'}
              >
                {/* TAB 1: PROFILE — Editor & Editorial Live Preview */}
                <div
                  ref={el => {
                    if (el) panelRefs.current.set('profile', el);
                    else panelRefs.current.delete('profile');
                  }}
                  className="folder-panel"
                  data-state={activeTab === 'profile' ? 'active' : 'hidden'}
                  role="tabpanel"
                  id="folder-panel-profile"
                  aria-labelledby="folder-tab-profile"
                  aria-hidden={activeTab !== 'profile'}
                  inert={activeTab !== 'profile'}
                >
                  <div className="folder-profile-grid">
                    {/* Left: Personal Information Editor */}
                    <form onSubmit={handleSubmit} className="folder-editor-pane">
                      <ProfilePaneHeader tab="profile" />

                      <div className="folder-form-fields">
                        {/* Avatar Upload */}
                        <div className="folder-avatar-field">
                          <div className="folder-avatar-uploader">
                            <div
                              className="folder-avatar-circle"
                              onClick={() => fileInputRef.current?.click()}
                              role="button"
                              tabIndex={0}
                              aria-label="Upload profile photo"
                              onKeyDown={e => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  fileInputRef.current?.click();
                                }
                              }}
                            >
                              {effectiveAvatarSrc && !avatarLoadError ? (
                                <img
                                  src={effectiveAvatarSrc}
                                  alt={displayName}
                                  className="folder-avatar-img"
                                  onError={() => setAvatarLoadError(true)}
                                />
                              ) : (
                                <span className="folder-avatar-fallback">{initial}</span>
                              )}
                              <div className="folder-avatar-overlay" aria-hidden="true">
                                <Camera size={14} />
                              </div>
                            </div>

                            <div className="folder-avatar-actions">
                              <button
                                type="button"
                                className="folder-upload-btn"
                                onClick={() => fileInputRef.current?.click()}
                                disabled={isPendingSave}
                              >
                                <Upload size={16} aria-hidden="true" />
                                <span>Upload new image</span>
                              </button>
                              <span className="folder-avatar-hint">
                                PNG or JPEG · up to 5 MB
                              </span>
                            </div>

                            <input
                              ref={fileInputRef}
                              type="file"
                              className="folder-hidden-file-input"
                              accept="image/png,image/jpeg"
                              disabled={isPendingSave}
                              onChange={e => {
                                handleFileSelect(e.target.files?.[0]);
                                e.target.value = '';
                              }}
                            />
                          </div>
                          <p className="folder-avatar-error" role="alert" aria-atomic="true">
                            {avatarError}
                          </p>
                        </div>

                        {/* Display Name */}
                        <label className="folder-field">
                          <span className="folder-field-label-text">Display name</span>
                          <input
                            className="folder-input"
                            value={fullName}
                            maxLength={150}
                            onChange={e => setFullName(e.target.value)}
                            autoComplete="name"
                            placeholder="Your display name"
                          />
                        </label>

                        {/* Short Bio */}
                        <label className="folder-field">
                          <div className="folder-field-header">
                            <span className="folder-field-label-text">Short bio</span>
                          </div>
                          <textarea
                            className="folder-textarea"
                            value={shortBio}
                            aria-invalid={bioLength > MAX_BIO_LENGTH}
                            onChange={e => {
                              const next = e.target.value;
                              const nextLength = [...next].length;
                              if (nextLength <= MAX_BIO_LENGTH || nextLength < bioLength) setShortBio(next);
                            }}
                            rows={4}
                            placeholder="A few words about your learning goals, favorite languages, or algorithms you're tackling..."
                          />
                          <span className="folder-char-count" data-over-limit={bioLength > MAX_BIO_LENGTH}>
                            {bioLength} / {MAX_BIO_LENGTH}
                            {bioLength > MAX_BIO_LENGTH && ' · Shorten your bio to save.'}
                          </span>
                        </label>
                      </div>

                      {/* Bottom-right aligned Save / Discard Actions */}
                      <div className="folder-form-actions">
                        {hasUnsavedChanges && (
                          <button
                            type="button"
                            className="folder-btn-discard"
                            onClick={handleDiscard}
                            disabled={isPendingSave}
                          >
                            Discard
                          </button>
                        )}
                        <button
                          type="submit"
                          className="folder-btn-save"
                          disabled={!hasUnsavedChanges || isPendingSave}
                        >
                          {isPendingSave ? 'Saving changes…' : 'Save changes'}
                        </button>
                      </div>
                    </form>

                    {/* Right: Editorial Identity Sheet Live Preview */}
                    <div className="folder-preview-pane">
                      <LiveProfilePreview
                        avatarSrc={effectiveAvatarSrc}
                        displayName={fullName}
                        username={profile.username}
                        bio={shortBio}
                        isPublic={profile.isPublic}
                        solvedCount={profile.publicPracticeStatistics.solved}
                        streakDays={profile.streak.currentStreak}
                      />
                    </div>
                  </div>
                </div>

                {/* TAB 2: PRIVACY */}
                <div
                  ref={el => {
                    if (el) panelRefs.current.set('privacy', el);
                    else panelRefs.current.delete('privacy');
                  }}
                  className="folder-panel"
                  data-state={activeTab === 'privacy' ? 'active' : 'hidden'}
                  role="tabpanel"
                  id="folder-panel-privacy"
                  aria-labelledby="folder-tab-privacy"
                  aria-hidden={activeTab !== 'privacy'}
                  inert={activeTab !== 'privacy'}
                >
                  <ProfilePrivacyPane profile={profile} pending={privacyMutation.isPending} onVisibilityChange={value => { setFeedback(null); privacyMutation.mutate(value); }} />
                </div>

                {/* TAB 3: SECURITY */}
                <div
                  ref={el => {
                    if (el) panelRefs.current.set('security', el);
                    else panelRefs.current.delete('security');
                  }}
                  className="folder-panel"
                  data-state={activeTab === 'security' ? 'active' : 'hidden'}
                  role="tabpanel"
                  id="folder-panel-security"
                  aria-labelledby="folder-tab-security"
                  aria-hidden={activeTab !== 'security'}
                  inert={activeTab !== 'security'}
                >
                  <ProfileSecurityPane email={profile.email} />
                </div>

                {/* TAB 4: ACCOUNT DETAILS */}
                <div
                  ref={el => {
                    if (el) panelRefs.current.set('account', el);
                    else panelRefs.current.delete('account');
                  }}
                  className="folder-panel"
                  data-state={activeTab === 'account' ? 'active' : 'hidden'}
                  role="tabpanel"
                  id="folder-panel-account"
                  aria-labelledby="folder-tab-account"
                  aria-hidden={activeTab !== 'account'}
                  inert={activeTab !== 'account'}
                >
                  <ProfileAccountPane profile={profile} />
                </div>

              </div>
    </ProfileFolderFrame>
  );
}

export function ProfilePage() {
  const [searchParams] = useSearchParams();
  const { user } = useAuth();

  const query = useQuery({
    queryKey: profileKeys.own(),
    queryFn: ({ signal }) => profileApi.own(signal),
    enabled: user?.role === 'STUDENT' || user?.role === 'TEACHER',
    retry: false,
  });

  useEffect(() => {
    if (isAxiosError(query.error) && query.error.response?.status === 401) {
      clearSession();
    }
  }, [query.error]);

  if (!user) return <Navigate to="/login" replace />;

  if (user.role === 'ADMIN') {
    return (
      <ProfilePageFrame>
        <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-8 text-slate-900">
          <header className="space-y-3">
            <h1 className="text-3xl font-semibold">Admin Account &amp; Security</h1>
            <div className="flex flex-wrap items-center gap-3">
              <strong>{user.fullName || user.username}</strong>
              <span className="text-slate-700">{user.email}</span>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-800">Administrator</span>
            </div>
            <Link to="/dashboard" className="security-btn-secondary">Return to dashboard</Link>
          </header>
          <AccountSecurityPanels user={user} />
        </div>
      </ProfilePageFrame>
    );
  }

  const isForbidden = isAxiosError(query.error) && query.error.response?.status === 403;

  return (
    <ProfilePageFrame>
      {query.isPending ? (
        <ProfileSkeleton tab={FOLDER_TABS.find(tab => tab.id === searchParams.get('tab'))?.id} />
      ) : query.isError ? (
        <div className="profile-state-pane" role="alert">
          <h2>Folder unavailable</h2>
          <p>
            {isForbidden
              ? 'You do not have permission to view this profile.'
              : 'We could not load your profile folder.'}
          </p>
          {!isForbidden && (
            <button type="button" className="folder-btn-save" onClick={() => query.refetch()}>
              Try again
            </button>
          )}
        </div>
      ) : (
        <ProfileFolder profile={query.data} />
      )}
    </ProfilePageFrame>
  );
}

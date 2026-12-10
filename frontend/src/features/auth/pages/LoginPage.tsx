import type { AuthResponseData, IdentityType, LoginRequest } from '../types';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { CircleCheck, LoaderCircle } from 'lucide-react';
import { Select } from '@/components/ui/Select';
import { useAuth } from '@/hooks/useAuth';
import type { ApiErrorResponse } from '@/types/api';
import { AuthField, AuthSubmit } from '../components/AuthControls';
import { AuthFeedback } from '../components/AuthFeedback';
import { LoginFeedbackBubble } from '../components/LoginFeedbackBubble';
import { adminMfaErrorMessage, authApi, getAdminMfaErrorCode, type AdminMfaChallenge, type AdminMfaEnrollment, type AdminMfaVerification } from '../api/authApi';
import { MfaRecoveryCodes, MfaSetupDetails } from '@/features/profile/components/MfaSetupDetails';

type Notice = { title: string; description: string; tone: 'error' | 'locked'; retryAt?: number };

function savedIdentity() {
  try { return sessionStorage.getItem('algolearner_login_identity') || ''; } catch { return ''; }
}

function retryTime(value: string | undefined, now: number): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  const timestamp = Number.isFinite(seconds) ? now + seconds * 1000 : Date.parse(value);
  return Number.isFinite(timestamp) && timestamp > now ? timestamp : undefined;
}

export const LoginPage = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [search] = useSearchParams();
  const { login, user, isLoading } = useAuth();
  const [usernameOrEmail, setUsernameOrEmail] = useState(savedIdentity);
  const [identityType, setIdentityType] = useState<IdentityType>('AUTO');
  const [showIdentityType, setShowIdentityType] = useState(false);
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [fieldError, setFieldError] = useState<{ identity?: string; password?: string }>({});
  const [notice, setNotice] = useState<Notice | null>(null);
  const [mascotCue, setMascotCue] = useState(0);
  const [success, setSuccess] = useState(false);
  const [now, setNow] = useState(Date.now);
  const inFlight = useRef(false);
  const [challenge, setChallenge] = useState<AdminMfaChallenge | null>(null);
  const [enrollment, setEnrollment] = useState<AdminMfaEnrollment | null>(null);
  const [pendingVerification, setPendingVerification] = useState<AdminMfaVerification | null>(null);
  const [mfaPending, setMfaPending] = useState(false);
  const [mfaError, setMfaError] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const [code, setCode] = useState('');
  const [startingMfa, setStartingMfa] = useState(false);
  const credentialBusy = isLoading || startingMfa;
  const step = success ? 'success' : pendingVerification ? 'recovery' : challenge ? 'mfa' : 'credentials';
  const previousStep = useRef(step);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const locked = notice?.tone === 'locked' && Boolean(notice.retryAt && notice.retryAt > now);

  useEffect(() => {
    if (previousStep.current === step) return;
    previousStep.current = step;
    headingRef.current?.focus();
  }, [step]);

  useEffect(() => {
    if (!success) return;
    const timer = setTimeout(() => navigate('/', { replace: true }), 1800);
    return () => clearTimeout(timer);
  }, [success, navigate]);

  useEffect(() => {
    if (!locked) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [locked]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (locked || isLoading || inFlight.current) return;
    setNotice(null);
    const nextErrors = {
      identity: usernameOrEmail.trim() ? undefined : 'Enter your username or email.',
      password: password ? undefined : 'Enter your password.',
    };
    setFieldError(nextErrors);
    if (nextErrors.identity || nextErrors.password) {
      document.getElementById(nextErrors.identity ? 'login-username' : 'login-password')?.focus();
      return;
    }
    const credentials: LoginRequest = { identityType, usernameOrEmail: usernameOrEmail.trim(), password, rememberMe };
    inFlight.current = true;
    try {
      try { sessionStorage.setItem('algolearner_login_identity', usernameOrEmail.trim()); } catch { /* Optional convenience only. */ }
      await login(credentials);
      setSuccess(true);
    } catch (failure: unknown) {
      if (getAdminMfaErrorCode(failure) === 'MFA_REQUIRED') {
        setStartingMfa(true);
        try {
          const next = await authApi.startAdminMfaChallenge(credentials);
          setPassword('');
          setChallenge(next);
          if (next.enrollmentRequired) setEnrollment(await authApi.getAdminMfaEnrollment(next.challengeToken));
        } catch (error) {
          const description = adminMfaErrorMessage(error, 'Could not start two-factor authentication. Try again.');
          setMfaError(description);
          setNotice({ title: 'Two-factor authentication', description, tone: 'error' });
        } finally {
          setStartingMfa(false);
        }
        return;
      }
      setMascotCue(current => current + 1);
      if (isAxiosError<ApiErrorResponse>(failure) && failure.response) {
        const { status, data, headers } = failure.response;
        const isLocked = status === 423 || data?.errorCode?.toUpperCase().includes('LOCK');
        const isAmbiguous = status === 409 && data?.errorCode === 'AMBIGUOUS_IDENTITY';
        if (isLocked) {
          const responseTime = Date.now();
          setNow(responseTime);
          setNotice({ title: 'Sign-in is temporarily unavailable.', description: data?.message || 'This account is temporarily locked. Please try again later.', tone: 'locked', retryAt: retryTime(headers?.['retry-after'], responseTime) });
        } else if (isAmbiguous) {
          setShowIdentityType(true);
          setNotice({ title: 'Choose how to identify your account.', description: data?.message || 'Choose email or username to identify the account.', tone: 'error' });
        } else if (status === 401) {
          setNotice({ title: "Those details don't look quite right.", description: data?.message || 'Check your details and try again.', tone: 'error' });
        } else {
          setNotice({ title: 'Unable to sign in', description: data?.message || 'Please try again in a moment.', tone: 'error' });
        }
      } else {
        setNotice({ title: 'Unable to sign in', description: 'Please check your connection and try again.', tone: 'error' });
      }
    } finally {
      inFlight.current = false;
    }
  };

  const finishMfa = (authentication: AuthResponseData) => {
    queryClient.clear();
    authApi.commitAuthenticatedSession(authentication);
    setPendingVerification(null);
    setSuccess(true);
  };

  const verifyMfa = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!challenge || inFlight.current) return;
    const cleanCode = code.trim();
    if (!(useRecovery ? /^[A-Za-z0-9_-]{43}$/ : /^\d{6}$/).test(cleanCode)) {
      setMfaError(useRecovery ? 'Enter a valid 43-character recovery code.' : 'Enter the six-digit authenticator code.');
      return;
    }
    inFlight.current = true;
    setMfaPending(true);
    setMfaError('');
    try {
      const verify = useRecovery ? authApi.verifyAdminMfaRecovery : authApi.verifyAdminMfa;
      const result = await verify(challenge.challengeToken, cleanCode);
      setCode('');
      setEnrollment(null);
      if (result.recoveryCodes.length > 0) setPendingVerification(result);
      else finishMfa(result.authentication);
    } catch (error) {
      setMfaError(adminMfaErrorMessage(error, 'Could not verify the code. Try again.'));
    } finally {
      inFlight.current = false;
      setMfaPending(false);
    }
  };

  const retryEnrollment = async () => {
    if (!challenge || inFlight.current) return;
    inFlight.current = true;
    setMfaPending(true);
    setMfaError('');
    try {
      setEnrollment(await authApi.getAdminMfaEnrollment(challenge.challengeToken));
    } catch (error) {
      setMfaError(adminMfaErrorMessage(error, 'Could not load the setup key. Try again.'));
    } finally {
      inFlight.current = false;
      setMfaPending(false);
    }
  };

  const backToSignIn = () => {
    setPassword('');
    setChallenge(null);
    setEnrollment(null);
    setCode('');
    setUseRecovery(false);
    setMfaError('');
    setNotice(null);
  };

  const resetSuccess = search.get('resetSuccess') === 'true';
  const remainingSeconds = notice?.retryAt ? Math.max(0, Math.ceil((notice.retryAt - now) / 1000)) : 0;
  const lockDescription = locked
    ? <>Too many attempts. <span className="auth-countdown" aria-hidden="true">Try again in {Math.floor(remainingSeconds / 60).toString().padStart(2, '0')}:{(remainingSeconds % 60).toString().padStart(2, '0')}.</span><span className="sr-only">Please try again when the temporary lock expires.</span></>
    : notice?.description || '';

  if (success) {
    return <div className="auth-success" role="status">
      <div className="auth-success-icon"><CircleCheck size={23} strokeWidth={1.6} aria-hidden="true" /></div>
      <h1 ref={headingRef} tabIndex={-1}>You’re all set.</h1>
      <p className="auth-description">Signed in successfully.</p>
      <div className="auth-profile">
        <span className="auth-avatar" aria-hidden="true">{(user?.fullName || user?.username || 'A').slice(0, 1).toUpperCase()}</span>
        <div><p className="auth-profile-name">{user?.fullName || user?.username}</p><p className="auth-profile-role">{user?.role?.toLowerCase()}</p></div>
      </div>
      <button type="button" className="auth-submit" aria-label="Continue to your workspace" onClick={() => navigate('/', { replace: true })}>Continue to your workspace</button>
    </div>;
  }

  if (pendingVerification) {
    return <div className="auth-form">
      <div className="auth-form-intro"><h1 ref={headingRef} tabIndex={-1}>Save your recovery codes</h1></div>
      <MfaRecoveryCodes codes={pendingVerification.recoveryCodes} />
      <button type="button" className="auth-submit" aria-label="I saved my recovery codes — Continue"
        onClick={() => finishMfa(pendingVerification.authentication)}>I saved my recovery codes — Continue</button>
    </div>;
  }

  if (challenge) {
    const showCode = !challenge.enrollmentRequired || Boolean(enrollment);
    return <div className="auth-form">
      <div className="auth-form-intro">
        <h1 ref={headingRef} tabIndex={-1}>{challenge.enrollmentRequired ? 'Set up two-factor authentication' : 'Two-factor authentication'}</h1>
        <p className="auth-description">{useRecovery ? 'Enter one of your saved recovery codes.' : 'Enter the six-digit code from your authenticator app.'}</p>
      </div>
      {!challenge.enrollmentRequired && <div role="group" aria-label="Verification method" className="flex flex-wrap gap-3">
        {[false, true].map(recovery => <button key={String(recovery)} type="button" className={`rounded-lg border px-3 py-2 text-sm font-semibold ${useRecovery === recovery ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-800'}`}
          aria-label={recovery ? 'Recovery Code' : 'Authenticator Code'} aria-pressed={useRecovery === recovery} disabled={mfaPending}
          onClick={() => { setUseRecovery(recovery); setCode(''); setMfaError(''); }}>
          {recovery ? 'Recovery Code' : 'Authenticator Code'}
        </button>)}
      </div>}
      {enrollment && <MfaSetupDetails enrollment={enrollment} />}
      {mfaError && <p id="login-mfa-error" role="alert" className="auth-field-message">{mfaError}</p>}
      {showCode ? <form className="auth-form" onSubmit={verifyMfa} aria-busy={mfaPending || startingMfa} noValidate>
          <AuthField id="login-mfa-code" label={useRecovery ? 'Recovery code' : 'Authenticator code'}
            aria-label={useRecovery ? 'Recovery code' : 'Six-digit authenticator code'}
            inputMode={useRecovery ? 'text' : 'numeric'} autoComplete={useRecovery ? 'off' : 'one-time-code'}
            autoCapitalize="none" spellCheck={false} maxLength={useRecovery ? 43 : 6}
            aria-describedby={mfaError ? 'login-mfa-error' : undefined}
            value={code} onChange={event => { setCode(event.target.value); setMfaError(''); }} disabled={mfaPending} required />
          <button type="submit" className="auth-submit" disabled={mfaPending}>
            {mfaPending && <LoaderCircle size={16} className="auth-spinner" aria-hidden="true" />}
            {mfaPending ? 'Verifying…' : 'Verify code'}
          </button>
      </form> : <button type="button" className="auth-submit"
        disabled={mfaPending || startingMfa} onClick={retryEnrollment}>
        {mfaPending || startingMfa ? 'Loading TOTP setup…' : 'Retry loading TOTP setup'}
      </button>}
      <button type="button" className="auth-text-link" aria-label="Back to sign in"
        disabled={mfaPending || startingMfa} onClick={backToSignIn}>Back to sign in</button>
    </div>;
  }

  return <>
    <div className="auth-form-intro"><h1 ref={headingRef} tabIndex={-1}>Welcome back</h1><p className="auth-description">Sign in to keep learning with AlgoLearn.</p></div>
    <LoginFeedbackBubble dialogue={notice ? { title: notice.title, description: lockDescription, tone: notice.tone, mascotCue } : null} />
    {!notice && resetSuccess && <AuthFeedback title="Password updated" tone="success" description="Sign in with your new password." />}
    <form className="auth-form" onSubmit={handleSubmit} noValidate aria-busy={credentialBusy}>
      <AuthField id="login-username" label="Username or email" autoComplete="username" placeholder="Enter your username or email" value={usernameOrEmail} onChange={event => { setUsernameOrEmail(event.target.value); setIdentityType('AUTO'); setShowIdentityType(false); setFieldError(current => ({ ...current, identity: undefined })); setNotice(null); }} required disabled={credentialBusy} message={fieldError.identity} />
      {showIdentityType && <>
        <label htmlFor="identity-type">Identify account by</label>
        <Select id="identity-type" value={identityType} onValueChange={value => setIdentityType(value as IdentityType)} disabled={credentialBusy}>
          <option value="AUTO">Username or email</option><option value="EMAIL">Email</option><option value="USERNAME">Username</option>
        </Select>
      </>}
      <AuthField id="login-password" label="Password" type="password" autoComplete="current-password" placeholder="Enter your password" value={password} onChange={event => { setPassword(event.target.value); setFieldError(current => ({ ...current, password: undefined })); setNotice(current => current?.tone === 'locked' ? current : null); }} required disabled={credentialBusy} message={fieldError.password} labelAction={<Link className="auth-text-link" to="/forgot-password">Forgot password?</Link>} />
      <div className="auth-consents"><label htmlFor="login-remember"><input id="login-remember" type="checkbox" checked={rememberMe} onChange={event => setRememberMe(event.target.checked)} disabled={credentialBusy} /><span>Remember me for 30 days</span></label></div>
      <AuthSubmit loading={credentialBusy} locked={locked}>{locked ? 'Sign-in temporarily unavailable' : credentialBusy ? 'Signing in…' : 'Sign in'}</AuthSubmit>
    </form>
    <div className="auth-secondary"><span className="auth-description">New to AlgoLearn? </span><Link to="/register" className="auth-text-link">Create an account</Link></div>
  </>;
};

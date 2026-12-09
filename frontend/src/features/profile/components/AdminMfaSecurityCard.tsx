import { useState, type FormEvent } from 'react';
import { adminMfaErrorMessage, authApi, getAdminMfaErrorCode, type AdminMfaEnrollment } from '@/features/auth/api/authApi';
import type { AuthUser } from '@/features/auth/types';
import { MfaRecoveryCodes, MfaSetupDetails } from './MfaSetupDetails';

type MfaStatus = 'UNVERIFIED' | 'ENROLLMENT_READY' | 'ACTIVE' | 'UNAVAILABLE';
type Setup = { token: string; enrollment: AdminMfaEnrollment | null };

const statusText: Record<MfaStatus, string> = {
  UNVERIFIED: 'Status unverified',
  ENROLLMENT_READY: 'Enrollment ready',
  ACTIVE: 'Enrolled · TOTP Active',
  UNAVAILABLE: 'Temporarily unavailable',
};

function demoEnrollment(username: string): AdminMfaEnrollment {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const secret = Array.from(crypto.getRandomValues(new Uint8Array(32)), value => alphabet[value % 32]).join('');
  return {
    secret,
    provisioningUri: `otpauth://totp/AlgoLearner%20Demo:${encodeURIComponent(username)}?secret=${secret}&issuer=AlgoLearner%20Demo`,
    expiresAt: new Date(Date.now() + 300_000).toISOString(),
  };
}

function demoRecoveryCodes(): string[] {
  return Array.from({ length: 10 }, () => {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  });
}

export function AdminMfaSecurityCard({ user, isDemo }: { user: AuthUser; isDemo: boolean }) {
  const username = user.username || user.email;
  const storageKey = `algolearner_mfa_status:${isDemo ? 'demo' : 'live'}:${user.id}`;
  const [active, setActive] = useState(() => {
    try { return sessionStorage.getItem(storageKey) === 'ACTIVE'; } catch { return false; }
  });
  const [setup, setSetup] = useState<Setup | null>(null);
  const [rotating, setRotating] = useState(false);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [unavailable, setUnavailable] = useState(false);
  const status: MfaStatus = unavailable ? 'UNAVAILABLE' : setup ? 'ENROLLMENT_READY' : active ? 'ACTIVE' : 'UNVERIFIED';

  const rememberActive = () => {
    setActive(true);
    try { sessionStorage.setItem(storageKey, 'ACTIVE'); } catch { /* Optional display state. */ }
  };

  const start = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const proof = code.trim();
    if (rotating && !/^(?:\d{6}|[A-Za-z0-9_-]{43})$/.test(proof)) {
      setError('Enter the current six-digit authenticator code or a 43-character recovery code.');
      return;
    }
    setBusy(true);
    setError('');
    setUnavailable(false);
    try {
      if (isDemo) {
        if (!active || rotating) setSetup({ token: '', enrollment: demoEnrollment(username) });
      } else {
        const challenge = rotating
          ? await authApi.changeAdminMfa(password, proof)
          : await authApi.startAdminMfaChallenge({ usernameOrEmail: username, password, rememberMe: false });
        if (challenge.enrollmentRequired) {
          setSetup({ token: challenge.challengeToken, enrollment: null });
          const enrollment = await authApi.getAdminMfaEnrollment(challenge.challengeToken);
          setSetup({ token: challenge.challengeToken, enrollment });
        } else {
          rememberActive();
        }
      }
      setRecoveryCodes([]);
    } catch (failure) {
      setUnavailable(getAdminMfaErrorCode(failure) === 'MFA_NOT_CONFIGURED');
      setError(adminMfaErrorMessage(failure, 'Could not verify your account. Try again.'));
    } finally {
      setPassword('');
      setCode('');
      setBusy(false);
    }
  };

  const retryEnrollment = async () => {
    if (!setup || busy) return;
    setBusy(true);
    setUnavailable(false);
    setError('');
    try {
      setSetup({ token: setup.token, enrollment: await authApi.getAdminMfaEnrollment(setup.token) });
      setRecoveryCodes([]);
    } catch (failure) {
      setUnavailable(getAdminMfaErrorCode(failure) === 'MFA_NOT_CONFIGURED');
      setError(adminMfaErrorMessage(failure, 'Could not load the setup key. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const confirm = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !setup?.enrollment) return;
    setUnavailable(false);
    const proof = code.trim();
    if (!/^\d{6}$/.test(proof)) {
      setError('Enter the six-digit TOTP confirmation code.');
      return;
    }
    if (Date.parse(setup.enrollment.expiresAt) <= Date.now()) {
      setError('The setup has expired. Start again to get a new setup key.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (isDemo) setRecoveryCodes(demoRecoveryCodes());
      else {
        const verified = await authApi.verifyAdminMfa(setup.token, proof);
        authApi.commitAuthenticatedSession(verified.authentication);
        setRecoveryCodes(verified.recoveryCodes);
      }
      rememberActive();
      setSetup(null);
      setCode('');
      setRotating(false);
    } catch (failure) {
      setUnavailable(getAdminMfaErrorCode(failure) === 'MFA_NOT_CONFIGURED');
      setError(adminMfaErrorMessage(failure, 'Could not confirm setup. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const cancel = () => {
    setSetup(null);
    setRotating(false);
    setPassword('');
    setCode('');
    setError('');
    setUnavailable(false);
  };

  return <section className="security-sessions-section space-y-4 text-slate-900" aria-labelledby="admin-mfa-title" aria-busy={busy}>
    <header className="space-y-2">
      <h3 id="admin-mfa-title" className="security-sessions-title">Two-Factor Authentication (TOTP MFA)</h3>
      <p className="text-sm text-slate-700">Use an authenticator app and keep recovery codes for backup access.</p>
      <span role="status" className="inline-flex rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-800">
        {active && recoveryCodes.length ? 'TOTP MFA Active' : statusText[status]}
      </span>
    </header>
    {error && <p role="alert" className={unavailable ? 'text-sm text-slate-800' : 'text-sm text-red-800'}>{error}</p>}
    {setup ? <>
      {setup.enrollment ? <>
        <MfaSetupDetails enrollment={setup.enrollment} />
        {isDemo && <p className="text-sm text-slate-700">Enter any six digits to confirm this demo setup.</p>}
        <form className="space-y-2" onSubmit={confirm}>
          <label htmlFor="admin-mfa-confirm" className="security-form-label">TOTP confirmation code</label>
          <input id="admin-mfa-confirm" className="folder-input" aria-label="Six-digit TOTP confirmation code"
            inputMode="numeric" autoComplete="one-time-code" maxLength={6} required disabled={busy}
            value={code} onChange={event => setCode(event.target.value)} />
          <button type="submit" className="folder-btn-save" aria-label="Confirm TOTP setup" disabled={busy}>Confirm TOTP setup</button>
        </form>
      </> : <button type="button" className="security-btn-secondary" aria-label="Retry loading TOTP setup"
        disabled={busy} onClick={retryEnrollment}>Retry loading TOTP setup</button>}
      <button type="button" className="security-btn-secondary" disabled={busy} onClick={cancel}>Cancel setup</button>
    </> : <>
      <form className="space-y-3" onSubmit={start}>
        <div className="space-y-1">
          <label htmlFor="admin-mfa-password" className="security-form-label">Current password</label>
          <input id="admin-mfa-password" className="folder-input" type="password" autoComplete="current-password"
            aria-label="Current password for MFA setup" required disabled={busy}
            value={password} onChange={event => setPassword(event.target.value)} />
        </div>
        {rotating && <div className="space-y-1">
          <label htmlFor="admin-mfa-current" className="security-form-label">Current TOTP or recovery code</label>
          <input id="admin-mfa-current" className="folder-input" aria-label="Current TOTP or recovery code"
            autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={43} required disabled={busy}
            value={code} onChange={event => setCode(event.target.value)} />
        </div>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="folder-btn-save" disabled={busy}
            aria-label={rotating ? 'Start TOTP key rotation' : 'Verify status / Start TOTP setup'}>
            {rotating ? 'Start TOTP key rotation' : 'Verify status / Start TOTP setup'}
          </button>
          {rotating && <button type="button" className="security-btn-secondary" aria-label="Cancel TOTP key rotation" disabled={busy} onClick={cancel}>Cancel</button>}
        </div>
      </form>
      {active && !rotating && <button type="button" className="security-btn-secondary"
        aria-label="Rotate TOTP key & regenerate recovery codes" disabled={busy} onClick={() => { setRotating(true); setError(''); }}>
        Rotate TOTP key &amp; regenerate recovery codes
      </button>}
    </>}
    {recoveryCodes.length > 0 && <MfaRecoveryCodes codes={recoveryCodes} />}
  </section>;
}

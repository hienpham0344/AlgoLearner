import { useState } from 'react';
import type { AdminMfaEnrollment } from '@/features/auth/api/authApi';

function CopyButton({ label, value }: { label: string; value: string }) {
  const [message, setMessage] = useState<{ text: string; error: boolean }>();
  return <div className="flex flex-wrap items-center gap-2">
    <button type="button" className="rounded-lg border border-slate-400 bg-white px-3 py-2 font-semibold text-slate-900 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900" onClick={async () => {
      try {
        await navigator.clipboard.writeText(value);
        setMessage({ text: 'Copied.', error: false });
      } catch {
        setMessage({ text: 'Clipboard unavailable. Select and copy the text manually.', error: true });
      }
    }}>{label}</button>
    {message && <span role={message.error ? 'alert' : 'status'} className="text-sm text-slate-800">{message.text}</span>}
  </div>;
}

export function MfaSetupDetails({ enrollment }: { enrollment: AdminMfaEnrollment }) {
  return <section aria-label="Authenticator setup" className="space-y-3 rounded-lg border border-slate-300 bg-slate-50 p-4 text-sm text-slate-900">
    <p>Add this account to your authenticator app using the setup key or provisioning URI.</p>
    <div className="space-y-2">
      <h3 className="font-semibold">Setup key</h3>
      <code className="block break-all">{enrollment.secret}</code>
      <CopyButton label="Copy setup key" value={enrollment.secret} />
    </div>
    <div className="space-y-2">
      <h3 className="font-semibold">Provisioning URI</h3>
      <code className="block break-all">{enrollment.provisioningUri}</code>
      <CopyButton label="Copy provisioning URI" value={enrollment.provisioningUri} />
    </div>
  </section>;
}

export function MfaRecoveryCodes({ codes }: { codes: string[] }) {
  return <section aria-label="Recovery codes" className="space-y-3 rounded-lg border border-slate-300 bg-slate-50 p-4 text-sm text-slate-900">
    <h2 className="font-semibold">Recovery codes</h2>
    <p>Save these codes somewhere safe. Each code works once and is shown only here.</p>
    <ul className="space-y-1 font-mono">
      {codes.map(code => <li key={code} className="break-all">{code}</li>)}
    </ul>
    <CopyButton label="Copy recovery codes" value={codes.join('\n')} />
  </section>;
}

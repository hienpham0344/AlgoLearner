import { Lock, Unlock } from 'lucide-react';
import type { Classroom } from '../types';
import { Badge } from '@/components/ui/Badge';

type AccessClassroom = Pick<Classroom, 'joinMode' | 'joiningOpen' | 'codeLocked' | 'codeExpiresAt'> & { classCode: string | null };

/** Read-only admission metadata; management permissions stay with the caller. */
export function ClassroomAccessSummary({ classroom }: { classroom: AccessClassroom }) {
  return <section className="classroom-glass-card p-6 space-y-6">
    <div>
      <h2 className="text-base font-bold text-slate-900">Security &amp; Join Configuration</h2>
      <p className="text-xs text-slate-500">Class code access and enrollment rules</p>
    </div>
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div className="p-4 rounded-xl border border-white/70 bg-white/50">
        <span className="text-xs font-semibold text-slate-500 block mb-1">Class Code</span>
        <span className="font-mono text-xl font-bold tracking-widest text-slate-900">{classroom.classCode || 'Not available'}</span>
        <p className="text-xs text-slate-500 mt-1">Unique 8-character code for student enrollment</p>
      </div>
      <div className="p-4 rounded-xl border border-white/70 bg-white/50">
        <span className="text-xs font-semibold text-slate-500 block mb-1">Join Policy</span>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={classroom.joinMode === 'AUTO_JOIN' ? 'success' : 'warning'}>{classroom.joinMode}</Badge>
          <Badge variant={classroom.joiningOpen ? 'outline' : 'danger'}>{classroom.joiningOpen ? 'Joining Open' : 'Closed for Joining'}</Badge>
        </div>
        <p className="text-xs text-slate-500 mt-1">{classroom.joinMode === 'AUTO_JOIN' ? 'Students join immediately upon entering code' : 'Teacher approval required before student gains access'}</p>
      </div>
      <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50">
        <span className="text-xs font-semibold text-slate-500 block mb-1">Code Lock Status</span>
        <span className={`inline-flex items-center gap-1.5 text-xs font-bold ${classroom.codeLocked ? 'text-rose-700' : 'text-emerald-700'}`}>
          {classroom.codeLocked ? <Lock size={14} aria-hidden="true" /> : <Unlock size={14} aria-hidden="true" />}
          {classroom.codeLocked ? 'Locked (Enrollment Blocked)' : 'Unlocked (Accepting Valid Code)'}
        </span>
      </div>
      <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50">
        <span className="text-xs font-semibold text-slate-500 block mb-1">Code Expiration</span>
        <span className="text-xs font-medium text-slate-800">{classroom.codeExpiresAt
          ? new Date(classroom.codeExpiresAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' })
          : 'No expiration date configured'}</span>
      </div>
    </div>
  </section>;
}

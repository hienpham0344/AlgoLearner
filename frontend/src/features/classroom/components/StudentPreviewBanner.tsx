import { Eye } from 'lucide-react';
import { Button } from '@/components/ui/Button';

export function StudentPreviewBanner({ onExit }: { onExit: () => void }) {
  return (
    <section aria-label="Student preview" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
      <div>
        <p className="flex items-center gap-2 text-sm font-bold"><Eye size={16} aria-hidden="true" />Student preview</p>
        <p className="mt-1 text-xs">Try the student experience. Progress, answers, files and grades are not saved.</p>
      </div>
      <Button type="button" variant="outline" size="sm" onClick={onExit}>Exit preview</Button>
    </section>
  );
}

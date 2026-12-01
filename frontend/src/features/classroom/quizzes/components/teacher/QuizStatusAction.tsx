import { useState } from 'react';
import { Lock, Send } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { StatusChangeConfirm } from '@/features/classroom/components/StatusChangeConfirm';
import { quizError } from '../../api/quizApi';
import { useChangeQuizStatus } from '../../hooks/useQuizzes';
import type { QuizView } from '../../types';

export function QuizStatusAction({ classroomId, quiz, onError }: { classroomId: string; quiz: QuizView; onError: (message: string | null) => void }) {
  const mutation = useChangeQuizStatus(classroomId, quiz.id);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isDraft = quiz.status === 'DRAFT';
  const isClosed = quiz.status === 'CLOSED';
  const label = isClosed ? 'Reopen' : isDraft ? 'Publish' : 'Close';
  async function changeStatus() {
    if (mutation.isPending) return;
    setError(null);
    onError(null);
    try {
      await mutation.mutateAsync(isDraft || isClosed ? 'PUBLISHED' : 'CLOSED');
      setConfirming(false);
    } catch (error) { setError(quizError(error)); }
  }
  return <><Button size="sm" variant="outline" isLoading={mutation.isPending}
    leftIcon={isDraft || isClosed ? <Send size={13} aria-hidden="true" /> : <Lock size={13} aria-hidden="true" />}
    onClick={() => { onError(null); setError(null); setConfirming(true); }}
    aria-label={`${label} quiz ${quiz.title}`} className="h-8 gap-1 text-xs">
    {label}
  </Button>
  {confirming && <StatusChangeConfirm title={`${label} quiz?`}
    message={`“${quiz.title}”: ${isDraft || isClosed
      ? 'Students can start attempts according to the configured availability and attempt limits. Existing answers and grades are preserved.'
      : 'Students will no longer be able to start new attempts. Existing answers and grades are preserved.'}`}
    pending={mutation.isPending} error={error} onConfirm={() => void changeStatus()} onCancel={() => setConfirming(false)} />}</>;
}

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Archive, RotateCcw, Send } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useIsPrototypeDemo } from '@/components/BackendStatusBanner';
import type { PaginatedData } from '@/types/api';
import { StatusChangeConfirm } from '../../components/StatusChangeConfirm';
import { lessonApi, lessonError, lessonKeys } from '../api/lessonApi';
import { lessonMockStore } from '../mock/lessonMockStore';
import type { Lesson } from '../types';

export function LessonStatusAction({ classId, userId, lesson }: { classId: string; userId: string; lesson: Lesson }) {
  const demo = useIsPrototypeDemo();
  const client = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const action = lesson.status === 'ARCHIVED' ? 'restore' : lesson.status === 'DRAFT' ? 'publish' : 'archive';
  const label = action === 'restore' ? 'Restore' : action === 'publish' ? 'Publish' : 'Archive';
  const mutation = useMutation({
    mutationFn: async (): Promise<Lesson> => {
      if (demo) return lessonMockStore.transition(classId, lesson.id, action, userId);
      return lessonApi.transition(classId, lesson.id, action);
    },
    onSuccess: async (updated) => {
      const rootKey = lessonKeys.root(userId, classId);
      const listFilter = { queryKey: [...rootKey, 'list'] };
      const detailKey = lessonKeys.detail(userId, classId, updated.id);
      await Promise.all([
        client.cancelQueries(listFilter),
        client.cancelQueries({ queryKey: detailKey }),
      ]);
      client.setQueryData([...detailKey, demo], updated);
      client.setQueriesData<Lesson>({ queryKey: detailKey }, old => (old ? updated : old));
      client.setQueriesData<PaginatedData<Lesson>>(listFilter, old =>
        old
          ? {
              ...old,
              items: old.items.map(item => (item.id === updated.id ? updated : item)),
            }
          : old,
      );
      setConfirming(false);
      void client.invalidateQueries({ queryKey: rootKey });
    },
  });
  const Icon = action === 'restore' ? RotateCcw : action === 'publish' ? Send : Archive;
  return <><Button size="sm" variant="outline" className="h-8 gap-1 text-xs" isLoading={mutation.isPending}
    aria-label={`${label} lesson ${lesson.title}`} onClick={() => { mutation.reset(); setConfirming(true); }}>
    <Icon size={13} aria-hidden="true" />{label}
  </Button>
  {confirming && <StatusChangeConfirm title={`${label} lesson?`} message={`“${lesson.title}”: ${action === 'publish'
    ? 'Students in this classroom will be able to read this lesson and its available materials.'
    : action === 'archive'
      ? 'The lesson and affected linked activities become unavailable to students. Learning history is preserved.'
      : 'The lesson and linked activities return to their states before archiving. Learning history is preserved.'}`}
    pending={mutation.isPending} error={mutation.isError ? lessonError(mutation.error) : null}
    onConfirm={() => mutation.mutate()} onCancel={() => setConfirming(false)} />}</>;
}

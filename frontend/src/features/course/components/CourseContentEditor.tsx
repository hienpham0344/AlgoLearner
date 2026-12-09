import { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import type {
  AnswerVisibility,
  BlockType,
  CompletionRule,
  CourseBlock,
  CourseContent,
  CourseLevel,
  LessonContent,
  QuestionContent,
  QuestionType,
  QuizContent,
} from '../types';

interface CourseContentEditorProps {
  initialContent: CourseContent;
  readOnly?: boolean;
  saving?: boolean;
  onSave: (content: CourseContent) => Promise<void> | void;
  saveLabel?: string;
}

function emptyBlock(type: BlockType = 'TEXT'): CourseBlock {
  switch (type) {
    case 'CODE':
      return { type: 'CODE', code: '', language: 'java' };
    case 'IMAGE':
      return { type: 'IMAGE', imageUrl: '', alt: '' };
    case 'QUIZ':
      return { type: 'QUIZ', quizId: '' };
    case 'PRACTICE_LINK':
      return { type: 'PRACTICE_LINK', problemId: '' };
    default:
      return { type: 'TEXT', text: '' };
  }
}

function emptyLesson(): LessonContent {
  return {
    title: 'New Lesson',
    estimatedMinutes: 15,
    prerequisiteNote: '',
    preview: false,
    blocks: [emptyBlock('TEXT')],
  };
}

function emptyQuestion(): QuestionContent {
  return {
    prompt: '',
    type: 'SINGLE_CHOICE',
    points: 10,
    explanation: '',
    options: [
      { text: 'Option A', correct: true },
      { text: 'Option B', correct: false },
    ],
  };
}

function emptyQuiz(): QuizContent {
  return {
    title: 'New Quiz',
    mandatory: true,
    completionRule: 'PASSING_SCORE',
    passingScore: 70,
    maxAttempts: 3,
    timeLimitSeconds: 600,
    answerVisibility: 'AFTER_SUBMIT',
    questions: [emptyQuestion()],
  };
}

export function CourseContentEditor({
  initialContent,
  readOnly = false,
  saving = false,
  onSave,
  saveLabel = 'Save changes',
}: CourseContentEditorProps) {
  const [content, setContent] = useState<CourseContent>(() => structuredClone(initialContent));
  const [activeTab, setActiveTab] = useState<'metadata' | 'lessons' | 'quizzes'>('metadata');

  const updateField = <K extends keyof CourseContent>(key: K, value: CourseContent[K]) => {
    setContent((prev) => ({ ...prev, [key]: value }));
  };

  const updateLesson = (idx: number, patch: Partial<LessonContent>) => {
    setContent((prev) => ({
      ...prev,
      lessons: prev.lessons.map((l, i) => (i === idx ? { ...l, ...patch } : l)),
    }));
  };

  const moveLesson = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= content.lessons.length) return;
    setContent((prev) => {
      const next = [...prev.lessons];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return { ...prev, lessons: next };
    });
  };

  const updateBlock = (lessonIdx: number, blockIdx: number, patch: Partial<CourseBlock>) => {
    setContent((prev) => ({
      ...prev,
      lessons: prev.lessons.map((l, li) =>
        li === lessonIdx
          ? {
              ...l,
              blocks: l.blocks.map((b, bi) => (bi === blockIdx ? { ...b, ...patch } : b)),
            }
          : l,
      ),
    }));
  };

  const updateQuiz = (idx: number, patch: Partial<QuizContent>) => {
    setContent((prev) => ({
      ...prev,
      quizzes: prev.quizzes.map((q, i) => (i === idx ? { ...q, ...patch } : q)),
    }));
  };

  const updateQuestion = (quizIdx: number, qIdx: number, patch: Partial<QuestionContent>) => {
    setContent((prev) => ({
      ...prev,
      quizzes: prev.quizzes.map((qz, qi) =>
        qi === quizIdx
          ? {
              ...qz,
              questions: qz.questions.map((q, j) => (j === qIdx ? { ...q, ...patch } : q)),
            }
          : qz,
      ),
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!readOnly) {
      onSave(content);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 ">
        <div className="flex flex-wrap gap-2" role="tablist">
          {(['metadata', 'lessons', 'quizzes'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={activeTab === tab}
              onClick={() => setActiveTab(tab)}
              className={`rounded-lg px-3.5 py-2 text-sm font-medium capitalize transition ${
                activeTab === tab
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 hover:bg-slate-100  '
              }`}
            >
              {tab === 'lessons'
                ? `Lessons (${content.lessons.length})`
                : tab === 'quizzes'
                  ? `Quizzes (${content.quizzes.length})`
                  : 'Metadata'}
            </button>
          ))}
        </div>

        {!readOnly && (
          <Button type="submit" variant="outline" disabled={saving}>
            {saving ? 'Saving...' : saveLabel}
          </Button>
        )}
      </div>

      {activeTab === 'metadata' && (
        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <div>
            <label
              htmlFor="course-meta-title"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              Course Title *
            </label>
            <input
              id="course-meta-title"
              type="text"
              required
              disabled={readOnly}
              value={content.title}
              onChange={(e) => updateField('title', e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label
              htmlFor="course-meta-description"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              Description
            </label>
            <textarea
              id="course-meta-description"
              rows={4}
              disabled={readOnly}
              value={content.description ?? ''}
              onChange={(e) => updateField('description', e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="course-meta-level"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Level
              </label>
              <select
                id="course-meta-level"
                disabled={readOnly}
                value={content.level ?? ''}
                onChange={(e) => updateField('level', (e.target.value || null) as CourseLevel | null)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="">Unspecified</option>
                <option value="BEGINNER">Beginner</option>
                <option value="INTERMEDIATE">Intermediate</option>
                <option value="ADVANCED">Advanced</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="course-meta-topic"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Topic
              </label>
              <input
                id="course-meta-topic"
                type="text"
                disabled={readOnly}
                value={content.topic ?? ''}
                onChange={(e) => updateField('topic', e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="course-meta-minutes"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Estimated Minutes
              </label>
              <input
                id="course-meta-minutes"
                type="number"
                min={1}
                disabled={readOnly}
                value={content.estimatedMinutes ?? ''}
                onChange={(e) =>
                  updateField('estimatedMinutes', e.target.value ? Number(e.target.value) : null)
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
        </div>
      )}

      {activeTab === 'lessons' && (
        <div className="space-y-4">
          {content.lessons.map((lesson, lIdx) => (
            <div key={lesson.id ?? `new-lesson-${lIdx}`} className="p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 ">
                <span className="text-sm font-semibold text-slate-900 ">
                  Lesson {lIdx + 1} {lesson.id ? '' : '(New)'}
                </span>
                {!readOnly && (
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={lIdx === 0}
                      onClick={() => moveLesson(lIdx, -1)}
                      aria-label="Move lesson up"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={lIdx === content.lessons.length - 1}
                      onClick={() => moveLesson(lIdx, 1)}
                      aria-label="Move lesson down"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        updateField(
                          'lessons',
                          content.lessons.filter((_, i) => i !== lIdx),
                        )
                      }
                      aria-label="Remove lesson"
                    >
                      <Trash2 className="h-4 w-4 text-red-500" />
                    </Button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label
                    htmlFor={`lesson-${lIdx}-title`}
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Title *
                  </label>
                  <input
                    id={`lesson-${lIdx}-title`}
                    type="text"
                    required
                    disabled={readOnly}
                    value={lesson.title}
                    onChange={(e) => updateLesson(lIdx, { title: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor={`lesson-${lIdx}-duration`}
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Duration (min)
                  </label>
                  <input
                    id={`lesson-${lIdx}-duration`}
                    type="number"
                    min={1}
                    disabled={readOnly}
                    value={lesson.estimatedMinutes ?? ''}
                    onChange={(e) =>
                      updateLesson(lIdx, {
                        estimatedMinutes: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 ">
                  <input
                    type="checkbox"
                    disabled={readOnly}
                    checked={lesson.preview}
                    onChange={(e) => updateLesson(lIdx, { preview: e.target.checked })}
                  />
                  Free preview lesson
                </label>
                <input
                  type="text"
                  aria-label={`Lesson ${lIdx + 1} prerequisite note`}
                  disabled={readOnly}
                  placeholder="Prerequisite note (optional)"
                  value={lesson.prerequisiteNote ?? ''}
                  onChange={(e) => updateLesson(lIdx, { prerequisiteNote: e.target.value })}
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="space-y-3 pl-2 border-l-2 border-slate-200 dark:border-slate-800">
                <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Content Blocks ({lesson.blocks.length})
                </div>
                {lesson.blocks.map((block, bIdx) => (
                  <div
                    key={bIdx}
                    className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 space-y-2  "
                  >
                    <div className="flex items-center justify-between gap-2">
                      <select
                        aria-label={`Lesson ${lIdx + 1} block ${bIdx + 1} type`}
                        disabled={readOnly}
                        value={block.type}
                        onChange={(e) =>
                          updateBlock(lIdx, bIdx, emptyBlock(e.target.value as BlockType))
                        }
                        className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      >
                        <option value="TEXT">TEXT (Markdown)</option>
                        <option value="CODE">CODE</option>
                        <option value="IMAGE">IMAGE (HTTPS URL)</option>
                        <option value="QUIZ">QUIZ</option>
                        <option value="PRACTICE_LINK">PRACTICE_LINK</option>
                      </select>
                      {!readOnly && lesson.blocks.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            updateLesson(lIdx, {
                              blocks: lesson.blocks.filter((_, i) => i !== bIdx),
                            })
                          }
                          aria-label="Remove block"
                        >
                          <Trash2 className="h-3.5 w-3.5 text-red-600" />
                        </Button>
                      )}
                    </div>

                    {block.type === 'TEXT' && (
                      <textarea
                        rows={3}
                        aria-label={`Lesson ${lIdx + 1} block ${bIdx + 1} markdown content`}
                        disabled={readOnly}
                        placeholder="Markdown content..."
                        value={block.text ?? ''}
                        onChange={(e) => updateBlock(lIdx, bIdx, { text: e.target.value })}
                        className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    )}
                    {block.type === 'CODE' && (
                      <div className="space-y-2">
                        <input
                          type="text"
                          aria-label={`Lesson ${lIdx + 1} block ${bIdx + 1} code language`}
                          disabled={readOnly}
                          placeholder="Language (e.g. java, python)"
                          value={block.language ?? ''}
                          onChange={(e) => updateBlock(lIdx, bIdx, { language: e.target.value })}
                          className="w-full rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                        <textarea
                          rows={4}
                          aria-label={`Lesson ${lIdx + 1} block ${bIdx + 1} code snippet`}
                          disabled={readOnly}
                          placeholder="Code snippet..."
                          value={block.code ?? ''}
                          onChange={(e) => updateBlock(lIdx, bIdx, { code: e.target.value })}
                          className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                      </div>
                    )}
                    {block.type === 'IMAGE' && (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <input
                          type="url"
                          aria-label={`Lesson ${lIdx + 1} block ${bIdx + 1} image URL`}
                          disabled={readOnly}
                          placeholder="https://example.com/image.png"
                          value={block.imageUrl ?? ''}
                          onChange={(e) => updateBlock(lIdx, bIdx, { imageUrl: e.target.value })}
                          className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                        <input
                          type="text"
                          aria-label={`Lesson ${lIdx + 1} block ${bIdx + 1} image alt text`}
                          disabled={readOnly}
                          placeholder="Alt text"
                          value={block.alt ?? ''}
                          onChange={(e) => updateBlock(lIdx, bIdx, { alt: e.target.value })}
                          className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                      </div>
                    )}
                    {block.type === 'QUIZ' && (
                      <select
                        aria-label={`Lesson ${lIdx + 1} block ${bIdx + 1} linked quiz`}
                        disabled={readOnly}
                        value={block.quizId ?? ''}
                        onChange={(e) => updateBlock(lIdx, bIdx, { quizId: e.target.value || null })}
                        className="w-full rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      >
                        <option value="">Select a quiz...</option>
                        {content.quizzes
                          .filter((q) => q.id)
                          .map((q) => (
                            <option key={q.id} value={q.id}>
                              {q.title}
                            </option>
                          ))}
                      </select>
                    )}
                    {block.type === 'PRACTICE_LINK' && (
                      <input
                        type="text"
                        aria-label={`Lesson ${lIdx + 1} block ${bIdx + 1} problem UUID`}
                        disabled={readOnly}
                        placeholder="Published Problem UUID"
                        value={block.problemId ?? ''}
                        onChange={(e) => updateBlock(lIdx, bIdx, { problemId: e.target.value || null })}
                        className="w-full rounded border border-slate-300 bg-white px-2.5 py-1 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    )}
                  </div>
                ))}

                {!readOnly && (
                  <Button
                    type="button"
                    variant="outline" className="bg-white text-slate-800 border border-slate-300 rounded-[6px] text-sm font-medium px-3 py-2 hover:bg-slate-50 shadow-none"
                    size="sm"
                    onClick={() =>
                      updateLesson(lIdx, { blocks: [...lesson.blocks, emptyBlock('TEXT')] })
                    }
                  >
                    <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" /> Add block
                  </Button>
                )}
              </div>
            </div>
          ))}

          {!readOnly && (
            <Button
              type="button"
              variant="outline" className="bg-white text-slate-800 border border-slate-300 rounded-[6px] text-sm font-medium px-3 py-2 hover:bg-slate-50 shadow-none"
              onClick={() => updateField('lessons', [...content.lessons, emptyLesson()])}
            >
              <Plus className="mr-1.5 h-4 w-4" /> Add lesson
            </Button>
          )}
        </div>
      )}

      {activeTab === 'quizzes' && (
        <div className="space-y-4">
          {content.quizzes.map((quiz, qzIdx) => (
            <div key={quiz.id ?? `new-quiz-${qzIdx}`} className="p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3 ">
                <span className="text-sm font-semibold text-slate-900 ">
                  Quiz {qzIdx + 1}: {quiz.title}
                </span>
                {!readOnly && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      updateField(
                        'quizzes',
                        content.quizzes.filter((_, i) => i !== qzIdx),
                      )
                    }
                    aria-label="Remove quiz"
                  >
                    <Trash2 className="h-4 w-4 text-red-500" />
                  </Button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label
                    htmlFor={`quiz-${qzIdx}-title`}
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Quiz Title *
                  </label>
                  <input
                    id={`quiz-${qzIdx}-title`}
                    type="text"
                    required
                    disabled={readOnly}
                    value={quiz.title}
                    onChange={(e) => updateQuiz(qzIdx, { title: e.target.value })}
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor={`quiz-${qzIdx}-completion`}
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Completion Rule
                  </label>
                  <select
                    id={`quiz-${qzIdx}-completion`}
                    disabled={readOnly}
                    value={quiz.completionRule}
                    onChange={(e) =>
                      updateQuiz(qzIdx, { completionRule: e.target.value as CompletionRule })
                    }
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    <option value="SUBMIT">SUBMIT</option>
                    <option value="PASSING_SCORE">PASSING_SCORE</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <label
                    htmlFor={`quiz-${qzIdx}-passing`}
                    className="block text-xs text-slate-700 dark:text-slate-300"
                  >
                    Passing Score (%)
                  </label>
                  <input
                    id={`quiz-${qzIdx}-passing`}
                    type="number"
                    min={0}
                    max={100}
                    disabled={readOnly}
                    value={quiz.passingScore ?? ''}
                    onChange={(e) =>
                      updateQuiz(qzIdx, {
                        passingScore: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor={`quiz-${qzIdx}-attempts`}
                    className="block text-xs text-slate-700 dark:text-slate-300"
                  >
                    Max Attempts
                  </label>
                  <input
                    id={`quiz-${qzIdx}-attempts`}
                    type="number"
                    min={1}
                    disabled={readOnly}
                    value={quiz.maxAttempts ?? ''}
                    onChange={(e) =>
                      updateQuiz(qzIdx, {
                        maxAttempts: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor={`quiz-${qzIdx}-timelimit`}
                    className="block text-xs text-slate-700 dark:text-slate-300"
                  >
                    Time Limit (sec)
                  </label>
                  <input
                    id={`quiz-${qzIdx}-timelimit`}
                    type="number"
                    min={60}
                    max={86400}
                    disabled={readOnly}
                    value={quiz.timeLimitSeconds ?? ''}
                    onChange={(e) =>
                      updateQuiz(qzIdx, {
                        timeLimitSeconds: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor={`quiz-${qzIdx}-visibility`}
                    className="block text-xs text-slate-700 dark:text-slate-300"
                  >
                    Answer Visibility
                  </label>
                  <select
                    id={`quiz-${qzIdx}-visibility`}
                    disabled={readOnly}
                    value={quiz.answerVisibility}
                    onChange={(e) =>
                      updateQuiz(qzIdx, { answerVisibility: e.target.value as AnswerVisibility })
                    }
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    <option value="NEVER">NEVER</option>
                    <option value="AFTER_SUBMIT">AFTER_SUBMIT</option>
                    <option value="AFTER_PASSED">AFTER_PASSED</option>
                  </select>
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-700 ">
                <input
                  type="checkbox"
                  disabled={readOnly}
                  checked={quiz.mandatory}
                  onChange={(e) => updateQuiz(qzIdx, { mandatory: e.target.checked })}
                />
                Mandatory for course completion
              </label>

              <div className="space-y-3 pl-2 border-l-2 border-slate-200 dark:border-slate-800">
                <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Questions ({quiz.questions.length})
                </div>
                {quiz.questions.map((q, qIdx) => (
                  <div
                    key={q.id ?? `new-q-${qIdx}`}
                    className="rounded border border-slate-200 p-3 space-y-2 "
                  >
                    <div className="flex items-center justify-between gap-2">
                      <select
                        aria-label={`Quiz ${qzIdx + 1} question ${qIdx + 1} type`}
                        disabled={readOnly}
                        value={q.type}
                        onChange={(e) =>
                          updateQuestion(qzIdx, qIdx, { type: e.target.value as QuestionType })
                        }
                        className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      >
                        <option value="SINGLE_CHOICE">SINGLE_CHOICE</option>
                        <option value="MULTIPLE_CHOICE">MULTIPLE_CHOICE</option>
                        <option value="TRUE_FALSE">TRUE_FALSE</option>
                      </select>
                      {!readOnly && quiz.questions.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label={`Remove question ${qIdx + 1}`}
                          onClick={() =>
                            updateQuiz(qzIdx, {
                              questions: quiz.questions.filter((_, i) => i !== qIdx),
                            })
                          }
                        >
                          <Trash2 className="h-3.5 w-3.5 text-red-600" />
                        </Button>
                      )}
                    </div>
                    <input
                      type="text"
                      aria-label={`Quiz ${qzIdx + 1} question ${qIdx + 1} prompt`}
                      required
                      disabled={readOnly}
                      placeholder="Question prompt..."
                      value={q.prompt}
                      onChange={(e) => updateQuestion(qzIdx, qIdx, { prompt: e.target.value })}
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    <div className="space-y-1.5">
                      {q.options.map((opt, oIdx) => (
                        <div key={opt.id ?? `opt-${oIdx}`} className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            disabled={readOnly}
                            checked={opt.correct}
                            onChange={(e) =>
                              updateQuestion(qzIdx, qIdx, {
                                options: q.options.map((o, oi) =>
                                  oi === oIdx ? { ...o, correct: e.target.checked } : o,
                                ),
                              })
                            }
                            aria-label={`Mark option ${oIdx + 1} as correct`}
                          />
                          <input
                            type="text"
                            aria-label={`Quiz ${qzIdx + 1} question ${qIdx + 1} option ${oIdx + 1} text`}
                            required
                            disabled={readOnly}
                            value={opt.text}
                            onChange={(e) =>
                              updateQuestion(qzIdx, qIdx, {
                                options: q.options.map((o, oi) =>
                                  oi === oIdx ? { ...o, text: e.target.value } : o,
                                ),
                              })
                            }
                            className="flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
                {!readOnly && (
                  <Button
                    type="button"
                    variant="outline" className="bg-white text-slate-800 border border-slate-300 rounded-[6px] text-sm font-medium px-3 py-2 hover:bg-slate-50 shadow-none"
                    size="sm"
                    onClick={() =>
                      updateQuiz(qzIdx, { questions: [...quiz.questions, emptyQuestion()] })
                    }
                  >
                    <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" /> Add question
                  </Button>
                )}
              </div>
            </div>
          ))}

          {!readOnly && (
            <Button
              type="button"
              variant="outline" className="bg-white text-slate-800 border border-slate-300 rounded-[6px] text-sm font-medium px-3 py-2 hover:bg-slate-50 shadow-none"
              onClick={() => updateField('quizzes', [...content.quizzes, emptyQuiz()])}
            >
              <Plus className="mr-1.5 h-4 w-4" /> Add quiz
            </Button>
          )}
        </div>
      )}
    </form>
  );
}

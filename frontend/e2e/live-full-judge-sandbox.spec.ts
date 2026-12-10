import { adminLogin } from './helpers/liveAdminAuth';
import {
  expect, test, type APIResponse, type Browser, type BrowserContext, type Page, type Response,
} from '@playwright/test';
import {
  ADVERSARIAL_CASES, attachBackendAndErrorMonitor, buildQaIdentifier, loadLiveQaEnv,
  recordCreatedQaEntity, registerAndVerifyUser,
} from './helpers/liveStackHelper';

const classrooms = '/api/v1/classrooms';
const problems = '/api/v1/problems';
const titleTag = 'judge_sum_public';
const statement = 'Read two integers from standard input and print their sum.';
const testcases = [
  { input: '2 3\n', expectedOutput: '5\n', sample: true, orderIndex: 0 },
  { input: '10 20\n', expectedOutput: '30\n', sample: false, orderIndex: 1 },
  { input: '-5 5\n', expectedOutput: '0\n', sample: false, orderIndex: 2 },
];

const solutions = {
  PYTHON: 'import sys\nassert sys.version_info[:2] == (3, 11)\na, b = map(int, sys.stdin.read().split())\nprint(a + b)',
  JAVA: [
    'public class Main {',
    '  public static void main(String[] args) {',
    '    if (Runtime.version().feature() != 21) throw new IllegalStateException("Java 21 required");',
    '    var in = new java.util.Scanner(System.in);',
    '    System.out.println(in.nextInt() + in.nextInt());',
    '  }',
    '}',
  ].join('\n'),
};

type Language = keyof typeof solutions;
type Monitor = ReturnType<typeof attachBackendAndErrorMonitor>;
type Identified = { id: string };
type Classroom = Identified & { classCode: string };
type Submission = Identified & { verdict: string; testsPassed: number; totalTests: number };
type History<T> = { items: T[]; pagination: { totalElements: number } };
type Evaluation = {
  triggerType: string; status: string; verdict: string; sequenceNumber: number;
  judgeDetails: string | null; testcaseSnapshot: string | null;
};
type RunResult = {
  verdict: string;
  cases: { input: string; expectedOutput: string; stdout: string; stderr: string; verdict: string }[];
};

interface Actor {
  page: Page;
  context: BrowserContext;
  monitor: Monitor;
  username: string;
}

let baseUrl: string;
let qaPrefix: string;

function requireDockerEnvironment() {
  const env = loadLiveQaEnv();
  ({ frontendBaseUrl: baseUrl, qaPrefix } = env);
  expect(env.judgeProvider).toBe('docker');
  // Public Judge can pin the same runtime by digest. The solutions also assert the runtime versions.
  expect(env.judgeDockerImageJava).toMatch(/(?:^|\/)eclipse-temurin(?::21-alpine(?:@sha256:[a-f0-9]{64})?|@sha256:[a-f0-9]{64})$/);
  expect(env.judgeDockerImagePython).toMatch(/(?:^|\/)python(?::3\.11-alpine(?:@sha256:[a-f0-9]{64})?|@sha256:[a-f0-9]{64})$/);
}

function assertMonitor(monitor: Monitor) {
  expect.soft(() => monitor.assertBackendSourceOnly()).not.toThrow();
  expect.soft(() => monitor.assertNoServerOrPageErrors()).not.toThrow();
}

async function openActor(browser: Browser, role: 'TEACHER' | 'STUDENT', tag: string): Promise<Actor> {
  const context = await browser.newContext({ baseURL: baseUrl });
  await context.addInitScript(() => {
    performance.setResourceTimingBufferSize(2500);
  });
  try {
    const page = await context.newPage();
    const monitor = attachBackendAndErrorMonitor(page);
    try {
      const user = await registerAndVerifyUser(page, { role, tag });
      if (!user.accessToken || !user.userId) throw new Error(`QA session missing for ${tag}`);
      expect(user.username.startsWith(qaPrefix)).toBe(true);
      return { page, context, monitor, username: user.username };
    } finally {
      assertMonitor(monitor);
    }
  } catch (error) {
    await context.close();
    throw error;
  }
}

async function api(actor: Actor, method: 'GET' | 'POST', path: string, data?: unknown) {
  const token = await actor.page.evaluate(() => localStorage.getItem('algolearner_token'));
  if (!token) throw new Error(`QA session expired before ${method} ${path}`);
  const res = await actor.context.request.fetch(path, {
    method, data, maxRedirects: 0, timeout: 45_000, headers: { Authorization: `Bearer ${token}` },
  });
  expect(res.headers()['x-algolearner-source'], `${method} ${path} source`).toBe('backend');
  return res;
}

async function payload<T>(res: APIResponse | Response, status: number, message = res.url()): Promise<T> {
  expect(res.status(), message).toBe(status);
  return ((await res.json()) as { data: T }).data;
}

function browserPost(page: Page, path: string) {
  return page.waitForResponse(res => res.request().method() === 'POST' && new URL(res.url()).pathname === path, {
    timeout: 45_000,
  });
}

function executionConsole(page: Page) {
  return page.getByRole('region', { name: 'Execution console' });
}

function editor(page: Page) {
  return page.getByRole('region', { name: 'Code editor' }).locator('.monaco-editor');
}

async function replaceEditorCode(page: Page, code: string) {
  await expect(page.getByText(statement)).toBeVisible({ timeout: 20_000 });
  await editor(page).locator('.view-lines').click({ position: { x: 10, y: 10 } });
  const input = editor(page).getByRole('textbox', { name: 'Editor content' });
  await expect(input).toBeFocused();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Backspace');
  await expect(editor(page).locator('.view-lines')).toHaveText('');
  await page.evaluate(async source => {
    const entry = performance
      .getEntriesByType('resource')
      .find(r => r.name.includes('monaco-editor_editor_editor__api'));
    const spec = entry?.name ?? '/node_modules/monaco-editor/editor/editor.api.js';
    const mod = (await import(/* @vite-ignore */ spec)) as {
      editor: { getModels: () => { setValue: (v: string) => void }[] };
    };
    const model = mod.editor.getModels()[0];
    if (!model) throw new Error('Monaco text model not initialized');
    model.setValue(source);
  }, code);
  await expect(editor(page).locator('.view-line').first()).toContainText(code.split('\n')[0].trim());
}

async function enterCode(page: Page, language: Language) {
  const label = language === 'JAVA' ? 'Java 21' : 'Python 3';
  await page.getByRole('button', { name: /Programming language:/ }).click();
  await page.getByRole('option', { name: label, exact: true }).click();
  await expect(page.getByRole('button', { name: new RegExp(`^Programming language: .*${label}`) })).toBeVisible({
    timeout: 20_000,
  });
  await replaceEditorCode(page, solutions[language]);
}

function runButton(page: Page) {
  return page.getByRole('button', { name: /^Run code(?: Ctrl\+Enter)?$/ });
}

async function runInUi(page: Page, path: string, language: Language, shortcut = false) {
  await enterCode(page, language);
  await expect(runButton(page)).toBeEnabled();
  const [res] = await Promise.all([
    browserPost(page, `${path}/run`),
    shortcut ? page.keyboard.press('Control+Enter') : runButton(page).click(),
  ]);
  const request = res.request().postDataJSON() as { language: Language; sourceCode?: string; source?: string };
  expect(request.language).toBe(language);
  expect(request.sourceCode ?? request.source).toBe(solutions[language]);
  expect(res.status(), res.url()).toBe(200);
  await expect(executionConsole(page).locator('.practice-io-box').filter({ hasText: 'Your output' }).locator('pre'))
    .toHaveText('5', { timeout: 40_000 });
  return res;
}

async function submitInUi(page: Page, submitPath: string, language: Language) {
  await enterCode(page, language);
  const [res] = await Promise.all([
    browserPost(page, submitPath),
    page.getByRole('button', { name: 'Submit solution', exact: true }).click(),
  ]);
  const request = res.request().postDataJSON() as { language: Language; sourceCode?: string; source?: string };
  expect(request.language).toBe(language);
  expect(request.sourceCode ?? request.source).toBe(solutions[language]);
  expect(res.status(), res.url()).toBe(201);
  await expect(executionConsole(page).getByRole('status', { name: 'All test cases passed', exact: true })).toBeVisible({
    timeout: 45_000,
  });
  return res;
}

test.describe('Live Docker judge in classroom practice', () => {
  // A failing verdict test must not skip the rest of the matrix.
  test.describe.configure({ mode: 'default' });
  const actors: Actor[] = [];
  let teacher: Actor;
  let student: Actor;
  let classroom: Classroom;
  let classroomId: string;
  let practiceId: string;
  let practice: string;
  let workspace: string;

  test.beforeAll(async ({ browser }, testInfo) => {
    testInfo.setTimeout(180_000);
    requireDockerEnvironment();
    teacher = await openActor(browser, 'TEACHER', 'judge_teacher');
    actors.push(teacher);
    student = await openActor(browser, 'STUDENT', 'judge_student');
    actors.push(student);

    const name = buildQaIdentifier('judge_cls');
    classroom = await payload<Classroom>(await api(teacher, 'POST', classrooms, {
      name, joinMode: 'AUTO_JOIN',
    }), 201);
    classroomId = classroom.id;
    recordCreatedQaEntity({ entityType: 'classroom', identifier: name, id: classroomId });
    await enroll(student, classroom);

    const practices = `${classrooms}/${classroomId}/practices`;
    const title = buildQaIdentifier('judge_sum');
    const created = await payload<Identified>(await api(teacher, 'POST', practices, {
      title, description: statement, problemType: 'STANDARD_IO', allowedLanguages: ['JAVA', 'PYTHON'],
      starterCode: {}, timeLimitMs: 1500, memoryLimitMb: 256, status: 'DRAFT', testcases,
    }), 201);
    practiceId = created.id;
    practice = `${practices}/${practiceId}`;
    workspace = `/student/classrooms/${classroomId}/practice/${practiceId}`;
    recordCreatedQaEntity({
      entityType: 'other', identifier: title, id: practiceId, tag: 'classroom_practice', extra: { classroomId },
    });
    const published = await payload<{ status: string }>(
      await api(teacher, 'POST', `${practice}/status`, { status: 'PUBLISHED' }), 200,
    );
    expect(published.status).toBe('PUBLISHED');
  });

  test.afterEach(() => {
    for (const { monitor } of actors) {
      assertMonitor(monitor);
      monitor.clear();
    }
  });

  test.afterAll(async () => {
    await Promise.all(actors.map(({ context }) => context.close()));
  });

  async function submit(language: Language, sourceCode: string) {
    return payload<Submission>(await api(student, 'POST', `${practice}/submit`, { language, sourceCode }), 201);
  }

  async function evaluations(actor: Actor, id: string) {
    const response = await api(actor, 'GET', `${practice}/submissions/${id}/evaluations`);
    return (await payload<History<Evaluation>>(response, 200)).items;
  }

  test('classroom RUN in Python and Java displays sample output and leaves official history untouched', async () => {
    const list = `${practice}/submissions/me`;
    const before = await payload<History<Submission>>(await api(student, 'GET', list), 200);
    const { page } = student;
    await page.goto(workspace);
    for (const language of ['PYTHON', 'JAVA'] as const) {
      const response = await runInUi(page, practice, language, language === 'JAVA');
      const run = await payload<RunResult>(response, 200);
      expect(run.verdict).toBe('ACCEPTED');
      expect(run.cases).toEqual([expect.objectContaining({ input: '2 3\n', stdout: expect.stringMatching(/^5\s*$/) })]);
      const after = await payload<History<Submission>>(await api(student, 'GET', list), 200);
      expect(after.pagination.totalElements).toBe(before.pagination.totalElements);
      expect(after.items.map(item => item.id)).toEqual(before.items.map(item => item.id));
    }
  });

  test('sixth RUN within a minute is rate limited and the editor stays interactive', async ({ browser }) => {
    const rateStudent = await openActor(browser, 'STUDENT', 'rate_student');
    try {
      await enroll(rateStudent, classroom);
      const { page } = rateStudent;
      await page.goto(workspace);
      await enterCode(page, 'PYTHON');
      const started = performance.now();
      for (let n = 1; n <= 5; n++) {
        const run = await payload<RunResult>(await api(rateStudent, 'POST', `${practice}/run`, {
          language: 'PYTHON', sourceCode: solutions.PYTHON,
        }), 200);
        expect(run.verdict, `sample RUN ${n}`).toBe('ACCEPTED');
      }

      const [response] = await Promise.all([
        browserPost(page, `${practice}/run`),
        runButton(page).click(),
      ]);
      expect(performance.now() - started).toBeLessThan(60_000);
      expect(response.headers()['x-algolearner-source']).toBe('backend');
      expect(response.status()).toBe(429);
      expect(await response.json()).toMatchObject({ errorCode: 'RATE_LIMIT_EXCEEDED' });
      await expect(executionConsole(page).getByRole('alert')).toContainText(/rate limit|too many|limited to 5/i);
      await replaceEditorCode(page, 'print(5)');
      await expect(editor(page).locator('.view-line')).toHaveText('print(5)');
    } finally {
      assertMonitor(rateStudent.monitor);
      await rateStudent.context.close();
    }
  });

  test('blank code is rejected and vague plain text encounters compilation validation', async () => {
    for (const sourceCode of [ADVERSARIAL_CASES.empty, ADVERSARIAL_CASES.whitespace]) {
      const res = await api(student, 'POST', `${practice}/submit`, { language: 'PYTHON', sourceCode });
      expect.soft(res.status(), 'blank SUBMIT must be rejected').toBe(400);
    }
    const result = await api(student, 'POST', `${practice}/submit`, {
      language: 'PYTHON', sourceCode: 'idk how to code',
    });
    if (result.status() === 400) return;
    expect((await payload<Submission>(result, 201)).verdict).toBe('COMPILATION_ERROR');
  });

  test('invalid Java returns compiler diagnostics without local host paths', async () => {
    const result = await submit('JAVA', 'public class Main { broken syntax ');
    expect(result.verdict).toBe('COMPILATION_ERROR');
    const [evaluation] = await evaluations(teacher, result.id);
    expect(evaluation).toMatchObject({ triggerType: 'INITIAL', verdict: 'COMPILATION_ERROR' });
    expect(evaluation?.judgeDetails).toMatch(/Main\.java|error|parsing/i);
    expect(evaluation?.judgeDetails).not.toMatch(/\/(?:home|root|private|var\/lib|tmp)\/|[A-Z]:\\\\/i);
  });

  test('Python division by zero returns RUNTIME_ERROR', async () => {
    expect((await submit('PYTHON', '1 / 0')).verdict).toBe('RUNTIME_ERROR');
  });

  test('a sample-only solution fails hidden cases without exposing their data', async () => {
    const result = await submit('PYTHON', 'a, b = map(int, input().split())\nprint(5 if (a, b) == (2, 3) else 999)');
    expect(result).toMatchObject({ verdict: 'WRONG_ANSWER', testsPassed: 1, totalTests: testcases.length });
    expect(result).not.toHaveProperty('cases');
    const [evaluation] = await evaluations(student, result.id);
    expect(evaluation).toMatchObject({ verdict: 'WRONG_ANSWER' });
    expect(evaluation?.testcaseSnapshot ?? null).toBeNull();
    expect(evaluation?.judgeDetails ?? null).toBeNull();
  });

  test('bounded CPU workload exceeds the 1500 ms execution budget', async () => {
    const started = performance.now();
    const response = await api(student, 'POST', `${practice}/submit`, {
      language: 'PYTHON',
      sourceCode: 'import time\nend = time.monotonic() + 5\nwhile time.monotonic() < end:\n    pass',
    });
    const result = await payload<Submission>(
      response, 201, 'BUG: classroom SUBMIT through Vite must return 201 for a three-case time limit verdict',
    );
    expect(result.verdict).toBe('TIME_LIMIT_EXCEEDED');
    expect(performance.now() - started).toBeLessThan(35_000);
  });

  test('a bounded 320 MiB allocation exceeds the 256 MiB practice memory budget', async () => {
    const result = await submit('PYTHON', 'data = bytearray(320 * 1024 * 1024)\nprint(len(data))');
    expect(result.verdict).toBe('MEMORY_LIMIT_EXCEEDED');
  });

  test('sandbox escape probes confirm --network none blocks 8.8.8.8:53 and isolates container', async () => {
    const code = [
      'import os, socket',
      'names = {name for _, name in socket.if_nameindex()}',
      'escaped = False',
      'for host, port in [("8.8.8.8", 53), ("127.0.0.1", 8080)]:',
      '  try:',
      '    s = socket.create_connection((host, port), timeout=1.0)',
      '    s.close()',
      '    escaped = True',
      '  except OSError:',
      '    pass',
      'isolated = (names == {"lo"}) and (not escaped) and (not os.path.exists("/home/hien"))',
      'print("NETWORK_BLOCKED" if isolated else "ESCAPE_SUCCESS")',
    ].join('\n');
    const run = await payload<RunResult>(await api(student, 'POST', `${practice}/run`, {
      language: 'PYTHON', sourceCode: code,
    }), 200);
    expect(run.verdict).toBe('WRONG_ANSWER');
    expect(run.cases).toEqual([expect.objectContaining({ stdout: expect.stringMatching(/^NETWORK_BLOCKED\s*$/) })]);
    const submitted = await submit('PYTHON', code);
    expect(submitted).toMatchObject({ verdict: 'WRONG_ANSWER', testsPassed: 0, totalTests: testcases.length });
  });

  for (const language of ['PYTHON', 'JAVA'] as const) {
    test(`${language} SUBMIT is ACCEPTED in the classroom workspace and persisted`, async () => {
      const { page } = student;
      await page.goto(workspace);
      const res = await submitInUi(page, `${practice}/submit`, language);
      const submission = await payload<Submission>(res, 201);
      expect(submission).toMatchObject({ verdict: 'ACCEPTED', testsPassed: 3, totalTests: 3 });
      await expect(executionConsole(page).getByText('Practice completed', { exact: true })).toBeVisible();
      const persisted = await payload<Submission>(
        await api(student, 'GET', `${practice}/submissions/${submission.id}`), 200,
      );
      expect(persisted.verdict).toBe('ACCEPTED');
      const detail = await payload<{ completionStatus: string }>(await api(student, 'GET', practice), 200);
      expect(detail.completionStatus).toBe('COMPLETED');
    });
  }

  test('teacher rejudges an accepted classroom submission in the submission inspector', async () => {
    const submission = await submit('PYTHON', solutions.PYTHON);
    expect(submission.verdict).toBe('ACCEPTED');
    const original = await evaluations(teacher, submission.id);
    const { page } = teacher;
    await page.goto(`/teacher/classrooms/${classroomId}/practice/${practiceId}?tab=submissions&sub=${submission.id}`);
    const dialog = page.getByRole('dialog', { name: student.username, exact: true });
    await expect(dialog).toBeVisible({ timeout: 20_000 });
    const [rejudged] = await Promise.all([
      browserPost(page, `${practice}/submissions/${submission.id}/rejudge`),
      dialog.getByRole('button', { name: 'Rejudge submission' }).click(),
    ]);
    expect(await payload<Submission>(rejudged, 200)).toMatchObject({
      id: submission.id, verdict: 'ACCEPTED', testsPassed: 3, totalTests: 3,
    });
    await expect(dialog.getByText('Submission rejudged against current testcases.')).toBeVisible();
    const history = await evaluations(teacher, submission.id);
    expect(history).toHaveLength(original.length + 1);
    expect(history[0]).toMatchObject({ triggerType: 'REJUDGE', status: 'SUCCEEDED', verdict: 'ACCEPTED' });
    expect(history[0]?.sequenceNumber).toBeGreaterThan(original[0]?.sequenceNumber ?? 0);
  });
});

test('public QA practice runs samples in both languages and records only the official submission', async ({ browser, request }) => {
  test.setTimeout(180_000);
  requireDockerEnvironment();
  const student = await openActor(browser, 'STUDENT', 'public_judge');
  try {
    const candidates = await payload<History<Identified & { title: string; status: string }>>(
      await api(student, 'GET', `${problems}?q=${encodeURIComponent(`${qaPrefix}${titleTag}`)}`), 200,
    );
    let problem = candidates.items.find(item =>
      item.title.startsWith(`${qaPrefix}${titleTag}`) && item.status === 'PUBLISHED',
    );
    if (!problem) {
      const env = loadLiveQaEnv();
      if (!env.adminAvailable || !(env.adminUsername ?? env.adminEmail) || !env.adminPassword) {
        throw new Error(`Missing published public sum fixture ${qaPrefix}${titleTag} and adminAvailable=false`);
      }
      const adminAuth = await adminLogin(request, env);
      const createdTitle = buildQaIdentifier(titleTag);
      const createRes = await request.post(`${baseUrl}/api/v1/admin/problems`, {
        headers: { Authorization: `Bearer ${adminAuth.token}` },
        data: {
          title: createdTitle,
          statement,
          languages: ['JAVA', 'PYTHON'],
          testCases: testcases.map(tc => ({
            input: tc.input,
            expectedOutput: tc.expectedOutput,
            sample: tc.sample,
            allowDetails: tc.sample,
          })),
          limits: { compileSeconds: 10, runtimeMillis: 2000, outputBytes: 65536, memoryLimitMb: 256 },
          feedback: 'FULL_DETAILS',
          difficulty: 'EASY',
          tags: ['e2e_qa'],
          editorial: null,
          functionSpec: null,
        },
      });
      expect(createRes.headers()['x-algolearner-source']).toBe('backend');
      const problemId = await payload<string>(createRes, 201);
      recordCreatedQaEntity({ entityType: 'problem', identifier: createdTitle, id: problemId, tag: titleTag });
      const pubRes = await request.put(
        `${baseUrl}/api/v1/admin/problems/${problemId}/publication?status=PUBLISHED`,
        { headers: { Authorization: `Bearer ${adminAuth.token}` } },
      );
      expect(pubRes.headers()['x-algolearner-source']).toBe('backend');
      expect(pubRes.status()).toBe(200);
      problem = { id: problemId, title: createdTitle, status: 'PUBLISHED' };
    }
    const path = `${problems}/${problem.id}`;
    const detail = await payload<{
      statement: string; languages: Language[]; functionSpec: unknown;
      samples: { input: string; expectedOutput: string }[];
    }>(await api(student, 'GET', path), 200);
    expect(detail.statement).toBe(statement);
    expect(detail.languages).toEqual(expect.arrayContaining(['JAVA', 'PYTHON']));
    expect(detail.functionSpec ?? null).toBeNull();
    expect(detail.samples).toEqual([expect.objectContaining({ input: '2 3\n', expectedOutput: '5\n' })]);

    const { page } = student;
    const history = `${path}/submissions`;
    const before = await payload<History<{ submissionId: string }>>(await api(student, 'GET', history), 200);
    await page.goto(`/practice?scope=public&q=${encodeURIComponent(problem.title)}&selected=${problem.id}`);
    await page.getByRole('region', { name: `Featured problem: ${problem.title}` })
      .getByRole('link', { name: 'Start solving' }).click();
    await expect(page).toHaveURL(new RegExp(`/practice/problems/${problem.id}(?:[?#]|$)`));
    for (const language of ['PYTHON', 'JAVA'] as const) {
      await runInUi(page, path, language);
      const afterRun = await payload<History<{ submissionId: string }>>(await api(student, 'GET', history), 200);
      expect(afterRun.pagination.totalElements).toBe(before.pagination.totalElements);
    }
    for (let n = 3; n <= 5; n++) {
      const okRun = await api(student, 'POST', `${path}/run`, {
        language: 'PYTHON', source: solutions.PYTHON, requestKey: `qa-pub-run-${Date.now()}-${n}`, customInput: null,
      });
      expect(okRun.status()).toBe(200);
    }
    const rateLimited = await api(student, 'POST', `${path}/run`, {
      language: 'PYTHON', source: solutions.PYTHON, requestKey: `qa-pub-run-${Date.now()}-6`, customInput: null,
    });
    expect(rateLimited.status()).toBe(429);
    expect(await rateLimited.json()).toMatchObject({ errorCode: 'JUDGE_RUN_RATE_LIMIT' });

    const jobId = await payload<string>(await submitInUi(page, history, 'PYTHON'), 201);
    await expect.poll(async () => {
      const after = await payload<History<{ jobId: string; status: string }>>(await api(student, 'GET', history), 200);
      expect(after.pagination.totalElements).toBe(before.pagination.totalElements + 1);
      return after.items.find(item => item.jobId === jobId)?.status ?? null;
    }, {
      timeout: 45_000,
      message: 'BUG: Public practice tbl_judge_job must reach ACCEPTED via InProcessJudgeJobWorker',
    }).toBe('ACCEPTED');
  } finally {
    assertMonitor(student.monitor);
    await student.context.close();
  }
});

async function enroll(student: Actor, classroom: Classroom) {
  const joined = await payload<{ outcome: string; classroomId: string }>(
    await api(student, 'POST', `${classrooms}/join`, { classCode: classroom.classCode }), 200,
  );
  expect(joined).toMatchObject({ outcome: 'JOINED', classroomId: classroom.id });
}

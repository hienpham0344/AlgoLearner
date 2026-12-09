import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { get as httpGet } from 'node:http';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type APIRequestContext, type Page, type Response } from '@playwright/test';

process.env.NO_PROXY = process.env.NO_PROXY
  ? `${process.env.NO_PROXY},127.0.0.1,localhost`
  : '127.0.0.1,localhost';
process.env.no_proxy = process.env.NO_PROXY;

export const LIVE_QA_ENV_PATH =
  process.env.ALGOLEARN_LIVE_QA_ENV_PATH ||
  fileURLToPath(new URL('../../.qa/live-qa-env.json', import.meta.url));

export interface LiveQaEnv {
  runId: string;
  qaPrefix: string;
  frontendBaseUrl: string;
  backendBaseUrl: string;
  mailpitApiBaseUrl: string;
  mailpitSmtpHost: string;
  mailpitSmtpPort: number;
  judgeProvider: string;
  judgeDockerImageJava: string;
  judgeDockerImagePython: string;
  createdEntitiesLogPath: string;
  cleanupScriptPath: string;
  adminAvailable: boolean;
  adminCreatedByQa: boolean;
  existingAdminCount: number;
  adminEmail: string | null;
  adminUsername: string | null;
  adminPassword: string | null;
  reason?: string;
}

export interface CreatedQaEntityRecord {
  entityType: 'account' | 'classroom' | 'course' | 'problem' | 'assignment' | 'quiz' | 'lesson' | 'other';
  identifier: string;
  email?: string;
  username?: string;
  role?: 'STUDENT' | 'TEACHER' | 'ADMIN';
  tag?: string;
  id?: string;
  extra?: Record<string, unknown>;
  createdAt?: string;
}

export interface MailpitOtpOptions {
  timeoutMs?: number;
  pollIntervalMs?: number;
  minCreatedAfterMs?: number;
  afterMessageId?: string;
  excludeOtp?: string;
  subjectIncludes?: string;
}

export interface RecordedApiSourceViolation {
  url: string;
  method: string;
  status: number;
  sourceHeader: string | undefined;
}

export interface RecordedServerError {
  url: string;
  method: string;
  status: number;
  bodyPreview: string;
}

export interface MonitorFilterOptions {
  allow5xx?: (error: RecordedServerError) => boolean;
  allowPageError?: (message: string) => boolean;
}

export interface BackendAndErrorMonitor {
  readonly sourceViolations: RecordedApiSourceViolation[];
  readonly serverErrors: RecordedServerError[];
  readonly pageErrors: string[];
  assertBackendSourceOnly: () => void;
  assertNoServerOrPageErrors: (options?: MonitorFilterOptions) => void;
  clear: () => void;
  detach: () => void;
}

export interface RegisterAndVerifyOptions {
  role: 'STUDENT' | 'TEACHER';
  tag: string;
  password?: string;
  emailDomain?: string;
}

export interface RegisteredQaUser {
  email: string;
  username: string;
  password: string;
  role: 'STUDENT' | 'TEACHER';
  otp: string;
  accessToken: string | null;
  userId: string | null;
}

interface MailpitAddress {
  Address?: string;
  Name?: string;
}

interface MailpitMessageSummary {
  ID: string;
  Created?: string;
  Subject?: string;
  To?: MailpitAddress[];
}

interface MailpitListResponse {
  messages?: MailpitMessageSummary[];
}

interface MailpitMessageDetail {
  ID: string;
  Created?: string;
  Subject?: string;
  Text?: string;
  HTML?: string;
  To?: MailpitAddress[];
}

let registrationSequence = 0;

export function loadLiveQaEnv(envFilePath: string = LIVE_QA_ENV_PATH): LiveQaEnv {
  const raw = readFileSync(envFilePath, 'utf-8');
  const parsed = JSON.parse(raw) as LiveQaEnv;
  if (!parsed.qaPrefix || !parsed.qaPrefix.startsWith('e2e_qa_')) {
    throw new Error(`Invalid qaPrefix in ${envFilePath}: expected prefix starting with "e2e_qa_".`);
  }
  return parsed;
}

export function recordCreatedQaEntity(record: CreatedQaEntityRecord): void {
  const env = loadLiveQaEnv();
  mkdirSync(dirname(env.createdEntitiesLogPath), { recursive: true });
  const payload = {
    ...record,
    runId: env.runId,
    qaPrefix: env.qaPrefix,
    createdAt: record.createdAt ?? new Date().toISOString(),
  };
  appendFileSync(env.createdEntitiesLogPath, `${JSON.stringify(payload)}\n`, 'utf-8');
}

export function buildQaIdentifier(tag: string, maxLen = 48): string {
  const env = loadLiveQaEnv();
  registrationSequence += 1;
  const sanitizedTag = tag
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 18) || 'user';
  const uniqueSuffix = `${Date.now().toString(36).slice(-5)}${registrationSequence.toString(36)}`;
  const candidate = `${env.qaPrefix}${sanitizedTag}_${uniqueSuffix}`;
  return candidate.slice(0, maxLen);
}

function httpGetJsonDirect<T>(urlString: string, timeoutMs = 5_000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const parsedUrl = new URL(urlString);
    const req = httpGet(
      {
        hostname: parsedUrl.hostname,
        port: parsedUrl.port ? Number(parsedUrl.port) : 80,
        path: `${parsedUrl.pathname}${parsedUrl.search}`,
        agent: false,
        headers: { Accept: 'application/json' },
      },
      res => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf-8');
          if ((res.statusCode ?? 500) < 200 || (res.statusCode ?? 500) >= 300) {
            reject(new Error(`HTTP ${res.statusCode} from ${urlString}: ${text.slice(0, 200)}`));
            return;
          }
          try {
            resolve(JSON.parse(text) as T);
          } catch (err) {
            reject(new Error(`Invalid JSON from ${urlString}: ${(err as Error).message}`));
          }
        });
      },
    );
    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`Timeout after ${timeoutMs}ms requesting ${urlString}`));
    });
    req.on('error', reject);
  });
}

function extractSixDigitOtp(detail: MailpitMessageDetail): string | null {
  if (detail.Text) {
    const textMatch = detail.Text.match(/\b(\d{6})\b/);
    if (textMatch?.[1]) return textMatch[1];
  }
  if (detail.HTML) {
    const strippedHtml = detail.HTML
      .replace(/#[0-9a-fA-F]{6}\b/g, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ');
    const htmlMatch = strippedHtml.match(/\b(\d{6})\b/);
    if (htmlMatch?.[1]) return htmlMatch[1];
  }
  return null;
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export async function waitForMailpitOtp(email: string, options: MailpitOtpOptions = {}): Promise<string> {
  const env = loadLiveQaEnv();
  const normalizedTarget = email.trim().toLowerCase();
  const timeoutMs = options.timeoutMs ?? 25_000;
  const pollIntervalMs = options.pollIntervalMs ?? 500;
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const listUrl = `${env.mailpitApiBaseUrl}/messages?limit=50`;
    const list = await httpGetJsonDirect<MailpitListResponse>(listUrl);
    const summaries = [...(list.messages ?? [])].sort((a, b) => {
      const ta = a.Created ? Date.parse(a.Created) : 0;
      const tb = b.Created ? Date.parse(b.Created) : 0;
      return tb - ta;
    });

    for (const msg of summaries) {
      if (options.afterMessageId && msg.ID === options.afterMessageId) {
        break;
      }
      if (options.minCreatedAfterMs !== undefined && msg.Created) {
        const createdMs = Date.parse(msg.Created);
        if (!Number.isNaN(createdMs) && createdMs < options.minCreatedAfterMs) {
          continue;
        }
      }
      if (
        options.subjectIncludes &&
        !(msg.Subject ?? '').toLowerCase().includes(options.subjectIncludes.toLowerCase())
      ) {
        continue;
      }
      const matchesRecipient = (msg.To ?? []).some(
        recipient => (recipient.Address ?? '').trim().toLowerCase() === normalizedTarget,
      );
      if (!matchesRecipient) {
        continue;
      }

      const detail = await httpGetJsonDirect<MailpitMessageDetail>(
        `${env.mailpitApiBaseUrl}/message/${encodeURIComponent(msg.ID)}`,
      );
      const code = extractSixDigitOtp(detail);
      if (code && code !== options.excludeOtp) {
        return code;
      }
    }

    await sleep(pollIntervalMs);
  }

  throw new Error(`Timed out after ${timeoutMs}ms waiting for Mailpit 6-digit OTP for ${normalizedTarget}.`);
}

export function attachBackendAndErrorMonitor(
  page: Page,
  defaultFilter: MonitorFilterOptions = {},
): BackendAndErrorMonitor {
  const sourceViolations: RecordedApiSourceViolation[] = [];
  const serverErrors: RecordedServerError[] = [];
  const pageErrors: string[] = [];

  const onResponse = async (response: Response) => {
    let parsed: URL;
    try {
      parsed = new URL(response.url());
    } catch {
      return;
    }
    if (!parsed.pathname.startsWith('/api/')) {
      return;
    }

    const headers = response.headers();
    const sourceHeader = headers['x-algolearner-source'];
    if (parsed.origin === 'http://127.0.0.1:3000' && sourceHeader !== 'backend') {
      sourceViolations.push({
        url: response.url(),
        method: response.request().method(),
        status: response.status(),
        sourceHeader,
      });
      expect
        .soft(
          sourceHeader,
          `Expected x-algolearner-source: backend for ${response.request().method()} ${response.url()}`,
        )
        .toBe('backend');
    }

    if (response.status() >= 500) {
      let bodyPreview = '';
      try {
        bodyPreview = (await response.text()).slice(0, 300);
      } catch {
        bodyPreview = '<unavailable>';
      }
      serverErrors.push({
        url: response.url(),
        method: response.request().method(),
        status: response.status(),
        bodyPreview,
      });
    }
  };

  const onPageError = (error: Error) => {
    pageErrors.push(error.stack || error.message || String(error));
  };

  page.on('response', onResponse);
  page.on('pageerror', onPageError);

  return {
    sourceViolations,
    serverErrors,
    pageErrors,
    assertBackendSourceOnly: () => {
      expect(
        sourceViolations,
        `Detected non-backend /api/ responses (silent mock fallback forbidden): ${JSON.stringify(sourceViolations)}`,
      ).toEqual([]);
    },
    assertNoServerOrPageErrors: (overrideFilter: MonitorFilterOptions = {}) => {
      expect(
        sourceViolations,
        `Detected non-backend /api/ responses: ${JSON.stringify(sourceViolations)}`,
      ).toEqual([]);

      const allow5xx = overrideFilter.allow5xx ?? defaultFilter.allow5xx;
      const unexpected5xx = allow5xx ? serverErrors.filter(err => !allow5xx(err)) : serverErrors;
      expect(
        unexpected5xx,
        `Detected unexpected HTTP >= 500 responses: ${JSON.stringify(unexpected5xx)}`,
      ).toEqual([]);

      const allowPageError = overrideFilter.allowPageError ?? defaultFilter.allowPageError;
      const unexpectedPageErrors = allowPageError
        ? pageErrors.filter(msg => !allowPageError(msg))
        : pageErrors;
      expect(
        unexpectedPageErrors,
        `Detected uncaught browser pageerror(s): ${JSON.stringify(unexpectedPageErrors)}`,
      ).toEqual([]);
    },
    clear: () => {
      sourceViolations.length = 0;
      serverErrors.length = 0;
      pageErrors.length = 0;
    },
    detach: () => {
      page.off('response', onResponse);
      page.off('pageerror', onPageError);
    },
  };
}

function isPlaywrightPage(target: Page | APIRequestContext): target is Page {
  return typeof (target as Page).goto === 'function';
}

export async function registerAndVerifyUser(
  pageOrRequest: Page | APIRequestContext,
  options: RegisterAndVerifyOptions,
): Promise<RegisteredQaUser> {
  const env = loadLiveQaEnv();
  const username = buildQaIdentifier(`${options.role.toLowerCase()}_${options.tag}`);
  const domain = options.emailDomain ?? 'algolearner.local';
  const email = `${username}@${domain}`;
  const password = options.password ?? 'QaPass123!Aa';
  const beforeMs = Date.now() - 1_500;

  const account = { username, email, password, role: options.role };
  type Verification = Pick<RegisteredQaUser, 'otp' | 'accessToken' | 'userId'>;

  const verifyAndRecord = async (verify: () => Promise<Verification>): Promise<RegisteredQaUser> => {
    let result: Verification | undefined;
    try {
      result = await verify();
      return { ...account, ...result };
    } finally {
      recordCreatedQaEntity({
        entityType: 'account',
        identifier: username,
        username,
        email,
        role: options.role,
        tag: options.tag,
        id: result?.userId ?? undefined,
      });
    }
  };

  if (isPlaywrightPage(pageOrRequest)) {
    const page = pageOrRequest;
    await page.goto(`${env.frontendBaseUrl}/register`);

    const roleButtonName = options.role === 'TEACHER' ? 'Teacher' : 'Student';
    await page
      .getByRole('group', { name: /joining as/i })
      .getByRole('button', { name: roleButtonName, exact: true })
      .click();

    await page.getByLabel('Email address').fill(email);
    await page.getByLabel('Username').fill(username);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByLabel('Confirm password').fill(password);
    await page.getByLabel(/I agree to the Terms of Service/i).check();
    await page.getByLabel(/I accept the Privacy Policy/i).check();

    const registerRespPromise = page.waitForResponse(
      res => res.url().includes('/api/v1/auth/register') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Create account' }).click();
    const registerResp = await registerRespPromise;
    expect(registerResp.headers()['x-algolearner-source']).toBe('backend');
    expect(registerResp.status()).toBe(201);

    return verifyAndRecord(async () => {
      await expect(page).toHaveURL(/\/verify-otp\?/);

      const otp = await waitForMailpitOtp(email, { minCreatedAfterMs: beforeMs });
      for (const [idx, digit] of [...otp].entries()) {
        await page.getByLabel(`Digit ${idx + 1}`).fill(digit);
      }

      const verifyRespPromise = page.waitForResponse(
        res => res.url().includes('/api/v1/auth/verify-otp') && res.request().method() === 'POST',
      );
      await page.getByRole('button', { name: 'Verify code' }).click();
      const verifyResp = await verifyRespPromise;
      expect(verifyResp.headers()['x-algolearner-source']).toBe('backend');
      expect(verifyResp.status()).toBe(200);

      await expect(page).not.toHaveURL(/\/verify-otp/);

      const sessionState = await page.evaluate(() => {
        const token = localStorage.getItem('algolearner_token');
        const rawUser = localStorage.getItem('algolearner_user');
        let parsedId: string | null = null;
        if (rawUser) {
          try {
            const obj = JSON.parse(rawUser) as { id?: string };
            parsedId = obj.id ?? null;
          } catch {
            parsedId = null;
          }
        }
        return { token, userId: parsedId };
      });
      return { otp, accessToken: sessionState.token, userId: sessionState.userId };
    });
  }

  const registerResponse = await pageOrRequest.post(`${env.frontendBaseUrl}/api/v1/auth/register`, {
    data: {
      email,
      username,
      password,
      confirmPassword: password,
      role: options.role,
      termsAccepted: true,
      privacyAccepted: true,
    },
  });
  expect(registerResponse.headers()['x-algolearner-source']).toBe('backend');
  expect(registerResponse.status()).toBe(201);

  return verifyAndRecord(async () => {
    const otp = await waitForMailpitOtp(email, { minCreatedAfterMs: beforeMs });

    const verifyResponse = await pageOrRequest.post(`${env.frontendBaseUrl}/api/v1/auth/verify-otp`, {
      data: {
        email,
        code: otp,
        purpose: 'REGISTER',
      },
    });
    expect(verifyResponse.headers()['x-algolearner-source']).toBe('backend');
    expect(verifyResponse.status()).toBe(200);

    const verifyJson = (await verifyResponse.json()) as {
      data?: { token?: string; user?: { id?: string } };
    };
    const accessToken = verifyJson.data?.token ?? null;
    const userId = verifyJson.data?.user?.id ?? null;
    return { otp, accessToken, userId };
  });
}

export const ADVERSARIAL_CASES = {
  empty: '',
  whitespace: '   ',
  tabsAndNewlines: ' \t\n ',
  vague: ['a', 'test', '123', '...'] as const,
  vagueSingleChar: 'a',
  vagueWord: 'test',
  vagueDigits: '123',
  long5500: 'A'.repeat(5500),
  over72ByteUtf8Password: `Aa1${'🙂'.repeat(25)}`,
  weakPasswords: ['12345678', 'abcdefgh', 'Short1!', '        1a'] as const,
  malformedEmails: ['plainaddress', '@no-local.org', 'missing-domain@', 'two@@algolearner.local', 'space in@algolearner.local'] as const,
  xssPayloads: [
    '<script>window.__xssExecuted=true</script>',
    '<img src=x onerror="window.__xssExecuted=true">',
    '<svg onload="window.__xssExecuted=true">',
    'javascript:alert(1)',
  ] as const,
  sqliPayloads: [
    "' OR 1=1--",
    "'; DROP TABLE tbl_account;--",
    "' UNION SELECT NULL,NULL--",
    '%_\'"\\',
  ] as const,
  numbers: {
    negative: -1,
    deepNegative: -999_999,
    zero: 0,
    overflowInt32: 2_147_483_648,
    overflowSafeInteger: Number.MAX_SAFE_INTEGER,
    overflowBigString: '999999999999999999999999999999',
    floatValue: 12.34,
    nanString: 'NaN',
  },
} as const;

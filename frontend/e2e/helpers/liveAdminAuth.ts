import { createHmac } from 'node:crypto';
import fs from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { expect, type APIRequestContext, type APIResponse } from '@playwright/test';
import type { AuthResponseData } from '../../src/features/auth/types';
import { LIVE_QA_ENV_PATH, type LiveQaEnv } from './liveStackHelper';

type QaAdminEnv = LiveQaEnv & { adminTotpSecret?: string };
let lastTotpStep = -1;

export function totpStep(): number {
  return Math.floor(Date.now() / 30_000);
}

export function adminTotpSecret(env: QaAdminEnv): string | undefined {
  return process.env.LIVE_QA_ADMIN_TOTP_SECRET ?? env.adminTotpSecret;
}

export function rememberAdminTotpSecret(secret: string, usedStep = lastTotpStep): void {
  process.env.LIVE_QA_ADMIN_TOTP_SECRET = secret;
  lastTotpStep = usedStep;
  try {
    const raw = JSON.parse(fs.readFileSync(LIVE_QA_ENV_PATH, 'utf8')) as Record<string, unknown>;
    raw.adminTotpSecret = secret;
    fs.writeFileSync(LIVE_QA_ENV_PATH, `${JSON.stringify(raw, null, 2)}\n`, 'utf8');
  } catch { /* Non-fatal if scratch env file is read-only. */ }
}

export async function unusedAdminTotp(secret: string): Promise<string> {
  if (totpStep() <= lastTotpStep) {
    await delay((lastTotpStep + 1) * 30_000 - Date.now() + 100);
  }
  lastTotpStep = totpStep();
  return totp(secret, lastTotpStep);
}

function expectBackend(response: APIResponse): void {
  expect(response.headers()['x-algolearner-source'], response.url()).toBe('backend');
  expect(response.status(), response.url()).toBeLessThan(500);
}

async function apiData<T>(response: APIResponse): Promise<T> {
  expectBackend(response);
  expect(response.status(), response.url()).toBe(200);
  const body = (await response.json()) as { success: boolean; data: T };
  expect(body.success, response.url()).toBe(true);
  return body.data;
}

export function totp(secret: string, step = totpStep()): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const key: number[] = [];
  let value = 0;
  let bits = 0;
  for (const character of secret.trim().toUpperCase().replace(/=+$/, '')) {
    const index = alphabet.indexOf(character);
    if (index === -1) throw new Error('QA Admin TOTP seed must be Base32');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      key.push((value >>> bits) & 255);
    }
  }
  if (key.length === 0) throw new Error('QA Admin TOTP seed is empty');
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac('sha1', Uint8Array.from(key)).update(counter).digest();
  const offset = digest[digest.length - 1] & 15;
  return String((digest.readUInt32BE(offset) & 0x7fff_ffff) % 1_000_000).padStart(6, '0');
}

export async function adminLogin(
  request: APIRequestContext,
  env: LiveQaEnv,
): Promise<AuthResponseData> {
  const identity = env.adminUsername ?? env.adminEmail;
  const password = env.adminPassword;
  if (!identity?.startsWith(env.qaPrefix) || !password || !env.adminCreatedByQa) {
    throw new Error('Admin credentials must identify the dedicated account seeded for this QA run');
  }
  const response = await request.post(`${env.frontendBaseUrl}/api/v1/auth/login`, {
    data: { usernameOrEmail: identity, password, rememberMe: false },
  });
  expectBackend(response);
  if (response.status() === 200) {
    return apiData<AuthResponseData>(response);
  }
  expect(response.status()).toBe(403);
  expect(await response.json()).toMatchObject({ errorCode: 'MFA_REQUIRED' });

  const mfa = `${env.frontendBaseUrl}/api/v1/auth/admin/mfa`;
  const { challengeToken, enrollmentRequired } = await apiData<{
    challengeToken: string;
    enrollmentRequired: boolean;
  }>(
    await request.post(`${mfa}/challenge`, {
      data: { usernameOrEmail: identity, password, rememberMe: false },
    }),
  );
  const enrollment = enrollmentRequired
    ? await apiData<{ secret: string }>(
        await request.post(`${mfa}/enrollment`, { data: { challengeToken } }),
      )
    : undefined;
  const secret = enrollment?.secret ?? adminTotpSecret(env);
  if (!secret) throw new Error('MFA challenge requires the seeded QA Admin TOTP secret');
  const { authentication } = await apiData<{ authentication: AuthResponseData }>(
    await request.post(`${mfa}/verify`, {
      data: { challengeToken, code: await unusedAdminTotp(secret) },
    }),
  );
  rememberAdminTotpSecret(secret);
  return authentication;
}

import bcrypt from 'bcryptjs';
import batch1 from '../server/data/batch-1.json';
import batch2 from '../server/data/batch-2.json';
import batch3 from '../server/data/batch-3.json';
import batch4 from '../server/data/batch-4.json';
import batch5 from '../server/data/batch-5.json';

type OptionKey = 'A' | 'B' | 'C' | 'D';

interface McqOptions {
  A: string;
  B: string;
  C: string;
  D: string;
}

interface RawMcqItem {
  id: number;
  question: string;
  options: McqOptions;
  correctAnswer: OptionKey;
}

interface AssetBinding {
  fetch(request: Request): Promise<Response>;
}

interface WorkerEnv {
  ASSETS: AssetBinding;
  PORTAL_USERNAME?: string;
  PORTAL_PASSWORD?: string;
  PORTAL_PASSWORD_HASH?: string;
  SESSION_SECRET?: string;
}

interface TokenPayload {
  sub: string;
  jti: string;
  exp: number;
}

const VALID_OPTIONS: readonly OptionKey[] = ['A', 'B', 'C', 'D'];
const BCRYPT_HASH_PATTERN = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;
const BCRYPT_SALT_ROUNDS = 10;
const SESSION_TTL_SEC = 12 * 60 * 60;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 10;

const ALL_MCQS: RawMcqItem[] = [
  ...(batch1 as RawMcqItem[]),
  ...(batch2 as RawMcqItem[]),
  ...(batch3 as RawMcqItem[]),
  ...(batch4 as RawMcqItem[]),
  ...(batch5 as RawMcqItem[]),
].sort((a, b) => a.id - b.id);

const MCQ_BY_ID = new Map<number, RawMcqItem>(ALL_MCQS.map((q) => [q.id, q]));

const SANITIZED_MCQS = ALL_MCQS.map((item) => ({
  id: item.id,
  question: item.question,
  options: item.options,
}));

const revokedTokenIds = new Map<string, number>();
const failedLogins = new Map<string, { count: number; resetAt: number }>();

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

// Cache derived bcrypt hash per isolate so PORTAL_PASSWORD is only hashed once on cold start.
let cachedPasswordSource: string | null = null;
let cachedPasswordHash: string | null = null;

function isOptionKey(value: unknown): value is OptionKey {
  return typeof value === 'string' && (VALID_OPTIONS as readonly string[]).includes(value);
}

function isValidBcryptHash(value: unknown): value is string {
  return typeof value === 'string' && BCRYPT_HASH_PATTERN.test(value);
}

function getConfiguredUsername(env: WorkerEnv): string {
  const value = env.PORTAL_USERNAME?.trim();
  return value && value.length > 0 ? value : 'hamzakazmi';
}

function getConfiguredPasswordHash(env: WorkerEnv): string | null {
  const envHash = env.PORTAL_PASSWORD_HASH?.trim();
  if (isValidBcryptHash(envHash)) {
    return envHash;
  }

  const envPassword = env.PORTAL_PASSWORD;
  if (typeof envPassword === 'string' && envPassword.length > 0) {
    if (cachedPasswordSource !== envPassword || !cachedPasswordHash) {
      cachedPasswordHash = bcrypt.hashSync(envPassword, BCRYPT_SALT_ROUNDS);
      cachedPasswordSource = envPassword;
    }
    return cachedPasswordHash;
  }

  return null;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(input: string): Uint8Array | null {
  try {
    const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function constantTimeEqual(a: string, b: string): Promise<boolean> {
  const [digestA, digestB] = await Promise.all([
    crypto.subtle.digest('SHA-256', textEncoder.encode(a)),
    crypto.subtle.digest('SHA-256', textEncoder.encode(b)),
  ]);
  const bytesA = new Uint8Array(digestA);
  const bytesB = new Uint8Array(digestB);
  let diff = 0;
  for (let i = 0; i < bytesA.length; i += 1) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

async function getSigningKey(env: WorkerEnv, activeHash: string): Promise<CryptoKey> {
  const secretSeed =
    env.SESSION_SECRET && env.SESSION_SECRET.trim().length > 0
      ? env.SESSION_SECRET.trim()
      : `scfhs-lms:${activeHash}`;
  const rawKey = await crypto.subtle.digest('SHA-256', textEncoder.encode(secretSeed));
  return crypto.subtle.importKey(
    'raw',
    rawKey,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

async function signToken(env: WorkerEnv, activeHash: string, username: string): Promise<string> {
  const randomBytes = new Uint8Array(16);
  crypto.getRandomValues(randomBytes);
  const payload: TokenPayload = {
    sub: username,
    jti: base64UrlEncode(randomBytes),
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SEC,
  };
  const payloadEncoded = base64UrlEncode(textEncoder.encode(JSON.stringify(payload)));
  const key = await getSigningKey(env, activeHash);
  const sigBuffer = await crypto.subtle.sign('HMAC', key, textEncoder.encode(payloadEncoded));
  const signatureEncoded = base64UrlEncode(new Uint8Array(sigBuffer));
  return `${payloadEncoded}.${signatureEncoded}`;
}

async function verifyToken(
  env: WorkerEnv,
  activeHash: string,
  token: string | null
): Promise<TokenPayload | null> {
  if (!token) {
    return null;
  }
  const parts = token.split('.');
  if (parts.length !== 2) {
    return null;
  }
  const [payloadEncoded, signatureEncoded] = parts;
  const sigBytes = base64UrlDecode(signatureEncoded);
  if (!sigBytes) {
    return null;
  }

  const key = await getSigningKey(env, activeHash);
  const isValid = await crypto.subtle.verify(
    'HMAC',
    key,
    sigBytes.buffer as ArrayBuffer,
    textEncoder.encode(payloadEncoded)
  );
  if (!isValid) {
    return null;
  }

  const payloadBytes = base64UrlDecode(payloadEncoded);
  if (!payloadBytes) {
    return null;
  }

  try {
    const parsed = JSON.parse(textDecoder.decode(payloadBytes)) as Partial<TokenPayload>;
    if (
      typeof parsed.sub !== 'string' ||
      typeof parsed.jti !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (parsed.exp <= nowSec) {
      return null;
    }
    const revokedExp = revokedTokenIds.get(parsed.jti);
    if (revokedExp && revokedExp > nowSec) {
      return null;
    }
    return { sub: parsed.sub, jti: parsed.jti, exp: parsed.exp };
  } catch {
    return null;
  }
}

function extractBearer(request: Request): string | null {
  const header = request.headers.get('authorization');
  if (!header || !header.startsWith('Bearer ')) {
    return null;
  }
  const token = header.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

function apiJson(data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate, private',
    Pragma: 'no-cache',
    'X-Robots-Tag': 'noindex, nofollow, noarchive, nosnippet',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    ...extraHeaders,
  });
  return new Response(JSON.stringify(data), { status, headers });
}

function checkRateLimit(clientKey: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const entry = failedLogins.get(clientKey);
  if (!entry || entry.resetAt <= now) {
    if (entry) failedLogins.delete(clientKey);
    return { allowed: true, retryAfterSec: 0 };
  }
  if (entry.count >= MAX_FAILED_ATTEMPTS) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }
  return { allowed: true, retryAfterSec: 0 };
}

function recordFailure(clientKey: string): void {
  const now = Date.now();
  const entry = failedLogins.get(clientKey);
  if (!entry || entry.resetAt <= now) {
    failedLogins.set(clientKey, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return;
  }
  entry.count += 1;
}

function pruneRevokedTokens(): void {
  const nowSec = Math.floor(Date.now() / 1000);
  for (const [jti, exp] of revokedTokenIds.entries()) {
    if (exp <= nowSec) revokedTokenIds.delete(jti);
  }
}

async function handleApi(request: Request, url: URL, env: WorkerEnv): Promise<Response> {
  const pathname = url.pathname;
  const method = request.method.toUpperCase();

  if (pathname === '/api/auth/status' && method === 'GET') {
    const activeHash = getConfiguredPasswordHash(env);
    return apiJson({
      configured: activeHash !== null,
      username: getConfiguredUsername(env),
      setupSupported: false,
    });
  }

  if (pathname === '/api/auth/setup' && method === 'POST') {
    return apiJson(
      {
        error:
          'Configure PORTAL_PASSWORD or PORTAL_PASSWORD_HASH as a Secret in Cloudflare Workers Settings → Variables and Secrets.',
      },
      403
    );
  }

  if (pathname === '/api/auth/login' && method === 'POST') {
    const clientKey = request.headers.get('cf-connecting-ip') ?? 'unknown';
    const rate = checkRateLimit(clientKey);
    if (!rate.allowed) {
      return apiJson(
        {
          error: `Too many failed sign-in attempts. Please wait ${Math.ceil(rate.retryAfterSec / 60)} minute(s) and try again.`,
        },
        429,
        { 'Retry-After': String(rate.retryAfterSec) }
      );
    }

    const activeHash = getConfiguredPasswordHash(env);
    if (!activeHash) {
      return apiJson(
        {
          error:
            'Portal password is not configured in Cloudflare Workers yet. Add PORTAL_PASSWORD or PORTAL_PASSWORD_HASH as an encrypted Secret in Settings → Variables and Secrets.',
        },
        503
      );
    }

    let body: Record<string, unknown> | null = null;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return apiJson({ error: 'Invalid request payload.' }, 400);
    }

    const username = typeof body?.username === 'string' ? body.username : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!username.trim() || !password) {
      return apiJson({ error: 'Please enter both username and password.' }, 400);
    }

    const expectedUser = getConfiguredUsername(env);
    const userOk = await constantTimeEqual(
      username.trim().toLowerCase(),
      expectedUser.toLowerCase()
    );
    const passOk = await bcrypt.compare(password, activeHash);

    if (!userOk || !passOk) {
      recordFailure(clientKey);
      return apiJson({ error: 'Invalid username or password.' }, 401);
    }

    failedLogins.delete(clientKey);
    const token = await signToken(env, activeHash, expectedUser);
    return apiJson({
      token,
      user: { username: expectedUser },
    });
  }

  if (pathname === '/api/auth/logout' && method === 'POST') {
    pruneRevokedTokens();
    const activeHash = getConfiguredPasswordHash(env);
    const token = extractBearer(request);
    if (activeHash && token) {
      const payload = await verifyToken(env, activeHash, token);
      if (payload) {
        revokedTokenIds.set(payload.jti, payload.exp);
      }
    }
    return apiJson({ ok: true });
  }

  // Protected routes below require a valid signed session token.
  const activeHash = getConfiguredPasswordHash(env);
  if (!activeHash) {
    return apiJson({ error: 'Authentication service is not configured.' }, 503);
  }

  const session = await verifyToken(env, activeHash, extractBearer(request));
  if (!session) {
    return apiJson({ error: 'Authentication required.' }, 401);
  }

  if (pathname === '/api/auth/me' && method === 'GET') {
    return apiJson({ user: { username: session.sub } });
  }

  if (pathname === '/api/mcqs' && method === 'GET') {
    return apiJson({
      total: SANITIZED_MCQS.length,
      questions: SANITIZED_MCQS,
      // Always start fresh from zero on every new login session.
      feedbackById: {},
    });
  }

  const answerMatch = /^\/api\/mcqs\/(\d+)\/answer$/.exec(pathname);
  if (answerMatch && method === 'POST') {
    const questionId = Number(answerMatch[1]);
    if (!Number.isInteger(questionId) || questionId < 1) {
      return apiJson({ error: 'Invalid question identifier.' }, 400);
    }

    let body: Record<string, unknown> | null = null;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return apiJson({ error: 'Invalid request payload.' }, 400);
    }

    const selectedAnswer = body?.selectedAnswer;
    if (!isOptionKey(selectedAnswer)) {
      return apiJson({ error: 'Please select a valid option (A, B, C, or D).' }, 400);
    }

    const question = MCQ_BY_ID.get(questionId);
    if (!question) {
      return apiJson({ error: 'Question not found.' }, 404);
    }

    return apiJson({
      id: question.id,
      selectedAnswer,
      selectedText: question.options[selectedAnswer],
      correctAnswer: question.correctAnswer,
      correctText: question.options[question.correctAnswer],
      isCorrect: selectedAnswer === question.correctAnswer,
    });
  }

  return apiJson({ error: 'Endpoint not found.' }, 404);
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      return handleApi(request, url, env);
    }
    return env.ASSETS.fetch(request);
  },
};

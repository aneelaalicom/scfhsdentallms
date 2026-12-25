import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

interface StoredAuthRecord {
  username: string;
  passwordHash: string;
  updatedAt: string;
}

interface SessionRecord {
  username: string;
  createdAt: number;
  expiresAt: number;
}

interface RateLimitEntry {
  failures: number;
  resetAt: number;
}

const AUTH_FILE_PATH = path.resolve(process.cwd(), '.portal-auth.json');
const BCRYPT_SALT_ROUNDS = 12;
const BCRYPT_HASH_PATTERN = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 10;

// Dummy bcrypt hash used to equalize comparison timing on invalid/unconfigured logins.
const DUMMY_BCRYPT_HASH = bcrypt.hashSync(crypto.randomBytes(24).toString('hex'), BCRYPT_SALT_ROUNDS);

const sessions = new Map<string, SessionRecord>();
const loginFailures = new Map<string, RateLimitEntry>();

let configuredEnvBcryptHash: string | null = null;
let envHashInitialized = false;

function isValidBcryptHash(value: unknown): value is string {
  return typeof value === 'string' && BCRYPT_HASH_PATTERN.test(value);
}

function getConfiguredUsername(): string {
  const envUser = process.env.PORTAL_USERNAME?.trim();
  return envUser && envUser.length > 0 ? envUser : 'hamzakazmi';
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_SALT_ROUNDS);
}

export async function verifyPasswordHash(password: string, storedHash: string): Promise<boolean> {
  if (!isValidBcryptHash(storedHash)) {
    return false;
  }
  try {
    return await bcrypt.compare(password, storedHash);
  } catch {
    return false;
  }
}

function safeEqualStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function initializeEnvPasswordHash(): void {
  if (envHashInitialized) {
    return;
  }
  envHashInitialized = true;

  const envHash = process.env.PORTAL_PASSWORD_HASH?.trim();
  if (isValidBcryptHash(envHash)) {
    configuredEnvBcryptHash = envHash;
    // Drop plain-text password env var if both were provided.
    if (process.env.PORTAL_PASSWORD) {
      delete process.env.PORTAL_PASSWORD;
    }
    return;
  }

  const envPassword = process.env.PORTAL_PASSWORD;
  if (typeof envPassword === 'string' && envPassword.length > 0) {
    configuredEnvBcryptHash = bcrypt.hashSync(envPassword, BCRYPT_SALT_ROUNDS);
    // Keep only the generated bcrypt hash in memory; discard plain-text password.
    delete process.env.PORTAL_PASSWORD;
  }
}

function readStoredAuthRecord(): StoredAuthRecord | null {
  if (!fs.existsSync(AUTH_FILE_PATH)) {
    return null;
  }
  try {
    const raw = fs.readFileSync(AUTH_FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredAuthRecord>;
    if (
      typeof parsed.username === 'string' &&
      isValidBcryptHash(parsed.passwordHash)
    ) {
      return {
        username: parsed.username,
        passwordHash: parsed.passwordHash,
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

function getEffectivePasswordHash(): string | null {
  initializeEnvPasswordHash();
  // Environment credentials always take precedence over any claimed first-run hash.
  if (configuredEnvBcryptHash) {
    return configuredEnvBcryptHash;
  }

  const stored = readStoredAuthRecord();
  return stored ? stored.passwordHash : null;
}

// Immediately derive and discard any plain-text env password at module boot.
initializeEnvPasswordHash();

export function getAuthStatus(): { configured: boolean; username: string } {
  return {
    configured: getEffectivePasswordHash() !== null,
    username: getConfiguredUsername(),
  };
}

export async function claimInitialPassword(
  usernameInput: string,
  passwordInput: string
): Promise<{ ok: true; username: string } | { ok: false; status: number; message: string }> {
  if (getEffectivePasswordHash() !== null) {
    return {
      ok: false,
      status: 409,
      message: 'Portal password is already configured.',
    };
  }

  const expectedUsername = getConfiguredUsername();
  if (!safeEqualStrings(usernameInput.trim().toLowerCase(), expectedUsername.toLowerCase())) {
    return {
      ok: false,
      status: 400,
      message: 'Username does not match the authorized portal account.',
    };
  }

  if (passwordInput.length < 8 || passwordInput.length > 72) {
    return {
      ok: false,
      status: 400,
      message: 'Password must be between 8 and 72 characters.',
    };
  }

  const passwordHash = await hashPassword(passwordInput);
  const record: StoredAuthRecord = {
    username: expectedUsername,
    passwordHash,
    updatedAt: new Date().toISOString(),
  };

  try {
    // Atomic exclusive create prevents race conditions during first-run claim.
    const fd = fs.openSync(AUTH_FILE_PATH, 'wx', 0o600);
    fs.writeFileSync(fd, JSON.stringify(record, null, 2), 'utf8');
    fs.closeSync(fd);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'EEXIST') {
      return {
        ok: false,
        status: 409,
        message: 'Portal password is already configured.',
      };
    }
    return {
      ok: false,
      status: 500,
      message: 'Unable to save authentication configuration.',
    };
  }

  return { ok: true, username: expectedUsername };
}

export function checkRateLimit(clientKey: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const entry = loginFailures.get(clientKey);
  if (!entry || entry.resetAt <= now) {
    if (entry) {
      loginFailures.delete(clientKey);
    }
    return { allowed: true, retryAfterSec: 0 };
  }
  if (entry.failures >= MAX_FAILED_ATTEMPTS) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordFailedLogin(clientKey: string): void {
  const now = Date.now();
  const entry = loginFailures.get(clientKey);
  if (!entry || entry.resetAt <= now) {
    loginFailures.set(clientKey, { failures: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return;
  }
  entry.failures += 1;
}

export function clearFailedLogins(clientKey: string): void {
  loginFailures.delete(clientKey);
}

export async function verifyCredentials(
  usernameInput: string,
  passwordInput: string
): Promise<{
  valid: boolean;
  configured: boolean;
  username: string;
}> {
  const expectedUsername = getConfiguredUsername();
  const activeHash = getEffectivePasswordHash();
  if (!activeHash) {
    await verifyPasswordHash(passwordInput, DUMMY_BCRYPT_HASH);
    return { valid: false, configured: false, username: expectedUsername };
  }

  const userMatches = safeEqualStrings(
    usernameInput.trim().toLowerCase(),
    expectedUsername.toLowerCase()
  );
  // Always run bcrypt.compare to maintain consistent response timing.
  const passwordMatches = await verifyPasswordHash(passwordInput, activeHash);

  return {
    valid: userMatches && passwordMatches,
    configured: true,
    username: expectedUsername,
  };
}

export function createSession(username: string): string {
  cleanupExpiredSessions();
  const token = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  sessions.set(token, {
    username,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  });
  return token;
}

export function getSession(token: string | undefined | null): SessionRecord | null {
  if (!token || token.length < 16) {
    return null;
  }
  const record = sessions.get(token);
  if (!record) {
    return null;
  }
  if (record.expiresAt <= Date.now()) {
    sessions.delete(token);
    return null;
  }
  return record;
}

export function invalidateSession(token: string | undefined | null): void {
  if (token) {
    sessions.delete(token);
  }
}

export function cleanupExpiredSessions(): void {
  const now = Date.now();
  for (const [token, record] of sessions.entries()) {
    if (record.expiresAt <= now) {
      sessions.delete(token);
    }
  }
  for (const [key, entry] of loginFailures.entries()) {
    if (entry.resetAt <= now) {
      loginFailures.delete(key);
    }
  }
}

import fs from 'node:fs';
import path from 'node:path';
import type { OptionKey } from './mcqStore.ts';
import { isOptionKey } from './mcqStore.ts';

type ProgressMap = Record<string, Record<string, OptionKey>>;

const PROGRESS_FILE_PATH = path.resolve(process.cwd(), '.portal-progress.json');

let memoryStore: ProgressMap | null = null;

function loadStore(): ProgressMap {
  if (memoryStore !== null) {
    return memoryStore;
  }
  if (!fs.existsSync(PROGRESS_FILE_PATH)) {
    memoryStore = {};
    return memoryStore;
  }
  try {
    const raw = fs.readFileSync(PROGRESS_FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      memoryStore = {};
      return memoryStore;
    }
    const clean: ProgressMap = {};
    for (const [user, entries] of Object.entries(parsed as Record<string, unknown>)) {
      if (!entries || typeof entries !== 'object' || Array.isArray(entries)) {
        continue;
      }
      const userMap: Record<string, OptionKey> = {};
      for (const [qid, choice] of Object.entries(entries as Record<string, unknown>)) {
        if (/^\d+$/.test(qid) && isOptionKey(choice)) {
          userMap[qid] = choice;
        }
      }
      clean[user] = userMap;
    }
    memoryStore = clean;
    return memoryStore;
  } catch {
    memoryStore = {};
    return memoryStore;
  }
}

function persistStore(): void {
  if (!memoryStore) {
    return;
  }
  const tmpPath = `${PROGRESS_FILE_PATH}.tmp`;
  try {
    fs.writeFileSync(tmpPath, JSON.stringify(memoryStore), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpPath, PROGRESS_FILE_PATH);
  } catch {
    // Non-fatal: keep in-memory state if disk write fails in read-only environments.
  }
}

export function getUserAnswers(username: string): Record<number, OptionKey> {
  const store = loadStore();
  const key = username.toLowerCase();
  const userMap = store[key] ?? {};
  const result: Record<number, OptionKey> = {};
  for (const [qid, choice] of Object.entries(userMap)) {
    const id = Number(qid);
    if (Number.isInteger(id) && id > 0) {
      result[id] = choice;
    }
  }
  return result;
}

export function saveUserAnswer(username: string, questionId: number, choice: OptionKey): void {
  const store = loadStore();
  const key = username.toLowerCase();
  if (!store[key]) {
    store[key] = {};
  }
  store[key][String(questionId)] = choice;
  persistStore();
}

export function clearUserAnswers(username: string): void {
  const store = loadStore();
  const key = username.toLowerCase();
  if (store[key]) {
    delete store[key];
    persistStore();
  }
}

import fs from 'node:fs';
import path from 'node:path';

export type OptionKey = 'A' | 'B' | 'C' | 'D';

export interface McqOptions {
  A: string;
  B: string;
  C: string;
  D: string;
}

export interface RawMcqItem {
  id: number;
  question: string;
  options: McqOptions;
  correctAnswer: OptionKey;
}

export interface SanitizedMcqItem {
  id: number;
  question: string;
  options: McqOptions;
}

export interface McqValidationReport {
  totalLoaded: number;
  validCount: number;
  issues: string[];
}

const VALID_OPTION_KEYS: readonly OptionKey[] = ['A', 'B', 'C', 'D'];

const DATA_DIR = path.resolve(process.cwd(), 'server', 'data');

let cachedQuestions: RawMcqItem[] = [];
let cachedById = new Map<number, RawMcqItem>();
let lastReport: McqValidationReport = { totalLoaded: 0, validCount: 0, issues: [] };

export function isOptionKey(value: unknown): value is OptionKey {
  return typeof value === 'string' && (VALID_OPTION_KEYS as readonly string[]).includes(value);
}

function validateItem(raw: unknown, sourceLabel: string, index: number): RawMcqItem | null {
  if (!raw || typeof raw !== 'object') {
    lastReport.issues.push(`${sourceLabel}[${index}]: item is not an object`);
    return null;
  }

  const record = raw as Record<string, unknown>;
  const id = record.id;
  if (typeof id !== 'number' || !Number.isInteger(id) || id < 1) {
    lastReport.issues.push(`${sourceLabel}[${index}]: invalid id`);
    return null;
  }

  const question = record.question;
  if (typeof question !== 'string' || question.trim().length === 0) {
    lastReport.issues.push(`${sourceLabel} (id ${id}): missing question text`);
    return null;
  }

  const opts = record.options;
  if (!opts || typeof opts !== 'object') {
    lastReport.issues.push(`${sourceLabel} (id ${id}): missing options object`);
    return null;
  }

  const optsRecord = opts as Record<string, unknown>;
  for (const key of VALID_OPTION_KEYS) {
    if (typeof optsRecord[key] !== 'string' || (optsRecord[key] as string).trim().length === 0) {
      lastReport.issues.push(`${sourceLabel} (id ${id}): missing option ${key}`);
      return null;
    }
  }

  const correctAnswer = record.correctAnswer;
  if (!isOptionKey(correctAnswer)) {
    lastReport.issues.push(`${sourceLabel} (id ${id}): correctAnswer must be A, B, C, or D`);
    return null;
  }

  return {
    id,
    question: question.trim(),
    options: {
      A: (optsRecord.A as string).trim(),
      B: (optsRecord.B as string).trim(),
      C: (optsRecord.C as string).trim(),
      D: (optsRecord.D as string).trim(),
    },
    correctAnswer,
  };
}

export function loadMcqBank(): McqValidationReport {
  lastReport = { totalLoaded: 0, validCount: 0, issues: [] };
  const loaded: RawMcqItem[] = [];
  const seenIds = new Set<number>();

  if (!fs.existsSync(DATA_DIR)) {
    lastReport.issues.push(`MCQ data directory not found: ${DATA_DIR}`);
    cachedQuestions = [];
    cachedById = new Map();
    return lastReport;
  }

  const files = fs
    .readdirSync(DATA_DIR)
    .filter((file) => file.endsWith('.json'))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  for (const file of files) {
    const resolved = path.resolve(DATA_DIR, file);
    if (!resolved.startsWith(DATA_DIR + path.sep)) {
      continue;
    }

    let parsed: unknown;
    try {
      const content = fs.readFileSync(resolved, 'utf8');
      parsed = JSON.parse(content);
    } catch {
      lastReport.issues.push(`${file}: invalid JSON format`);
      continue;
    }

    if (!Array.isArray(parsed)) {
      lastReport.issues.push(`${file}: expected top-level JSON array`);
      continue;
    }

    lastReport.totalLoaded += parsed.length;
    parsed.forEach((entry, idx) => {
      const valid = validateItem(entry, file, idx);
      if (!valid) {
        return;
      }
      if (seenIds.has(valid.id)) {
        lastReport.issues.push(`${file} (id ${valid.id}): duplicate question id`);
        return;
      }
      seenIds.add(valid.id);
      loaded.push(valid);
    });
  }

  loaded.sort((a, b) => a.id - b.id);
  cachedQuestions = loaded;
  cachedById = new Map(loaded.map((item) => [item.id, item]));
  lastReport.validCount = loaded.length;

  return lastReport;
}

export function getSanitizedQuestions(): SanitizedMcqItem[] {
  return cachedQuestions.map((item) => ({
    id: item.id,
    question: item.question,
    options: {
      A: item.options.A,
      B: item.options.B,
      C: item.options.C,
      D: item.options.D,
    },
  }));
}

export function getQuestionCount(): number {
  return cachedQuestions.length;
}

export function getQuestionById(id: number): RawMcqItem | undefined {
  return cachedById.get(id);
}

export function getValidationReport(): McqValidationReport {
  return lastReport;
}

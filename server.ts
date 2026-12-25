import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  checkRateLimit,
  claimInitialPassword,
  clearFailedLogins,
  createSession,
  getAuthStatus,
  getSession,
  invalidateSession,
  recordFailedLogin,
  verifyCredentials,
} from './server/authStore.ts';
import {
  getQuestionById,
  getQuestionCount,
  getSanitizedQuestions,
  isOptionKey,
  loadMcqBank,
} from './server/mcqStore.ts';
import type { OptionKey } from './server/mcqStore.ts';
import { clearUserAnswers, getUserAnswers, saveUserAnswer } from './server/progressStore.ts';

interface AuthenticatedRequest extends Request {
  sessionToken?: string;
  sessionUser?: string;
}

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const report = loadMcqBank();
if (report.issues.length > 0) {
  console.warn(`[MCQ Bank] Loaded ${report.validCount}/${report.totalLoaded} with ${report.issues.length} issue(s):`, report.issues.slice(0, 10));
} else {
  console.info(`[MCQ Bank] Validated ${report.validCount} MCQs ready for authenticated delivery.`);
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(express.json({ limit: '16kb' }));

// Global baseline security headers (intentionally omitting X-Frame-Options for embedded preview).
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

// Prevent search indexing and browser caching of any API route.
app.use('/api', (_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  next();
});

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return null;
  }
  const token = header.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  const session = getSession(token);
  if (!session || !token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  req.sessionToken = token;
  req.sessionUser = session.username;
  next();
}

function getClientKey(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress ?? 'unknown';
}

interface AnswerFeedback {
  id: number;
  selectedAnswer: OptionKey;
  selectedText: string;
  correctAnswer: OptionKey;
  correctText: string;
  isCorrect: boolean;
}

function buildFeedback(questionId: number, selectedAnswer: OptionKey): AnswerFeedback | null {
  const question = getQuestionById(questionId);
  if (!question) {
    return null;
  }
  return {
    id: question.id,
    selectedAnswer,
    selectedText: question.options[selectedAnswer],
    correctAnswer: question.correctAnswer,
    correctText: question.options[question.correctAnswer],
    isCorrect: selectedAnswer === question.correctAnswer,
  };
}

// --- Authentication routes ---

app.get('/api/auth/status', (_req: Request, res: Response) => {
  res.json(getAuthStatus());
});

app.post('/api/auth/setup', async (req: Request, res: Response) => {
  const body = req.body as Record<string, unknown> | undefined;
  const username = typeof body?.username === 'string' ? body.username : '';
  const password = typeof body?.password === 'string' ? body.password : '';

  if (!username.trim() || !password) {
    res.status(400).json({ error: 'Username and password are required.' });
    return;
  }

  const result = await claimInitialPassword(username, password);
  if (!result.ok) {
    res.status(result.status).json({ error: result.message });
    return;
  }

  clearUserAnswers(result.username);
  const token = createSession(result.username);
  res.status(201).json({
    token,
    user: { username: result.username },
  });
});

app.post('/api/auth/login', async (req: Request, res: Response) => {
  const clientKey = getClientKey(req);
  const rate = checkRateLimit(clientKey);
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSec));
    res.status(429).json({
      error: `Too many failed sign-in attempts. Please wait ${Math.ceil(rate.retryAfterSec / 60)} minute(s) and try again.`,
    });
    return;
  }

  const body = req.body as Record<string, unknown> | undefined;
  const username = typeof body?.username === 'string' ? body.username : '';
  const password = typeof body?.password === 'string' ? body.password : '';

  if (!username.trim() || !password) {
    res.status(400).json({ error: 'Please enter both username and password.' });
    return;
  }

  const verification = await verifyCredentials(username, password);
  if (!verification.configured) {
    res.status(409).json({
      error: 'Portal password has not been configured yet. Complete initial setup first.',
      needsSetup: true,
    });
    return;
  }

  if (!verification.valid) {
    recordFailedLogin(clientKey);
    res.status(401).json({ error: 'Invalid username or password.' });
    return;
  }

  clearFailedLogins(clientKey);
  clearUserAnswers(verification.username);
  const token = createSession(verification.username);
  res.json({
    token,
    user: { username: verification.username },
  });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  res.json({ user: { username: req.sessionUser } });
});

app.post('/api/auth/logout', (req: Request, res: Response) => {
  const token = extractBearerToken(req);
  invalidateSession(token);
  res.json({ ok: true });
});

// --- Protected MCQ routes (answer keys NEVER leave the server before submission) ---

app.get('/api/mcqs', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const username = req.sessionUser ?? '';
  const questions = getSanitizedQuestions();
  const savedAnswers = getUserAnswers(username);

  // Only send feedback for questions the user has actually answered.
  const feedbackById: Record<number, AnswerFeedback> = {};
  for (const [idStr, choice] of Object.entries(savedAnswers)) {
    const id = Number(idStr);
    const fb = buildFeedback(id, choice);
    if (fb) {
      feedbackById[id] = fb;
    }
  }

  res.json({
    total: getQuestionCount(),
    questions,
    feedbackById,
  });
});

app.post('/api/mcqs/:id/answer', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const rawId = Number(req.params.id);
  if (!Number.isInteger(rawId) || rawId < 1) {
    res.status(400).json({ error: 'Invalid question identifier.' });
    return;
  }

  const body = req.body as Record<string, unknown> | undefined;
  const selectedAnswer = body?.selectedAnswer;
  if (!isOptionKey(selectedAnswer)) {
    res.status(400).json({ error: 'Please select a valid option (A, B, C, or D).' });
    return;
  }

  const question = getQuestionById(rawId);
  if (!question) {
    res.status(404).json({ error: 'Question not found.' });
    return;
  }

  const username = req.sessionUser ?? '';
  saveUserAnswer(username, rawId, selectedAnswer);

  const feedback = buildFeedback(rawId, selectedAnswer);
  if (!feedback) {
    res.status(404).json({ error: 'Question not found.' });
    return;
  }

  res.json(feedback);
});

// Return JSON 404 for unknown API paths (never fall through to SPA HTML).
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'Endpoint not found.' });
});

async function startServer(): Promise<void> {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.method !== 'GET' || req.path.startsWith('/api')) {
        next();
        return;
      }
      const indexPath = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
        return;
      }
      res.status(404).send('Build output not found. Run npm run build first.');
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.info(`[SCFHS LMS] Server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[SCFHS LMS] Failed to start server:', err);
  process.exit(1);
});

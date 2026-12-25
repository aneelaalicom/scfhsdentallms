import type {
  AnswerFeedback,
  AuthSessionResponse,
  AuthStatusResponse,
  McqListResponse,
  OptionKey,
} from '../types/mcq';

export class ApiError extends Error {
  status: number;
  needsSetup?: boolean;

  constructor(message: string, status: number, needsSetup?: boolean) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.needsSetup = needsSetup;
  }
}

async function parseError(res: Response): Promise<ApiError> {
  let message = 'Request failed. Please try again.';
  let needsSetup: boolean | undefined;
  try {
    const text = await res.text();
    if (text) {
      const data = JSON.parse(text) as { error?: string; needsSetup?: boolean };
      if (typeof data.error === 'string' && data.error.trim().length > 0) {
        message = data.error;
      }
      if (typeof data.needsSetup === 'boolean') {
        needsSetup = data.needsSetup;
      }
    } else if (res.status === 404 || res.status === 405) {
      message = `Authentication server is unavailable on this deployment (HTTP ${res.status}).`;
    }
  } catch {
    if (res.status === 404 || res.status === 405) {
      message = `Authentication server is unavailable on this deployment (HTTP ${res.status}).`;
    }
  }
  return new ApiError(message, res.status, needsSetup);
}

export async function fetchAuthStatus(): Promise<AuthStatusResponse> {
  const res = await fetch('/api/auth/status', {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw await parseError(res);
  }
  return (await res.json()) as AuthStatusResponse;
}

export async function setupInitialPassword(
  username: string,
  password: string
): Promise<AuthSessionResponse> {
  const res = await fetch('/api/auth/setup', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) {
    throw await parseError(res);
  }
  return (await res.json()) as AuthSessionResponse;
}

export async function loginRequest(
  username: string,
  password: string
): Promise<AuthSessionResponse> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) {
    throw await parseError(res);
  }
  return (await res.json()) as AuthSessionResponse;
}

export async function logoutRequest(token: string): Promise<void> {
  await fetch('/api/auth/logout', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    },
  });
}

export async function fetchMcqBank(token: string): Promise<McqListResponse> {
  const res = await fetch('/api/mcqs', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    throw await parseError(res);
  }
  return (await res.json()) as McqListResponse;
}

export async function submitMcqAnswer(
  token: string,
  questionId: number,
  selectedAnswer: OptionKey
): Promise<AnswerFeedback> {
  const res = await fetch(`/api/mcqs/${questionId}/answer`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    },
    body: JSON.stringify({ selectedAnswer }),
  });
  if (!res.ok) {
    throw await parseError(res);
  }
  return (await res.json()) as AnswerFeedback;
}

export type OptionKey = 'A' | 'B' | 'C' | 'D';

export interface McqOptions {
  A: string;
  B: string;
  C: string;
  D: string;
}

export interface McqQuestion {
  id: number;
  question: string;
  options: McqOptions;
}

export interface AnswerFeedback {
  id: number;
  selectedAnswer: OptionKey;
  selectedText: string;
  correctAnswer: OptionKey;
  correctText: string;
  isCorrect: boolean;
}

export interface AuthStatusResponse {
  configured: boolean;
  username: string;
  setupSupported?: boolean;
}

export interface AuthSessionResponse {
  token: string;
  user: {
    username: string;
  };
}

export interface McqListResponse {
  total: number;
  questions: McqQuestion[];
  feedbackById: Record<number, AnswerFeedback>;
}

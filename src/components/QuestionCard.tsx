import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import type { AnswerFeedback, McqQuestion, OptionKey } from '../types/mcq';

const OPTION_KEYS: readonly OptionKey[] = ['A', 'B', 'C', 'D'];

interface QuestionCardProps {
  question: McqQuestion;
  questionNumber: number;
  totalQuestions: number;
  feedback?: AnswerFeedback;
  isSubmitting: boolean;
  pendingOption?: OptionKey | null;
  submitError?: string | null;
  onSelectOption: (option: OptionKey) => void;
}

function formatQuestionNumber(num: number): string {
  return num < 10 ? `0${num}` : String(num);
}

export function QuestionCard({
  question,
  questionNumber,
  totalQuestions,
  feedback,
  isSubmitting,
  pendingOption,
  submitError,
  onSelectOption,
}: QuestionCardProps) {
  const selectedKey = pendingOption ?? feedback?.selectedAnswer ?? null;

  return (
    <article
      className="bg-white rounded-2xl border border-[#E5E7EB] shadow-[0_2px_10px_rgba(15,23,42,0.03)] p-5 sm:p-8"
      aria-labelledby={`question-heading-${question.id}`}
    >
      <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#E5E7EB]">
        <p className="text-xs sm:text-[13px] font-semibold tracking-wider text-[#0875A8] tabular-nums uppercase">
          Question {formatQuestionNumber(questionNumber)}
        </p>
        <p className="text-xs sm:text-[13px] text-[#6B7280] tabular-nums whitespace-nowrap">
          {questionNumber} of {totalQuestions}
        </p>
      </div>

      <fieldset className="mt-6" disabled={false}>
        <legend
          id={`question-heading-${question.id}`}
          className="text-[17px] sm:text-[19px] font-semibold text-[#333B40] leading-relaxed mb-6 w-full"
        >
          {question.question}
        </legend>

        <div className="space-y-3" role="radiogroup" aria-label={`Answer options for question ${questionNumber}`}>
          {OPTION_KEYS.map((key) => {
            const optionText = question.options[key];
            const isSelected = selectedKey === key;
            const isConfirmedCorrect = Boolean(feedback && feedback.correctAnswer === key);
            const isConfirmedWrongSelection = Boolean(
              feedback && feedback.selectedAnswer === key && !feedback.isCorrect
            );
            const isPendingThis = isSubmitting && pendingOption === key;

            let containerClass =
              'border-[#E5E7EB] bg-white hover:border-[#0875A8]/60 hover:bg-[#F7FAFC]';
            let radioRingClass = 'border-[#9CA3AF] bg-white';
            let radioDotClass = '';
            let letterClass = 'text-[#333B40]';
            let textClass = 'text-[#333B40]';

            if (isConfirmedCorrect && !isSubmitting) {
              containerClass = 'border-[#10B981] bg-[#ECFDF5]';
              radioRingClass = 'border-[#10B981] bg-[#10B981]';
              radioDotClass = 'bg-white';
              letterClass = 'text-[#047857]';
              textClass = 'text-[#064E3B] font-medium';
            } else if (isConfirmedWrongSelection && !isSubmitting) {
              containerClass = 'border-[#DC2626]/70 bg-[#FEF2F2]';
              radioRingClass = 'border-[#DC2626] bg-[#DC2626]';
              radioDotClass = 'bg-white';
              letterClass = 'text-[#B91C1C]';
              textClass = 'text-[#7F1D1D] font-medium';
            } else if (isSelected) {
              containerClass = 'border-[#0875A8] bg-[#EEF6FA]';
              radioRingClass = 'border-[#0875A8] bg-[#0875A8]';
              radioDotClass = 'bg-white';
              letterClass = 'text-[#0875A8]';
            }

            return (
              <label
                key={key}
                className={`group flex items-start gap-3.5 w-full min-h-[52px] rounded-xl border px-4 py-3.5 cursor-pointer transition-colors duration-150 focus-within:ring-2 focus-within:ring-[#0875A8]/35 focus-within:ring-offset-1 ${containerClass}`}
              >
                <input
                  type="radio"
                  name={`question-${question.id}`}
                  value={key}
                  checked={isSelected}
                  onChange={() => onSelectOption(key)}
                  className="sr-only"
                />

                <span
                  aria-hidden="true"
                  className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${radioRingClass}`}
                >
                  {isSelected || (isConfirmedCorrect && !isSubmitting) ? (
                    <span className={`h-2 w-2 rounded-full ${radioDotClass}`} />
                  ) : null}
                </span>

                <span className={`flex-1 text-[15px] sm:text-[16px] leading-snug ${textClass}`}>
                  <span className={`font-semibold mr-2 ${letterClass}`}>{key}.</span>
                  {optionText}
                </span>

                <span className="shrink-0 mt-0.5 flex items-center">
                  {isPendingThis ? (
                    <Loader2 className="h-5 w-5 animate-spin text-[#0875A8]" aria-hidden="true" />
                  ) : isConfirmedCorrect && !isSubmitting ? (
                    <CheckCircle2
                      className="h-5 w-5 text-[#10B981]"
                      aria-label="Correct answer"
                    />
                  ) : isConfirmedWrongSelection && !isSubmitting ? (
                    <XCircle
                      className="h-5 w-5 text-[#DC2626]"
                      aria-label="Incorrect selection"
                    />
                  ) : null}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {submitError && (
        <div
          role="alert"
          className="mt-5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]"
        >
          {submitError}
        </div>
      )}

      {feedback && (
        <div
          role="status"
          aria-live="polite"
          className={`mt-6 rounded-xl border px-4 py-3.5 sm:px-5 transition-colors duration-150 ${
            feedback.isCorrect
              ? 'border-[#10B981]/50 bg-[#ECFDF5]'
              : 'border-[#E5E7EB] bg-[#F7FAFC]'
          }`}
        >
          {feedback.isCorrect ? (
            <p className="flex items-center gap-2 text-[14px] sm:text-[15px] font-semibold text-[#047857]">
              <CheckCircle2 className="h-4.5 w-4.5 text-[#10B981] shrink-0" aria-hidden="true" />
              <span>Answer is correct</span>
            </p>
          ) : (
            <p className="text-[14px] sm:text-[15px] leading-snug text-[#333B40]">
              <span className="font-semibold">Correct Answer:</span>{' '}
              <span className="font-medium text-[#047857]">
                {feedback.correctAnswer}. {feedback.correctText}
              </span>
            </p>
          )}
        </div>
      )}
    </article>
  );
}

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { AnswerFeedback, McqQuestion } from '../types/mcq';

interface QuestionNavigatorProps {
  questions: McqQuestion[];
  currentIndex: number;
  feedbackById: Record<number, AnswerFeedback>;
  onSelectIndex: (index: number) => void;
  onCloseMobile?: () => void;
}

const RANGE_SIZE = 100;

export function QuestionNavigator({
  questions,
  currentIndex,
  feedbackById,
  onSelectIndex,
  onCloseMobile,
}: QuestionNavigatorProps) {
  const total = questions.length;
  const rangeCount = Math.max(1, Math.ceil(total / RANGE_SIZE));
  const [activeRange, setActiveRange] = useState(() => Math.floor(currentIndex / RANGE_SIZE));

  useEffect(() => {
    setActiveRange(Math.floor(currentIndex / RANGE_SIZE));
  }, [currentIndex]);

  const answeredCount = Object.keys(feedbackById).length;
  const progressPercent = total > 0 ? Math.round((answeredCount / total) * 100) : 0;

  const start = activeRange * RANGE_SIZE;
  const end = Math.min(total, start + RANGE_SIZE);
  const visibleSlice = questions.slice(start, end);

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between gap-2 pb-4 border-b border-[#E5E7EB]">
        <div>
          <h2 className="text-[15px] font-semibold text-[#333B40]">Question Navigator</h2>
          <p className="mt-0.5 text-xs text-[#6B7280] tabular-nums">
            {answeredCount} of {total} answered
          </p>
        </div>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close question navigator"
            className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-[#6B7280] hover:text-[#333B40] hover:bg-[#F7FAFC] transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="mt-3.5">
        <div
          className="h-1.5 w-full rounded-full bg-[#E5E7EB] overflow-hidden"
          role="progressbar"
          aria-valuenow={answeredCount}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-label="Exam progress"
        >
          <div
            className="h-full bg-[#10B981] transition-all duration-200 rounded-full"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      {rangeCount > 1 && (
        <div
          className="mt-4 flex flex-wrap gap-1.5"
          role="tablist"
          aria-label="Question range"
        >
          {Array.from({ length: rangeCount }, (_, idx) => {
            const rangeStart = idx * RANGE_SIZE + 1;
            const rangeEnd = Math.min(total, (idx + 1) * RANGE_SIZE);
            const isActive = activeRange === idx;
            return (
              <button
                key={idx}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveRange(idx)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap tabular-nums cursor-pointer ${
                  isActive
                    ? 'bg-[#0875A8] text-white'
                    : 'bg-[#F7FAFC] text-[#333B40] hover:bg-[#E5E7EB]/70'
                }`}
              >
                {rangeStart}–{rangeEnd}
              </button>
            );
          })}
        </div>
      )}

      <div className="mt-4 grid grid-cols-5 sm:grid-cols-10 lg:grid-cols-5 gap-1.5 overflow-y-auto pr-0.5 flex-1 max-h-[380px] lg:max-h-[calc(100vh-300px)]">
        {visibleSlice.map((item, offset) => {
          const index = start + offset;
          const isCurrent = index === currentIndex;
          const fb = feedbackById[item.id];
          const isAnswered = Boolean(fb);

          let buttonClass = 'bg-white border-[#E5E7EB] text-[#333B40] hover:border-[#0875A8]';
          let stateLabel = 'Unanswered';

          if (isCurrent) {
            buttonClass = 'bg-[#0875A8] border-[#0875A8] text-white font-semibold';
            stateLabel = isAnswered ? 'Current, answered' : 'Current';
          } else if (isAnswered) {
            if (fb.isCorrect) {
              buttonClass =
                'bg-[#ECFDF5] border-[#10B981]/60 text-[#047857] font-medium hover:border-[#10B981]';
              stateLabel = 'Answered correctly';
            } else {
              buttonClass =
                'bg-[#FEF2F2] border-[#DC2626]/50 text-[#B91C1C] font-medium hover:border-[#DC2626]';
              stateLabel = 'Answered';
            }
          }

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectIndex(index);
                onCloseMobile?.();
              }}
              aria-current={isCurrent ? 'step' : undefined}
              aria-label={`Question ${index + 1}, ${stateLabel}`}
              className={`h-9 rounded-lg border text-xs tabular-nums transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0875A8] cursor-pointer ${buttonClass}`}
            >
              {index + 1}
            </button>
          );
        })}
      </div>

      <div className="mt-4 pt-3.5 border-t border-[#E5E7EB] flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-[#6B7280]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#0875A8]" aria-hidden="true" />
          Current
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#ECFDF5] border border-[#10B981]/70" aria-hidden="true" />
          Correct
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#FEF2F2] border border-[#DC2626]/60" aria-hidden="true" />
          Incorrect
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-white border border-[#E5E7EB]" aria-hidden="true" />
          Unanswered
        </span>
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Grid2x2,
  Loader2,
  LogOut,
  RefreshCw,
} from 'lucide-react';
import { ApiError, fetchMcqBank, submitMcqAnswer } from '../services/api';
import type { AnswerFeedback, McqQuestion, OptionKey } from '../types/mcq';
import { PortalLogos } from './PortalLogos';
import { QuestionCard } from './QuestionCard';
import { QuestionNavigator } from './QuestionNavigator';

interface McqExamPageProps {
  token: string;
  username: string;
  onLogout: () => void;
  onUnauthorized: () => void;
}

export function McqExamPage({
  token,
  username,
  onLogout,
  onUnauthorized,
}: McqExamPageProps) {
  const [questions, setQuestions] = useState<McqQuestion[]>([]);
  const [feedbackById, setFeedbackById] = useState<Record<number, AnswerFeedback>>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submittingId, setSubmittingId] = useState<number | null>(null);
  const [pendingOption, setPendingOption] = useState<OptionKey | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Mark authenticated exam view as noindex to keep private content out of search engines.
  useEffect(() => {
    const robotsMeta = document.createElement('meta');
    robotsMeta.name = 'robots';
    robotsMeta.content = 'noindex, nofollow, noarchive, nosnippet';
    document.head.appendChild(robotsMeta);
    return () => {
      document.head.removeChild(robotsMeta);
    };
  }, []);

  // Reasonable browser-side content deterrents (paired with authenticated backend delivery).
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && ['c', 'x', 's', 'p', 'u'].includes(key)) {
        event.preventDefault();
      }
    }

    function handleBeforePrint(event: Event) {
      event.preventDefault();
    }

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('beforeprint', handleBeforePrint);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('beforeprint', handleBeforePrint);
    };
  }, []);

  async function loadQuestions() {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await fetchMcqBank(token);
      setQuestions(data.questions);
      setFeedbackById(data.feedbackById);
      setCurrentIndex(0);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setLoadError(
        err instanceof Error ? err.message : 'Unable to load examination questions.'
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadQuestions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const currentQuestion = questions[currentIndex];
  const totalQuestions = questions.length;
  const answeredCount = Object.keys(feedbackById).length;
  const progressPercent =
    totalQuestions > 0 ? Math.round((answeredCount / totalQuestions) * 100) : 0;

  async function handleSelectOption(option: OptionKey) {
    if (!currentQuestion) {
      return;
    }

    setSubmitError(null);
    setSubmittingId(currentQuestion.id);
    setPendingOption(option);

    try {
      const feedback = await submitMcqAnswer(token, currentQuestion.id, option);
      setFeedbackById((prev) => ({
        ...prev,
        [currentQuestion.id]: feedback,
      }));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setSubmitError(
        err instanceof Error ? err.message : 'Unable to verify selection. Please try again.'
      );
    } finally {
      setSubmittingId(null);
      setPendingOption(null);
    }
  }

  function goToIndex(nextIndex: number) {
    if (nextIndex < 0 || nextIndex >= totalQuestions) {
      return;
    }
    setSubmitError(null);
    setCurrentIndex(nextIndex);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <>
      <div className="print-blocked-notice">
        <div>
          <h1 className="text-xl font-semibold text-[#333B40]">Printing Disabled</h1>
          <p className="mt-2 text-sm text-[#6B7280]">
            This private learning portal does not permit printing examination content.
          </p>
        </div>
      </div>

      <div
        className="protected-mcq-view protected-content min-h-screen flex flex-col bg-[#F7FAFC]"
        onContextMenu={(e) => e.preventDefault()}
        onCopy={(e) => e.preventDefault()}
        onCut={(e) => e.preventDefault()}
        onDragStart={(e) => e.preventDefault()}
      >
        <header className="sticky top-0 z-30 bg-white border-b border-[#E5E7EB]">
          <div className="max-w-[1220px] mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-[76px] flex items-center justify-between gap-3 sm:gap-4">
            <div className="flex items-center gap-3 sm:gap-4 min-w-0">
              <PortalLogos size="sm" />
              <div className="hidden sm:block min-w-0 pl-3.5 border-l border-[#E5E7EB]">
                <h1 className="text-[15px] md:text-[16px] font-extrabold tracking-[-0.02em] text-[#0875A8] truncate leading-tight">
                  Saudi Commission for Health Specialties
                </h1>
                <p className="text-[12px] md:text-[13px] text-[#333B40] font-semibold truncate leading-tight mt-0.5">
                  Dental Assistant LMS Portal
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <span className="hidden md:inline text-xs text-[#6B7280] whitespace-nowrap">
                {username}
              </span>
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center justify-center gap-2 h-10 px-3.5 sm:px-4 rounded-xl border border-[#E5E7EB] bg-white text-[13px] font-medium text-[#333B40] hover:border-[#0875A8] hover:text-[#0875A8] transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0875A8] cursor-pointer"
              >
                <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Logout</span>
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 max-w-[1220px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {loading ? (
            <div className="min-h-[55vh] flex flex-col items-center justify-center text-center">
              <Loader2 className="h-7 w-7 animate-spin text-[#0875A8]" aria-hidden="true" />
              <p className="mt-3 text-sm font-medium text-[#333B40]">
                Loading practice examination…
              </p>
            </div>
          ) : loadError ? (
            <div className="max-w-lg mx-auto mt-12 bg-white rounded-2xl border border-[#E5E7EB] p-8 text-center">
              <AlertCircle className="h-8 w-8 text-[#DC2626] mx-auto" aria-hidden="true" />
              <h2 className="mt-3 text-lg font-semibold text-[#333B40]">
                Could Not Load Questions
              </h2>
              <p className="mt-1.5 text-sm text-[#6B7280]">{loadError}</p>
              <button
                type="button"
                onClick={() => void loadQuestions()}
                className="mt-6 inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-[#0875A8] text-sm font-semibold text-white hover:bg-[#065E87] transition-colors cursor-pointer"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Retry
              </button>
            </div>
          ) : totalQuestions === 0 ? (
            <div className="max-w-lg mx-auto mt-12 bg-white rounded-2xl border border-[#E5E7EB] p-8 text-center">
              <h2 className="text-lg font-semibold text-[#333B40]">No Questions Available</h2>
              <p className="mt-1.5 text-sm text-[#6B7280]">
                The question bank currently contains no items.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_280px] gap-6 items-start">
              <div className="min-w-0">
                <div className="mb-4 flex items-center justify-between gap-4">
                  <div className="min-w-0 flex-1 max-w-md">
                    <div className="flex items-center justify-between text-xs text-[#6B7280] mb-1.5 tabular-nums">
                      <span>{answeredCount} of {totalQuestions} answered</span>
                      <span>{progressPercent}%</span>
                    </div>
                    <div
                      className="h-1.5 w-full rounded-full bg-[#E5E7EB] overflow-hidden"
                      aria-hidden="true"
                    >
                      <div
                        className="h-full bg-[#0875A8] transition-all duration-200 rounded-full"
                        style={{ width: `${progressPercent}%` }}
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setMobileNavOpen(true)}
                    className="lg:hidden inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl border border-[#E5E7EB] bg-white text-[13px] font-medium text-[#333B40] hover:border-[#0875A8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Grid2x2 className="h-4 w-4 text-[#0875A8]" aria-hidden="true" />
                    <span>Questions</span>
                  </button>
                </div>

                {currentQuestion && (
                  <QuestionCard
                    question={currentQuestion}
                    questionNumber={currentIndex + 1}
                    totalQuestions={totalQuestions}
                    feedback={feedbackById[currentQuestion.id]}
                    isSubmitting={submittingId === currentQuestion.id}
                    pendingOption={submittingId === currentQuestion.id ? pendingOption : null}
                    submitError={submitError}
                    onSelectOption={(opt) => void handleSelectOption(opt)}
                  />
                )}

                <nav
                  aria-label="Question navigation"
                  className="mt-5 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => goToIndex(currentIndex - 1)}
                    disabled={currentIndex === 0}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 sm:px-5 rounded-xl border border-[#E5E7EB] bg-white text-sm font-medium text-[#333B40] hover:border-[#0875A8] hover:text-[#0875A8] disabled:opacity-45 disabled:pointer-events-none transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0875A8] cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="hidden sm:inline">Previous Question</span>
                    <span className="sm:hidden">Previous</span>
                  </button>

                  <span className="text-xs sm:text-sm font-medium text-[#6B7280] tabular-nums whitespace-nowrap">
                    {currentIndex + 1} of {totalQuestions}
                  </span>

                  <button
                    type="button"
                    onClick={() => goToIndex(currentIndex + 1)}
                    disabled={currentIndex >= totalQuestions - 1}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 sm:px-5 rounded-xl bg-[#0875A8] text-sm font-semibold text-white hover:bg-[#065E87] disabled:opacity-45 disabled:pointer-events-none transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0875A8] focus-visible:ring-offset-2 cursor-pointer"
                  >
                    <span className="hidden sm:inline">Next Question</span>
                    <span className="sm:hidden">Next</span>
                    <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </button>
                </nav>
              </div>

              <aside
                aria-label="Question navigator"
                className="hidden lg:block sticky top-24 bg-white rounded-2xl border border-[#E5E7EB] shadow-[0_2px_10px_rgba(15,23,42,0.03)] p-5"
              >
                <QuestionNavigator
                  questions={questions}
                  currentIndex={currentIndex}
                  feedbackById={feedbackById}
                  onSelectIndex={goToIndex}
                />
              </aside>
            </div>
          )}
        </main>

        {mobileNavOpen && (
          <div
            className="fixed inset-0 z-50 lg:hidden flex items-end sm:items-center justify-center bg-[#0F172A]/40 p-0 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Question navigator"
            onClick={() => setMobileNavOpen(false)}
          >
            <div
              className="w-full sm:max-w-lg max-h-[82vh] bg-white rounded-t-2xl sm:rounded-2xl border border-[#E5E7EB] p-5 flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <QuestionNavigator
                questions={questions}
                currentIndex={currentIndex}
                feedbackById={feedbackById}
                onSelectIndex={goToIndex}
                onCloseMobile={() => setMobileNavOpen(false)}
              />
            </div>
          </div>
        )}
      </div>
    </>
  );
}

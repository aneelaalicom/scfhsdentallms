import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { AlertCircle, Eye, EyeOff, Loader2, Lock, User } from 'lucide-react';
import {
  ApiError,
  fetchAuthStatus,
  loginRequest,
  setupInitialPassword,
} from '../services/api';
import { PortalLogos } from './PortalLogos';

interface LoginPageProps {
  onAuthenticated: (token: string, username: string) => void;
}

export function LoginPage({ onAuthenticated }: LoginPageProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSetupMode, setIsSetupMode] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchAuthStatus()
      .then((status) => {
        if (!active) {
          return;
        }
        if (!status.configured && status.setupSupported !== false) {
          setIsSetupMode(true);
          setUsername(status.username);
        }
      })
      .catch(() => {
        // Default to standard login view if status check is temporarily unreachable.
      })
      .finally(() => {
        if (active) {
          setCheckingStatus(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const trimmedUser = username.trim();
    if (!trimmedUser) {
      setError('Please enter your username.');
      return;
    }

    if (!password) {
      setError('Please enter your password.');
      return;
    }

    if (isSetupMode) {
      if (password.length < 8) {
        setError('Password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const session = isSetupMode
        ? await setupInitialPassword(trimmedUser, password)
        : await loginRequest(trimmedUser, password);
      onAuthenticated(session.token, session.user.username);
    } catch (err) {
      if (err instanceof ApiError && err.needsSetup) {
        setIsSetupMode(true);
        setPassword('');
        setConfirmPassword('');
      }
      setError(
        err instanceof Error ? err.message : 'Unable to sign in. Please check your credentials.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen w-full bg-[#F3F7FA] flex flex-col items-center justify-center px-4 py-8 sm:px-6 sm:py-12">
      <div className="w-full max-w-[540px]">
        <section
          aria-labelledby="portal-title"
          className="bg-white rounded-2xl border border-[#E2E8F0] shadow-[0_18px_50px_rgba(8,117,168,0.10)] overflow-hidden"
        >
          <div className="bg-white px-6 py-6 sm:px-10 sm:py-7 flex items-center justify-center border-b border-[#E5E7EB]">
            <PortalLogos size="lg" className="max-w-full" />
          </div>

          <div className="bg-[#0875A8] px-6 py-6 sm:px-10 sm:py-7 text-center border-b-4 border-[#10B981]">
            <h1
              id="portal-title"
              className="text-[23px] sm:text-[29px] font-extrabold tracking-[-0.03em] text-white leading-[1.15] text-balance"
            >
              Saudi Commission for Health Specialties
            </h1>
            <p className="mt-2.5 text-[15px] sm:text-[17px] font-bold tracking-[0.015em] text-[#ECFDF5]">
              Dental Assistant LMS Portal
            </p>
          </div>

          <div className="px-6 py-7 sm:px-10 sm:py-8">
          {checkingStatus ? (
            <div className="flex items-center justify-center py-10 text-[#64748B]">
              <Loader2 className="h-5 w-5 animate-spin mr-2.5 text-[#0875A8]" aria-hidden="true" />
              <span className="text-sm">Loading sign-in…</span>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="space-y-5">
              {isSetupMode && (
                <p className="text-xs sm:text-[13px] text-[#333B40] bg-[#EEF6FA] border border-[#0875A8]/20 rounded-xl px-3.5 py-2.5 text-center leading-relaxed">
                  First-time setup: create the password for{' '}
                  <strong className="font-semibold text-[#0875A8]">{username || 'hamzakazmi'}</strong>.
                </p>
              )}

              <div>
                <label
                  htmlFor="username"
                  className="block text-[13px] font-medium text-[#333B40] mb-1.5"
                >
                  Username
                </label>
                <div className="relative">
                  <User
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-[18px] w-[18px] text-[#6B7280]"
                    aria-hidden="true"
                  />
                  <input
                    id="username"
                    name="username"
                    type="text"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    required
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="Enter username"
                    className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-[#E5E7EB] bg-white text-[15px] text-[#333B40] placeholder:text-[#9CA3AF] transition-colors focus:outline-none focus:border-[#0875A8] focus-visible:ring-2 focus-visible:ring-[#0875A8]/25"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="password"
                  className="block text-[13px] font-medium text-[#333B40] mb-1.5"
                >
                  {isSetupMode ? 'Create Password' : 'Password'}
                </label>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-[18px] w-[18px] text-[#6B7280]"
                    aria-hidden="true"
                  />
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={isSetupMode ? 'new-password' : 'current-password'}
                    required
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder={isSetupMode ? 'Minimum 8 characters' : 'Enter password'}
                    className="w-full h-11 pl-10 pr-11 rounded-xl border border-[#E5E7EB] bg-white text-[15px] text-[#333B40] placeholder:text-[#9CA3AF] transition-colors focus:outline-none focus:border-[#0875A8] focus-visible:ring-2 focus-visible:ring-[#0875A8]/25"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 h-9 w-9 inline-flex items-center justify-center rounded-lg text-[#6B7280] hover:text-[#333B40] hover:bg-[#F7FAFC] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0875A8]"
                  >
                    {showPassword ? (
                      <EyeOff className="h-[18px] w-[18px]" aria-hidden="true" />
                    ) : (
                      <Eye className="h-[18px] w-[18px]" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {isSetupMode && (
                <div>
                  <label
                    htmlFor="confirm-password"
                    className="block text-[13px] font-medium text-[#333B40] mb-1.5"
                  >
                    Confirm Password
                  </label>
                  <div className="relative">
                    <Lock
                      className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-[18px] w-[18px] text-[#6B7280]"
                      aria-hidden="true"
                    />
                    <input
                      id="confirm-password"
                      name="confirmPassword"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        if (error) setError(null);
                      }}
                      placeholder="Re-enter password"
                      className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-[#E5E7EB] bg-white text-[15px] text-[#333B40] placeholder:text-[#9CA3AF] transition-colors focus:outline-none focus:border-[#0875A8] focus-visible:ring-2 focus-visible:ring-[#0875A8]/25"
                    />
                  </div>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-[13px] text-[#991B1B]"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[#DC2626]" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-11 inline-flex items-center justify-center rounded-xl bg-[#0875A8] px-5 text-[15px] font-semibold text-white transition-colors hover:bg-[#065E87] disabled:opacity-70 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0875A8] focus-visible:ring-offset-2 whitespace-nowrap cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin mr-2" aria-hidden="true" />
                    {isSetupMode ? 'Saving & Signing In…' : 'Signing In…'}
                  </>
                ) : isSetupMode ? (
                  'Save Password & Enter'
                ) : (
                  'Login'
                )}
              </button>
            </form>
          )}
          </div>
        </section>

        <footer className="mt-5 text-center text-xs font-medium text-[#64748B]">
          Private Learning Portal
        </footer>
      </div>
    </main>
  );
}

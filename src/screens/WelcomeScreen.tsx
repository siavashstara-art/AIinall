import React, { useState } from 'react';
import { ArrowRight, Lock, Mail, ShieldCheck, User } from 'lucide-react';
import {
  SUPPORTED_LOCALES,
  type CopyDictionary,
} from '../i18n/translations';
import { ApiClientError, apiClient } from '../lib/apiClient';
import type { HealthDto, Locale, PublicUserDto } from '../types/tavana';
import { BrandMark } from '../components/design-system/BrandMark';
import { Button } from '../components/design-system/Button';
import { NoticeBanner } from '../components/design-system/NoticeBanner';
import { SegmentedControl } from '../components/design-system/SegmentedControl';
import { Surface } from '../components/design-system/Surface';
import { OfflineBanner } from '../components/layout/OfflineBanner';
import { PWAInstallControl } from '../components/layout/PWAInstallControl';

interface WelcomeScreenProps {
  locale: Locale;
  onChangeLocale: (locale: Locale) => void;
  t: CopyDictionary;
  health: HealthDto | null;
  sessionExpired: boolean;
  onAuthSuccess: (result: { user: PublicUserDto; sessionToken: string }) => void;
}

type AuthMode = 'login' | 'register';

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  locale,
  onChangeLocale,
  t,
  health,
  sessionExpired,
  onAuthSuccess,
}) => {
  const [mode, setMode] = useState<AuthMode>('register');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMessage(null);

    const trimmedEmail = email.trim();
    const trimmedName = displayName.trim();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMessage(t.welcome.validationEmail);
      return;
    }
    if (password.length < 10) {
      setErrorMessage(t.welcome.validationPassword);
      return;
    }
    if (mode === 'register' && trimmedName.length < 2) {
      setErrorMessage(t.welcome.validationName);
      return;
    }

    setIsSubmitting(true);
    try {
      const result =
        mode === 'register'
          ? await apiClient.register({
              email: trimmedEmail,
              password,
              displayName: trimmedName,
              locale,
            })
          : await apiClient.login({
              email: trimmedEmail,
              password,
            });
      onAuthSuccess({ user: result.user, sessionToken: result.sessionToken });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorMessage(err.payload.message);
      } else if (err instanceof Error) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Authentication failed');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#070B14] text-[#F1F5FD] flex flex-col">
      <header className="border-b border-white/[0.07] bg-[#080E1B]/85 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-8">
          <BrandMark subtitle={t.brandSubtitle} />
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="flex flex-wrap items-center gap-1 rounded-xl border border-white/[0.08] bg-[#0D1528] p-1"
              role="group"
              aria-label="Language"
            >
              {SUPPORTED_LOCALES.map((loc) => (
                <button
                  key={loc.code}
                  type="button"
                  onClick={() => onChangeLocale(loc.code)}
                  className={`min-h-[34px] rounded-lg px-2.5 text-xs font-medium transition-colors cursor-pointer ${
                    locale === loc.code
                      ? 'bg-[#7C5CFF] text-white'
                      : 'text-[#8B9BBF] hover:text-white'
                  }`}
                >
                  {loc.nativeLabel}
                </button>
              ))}
            </div>
            <PWAInstallControl t={t} compact />
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
        <div className="space-y-4 mb-6">
          {sessionExpired && (
            <NoticeBanner title={t.nav.welcome} body={t.sessionExpiredBanner} tone="caution" />
          )}
          {health && !health.storage.authoritative && (
            <NoticeBanner
              title={t.memoryStorageNoticeTitle}
              body={t.memoryStorageNoticeBody}
              tone="caution"
            />
          )}
        </div>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
          {/* Editorial Product Identity */}
          <section className="lg:col-span-7 space-y-6 lg:pt-4">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#2DD4BF]">
              {t.welcome.eyebrow}
            </p>
            <h1 className="text-2xl sm:text-4xl font-bold leading-tight text-[#F8FAFF]">
              {t.welcome.headline}
            </h1>
            <p className="max-w-xl text-sm sm:text-base leading-7 text-[#9BA9C6]">
              {t.welcome.subheadline}
            </p>

            <div className="grid grid-cols-1 gap-3.5 pt-2 sm:grid-cols-3">
              {t.welcome.pillars.map((pillar) => (
                <Surface key={pillar.title} variant="subtle" className="p-4 space-y-2">
                  <ShieldCheck className="h-4 w-4 text-[#A78BFA]" aria-hidden="true" />
                  <h2 className="text-xs sm:text-sm font-semibold text-[#EEF3FC]">
                    {pillar.title}
                  </h2>
                  <p className="text-xs leading-6 text-[#8A99BA]">{pillar.detail}</p>
                </Surface>
              ))}
            </div>
          </section>

          {/* Real Authentication Card */}
          <section className="lg:col-span-5">
            <Surface variant="glass" className="p-5 sm:p-6 space-y-5">
              <SegmentedControl<AuthMode>
                ariaLabel="Authentication mode"
                value={mode}
                onChange={(next) => {
                  setMode(next);
                  setErrorMessage(null);
                }}
                options={[
                  { value: 'register', label: t.welcome.registerTab },
                  { value: 'login', label: t.welcome.signInTab },
                ]}
                className="w-full"
              />

              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                {mode === 'register' && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-display-name"
                      className="block text-xs font-medium text-[#CBD7EE]"
                    >
                      {t.welcome.displayNameLabel}
                    </label>
                    <div className="relative">
                      <User
                        className="pointer-events-none absolute top-1/2 start-3.5 h-4 w-4 -translate-y-1/2 text-[#6F80A3]"
                        aria-hidden="true"
                      />
                      <input
                        id="auth-display-name"
                        type="text"
                        autoComplete="name"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        className="min-h-[44px] w-full rounded-xl border border-white/[0.1] bg-[#080E1B] ps-10 pe-3.5 text-sm text-[#F1F5FD] focus:border-[#7C5CFF] focus:outline-none"
                        required
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label htmlFor="auth-email" className="block text-xs font-medium text-[#CBD7EE]">
                    {t.welcome.emailLabel}
                  </label>
                  <div className="relative">
                    <Mail
                      className="pointer-events-none absolute top-1/2 start-3.5 h-4 w-4 -translate-y-1/2 text-[#6F80A3]"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-email"
                      type="email"
                      dir="ltr"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="bidi-ltr min-h-[44px] w-full rounded-xl border border-white/[0.1] bg-[#080E1B] ps-10 pe-3.5 text-left text-sm text-[#F1F5FD] focus:border-[#7C5CFF] focus:outline-none"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-medium text-[#CBD7EE]"
                  >
                    {t.welcome.passwordLabel}
                  </label>
                  <div className="relative">
                    <Lock
                      className="pointer-events-none absolute top-1/2 start-3.5 h-4 w-4 -translate-y-1/2 text-[#6F80A3]"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-password"
                      type="password"
                      dir="ltr"
                      autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="bidi-ltr min-h-[44px] w-full rounded-xl border border-white/[0.1] bg-[#080E1B] ps-10 pe-3.5 text-left text-sm text-[#F1F5FD] focus:border-[#7C5CFF] focus:outline-none"
                      required
                    />
                  </div>
                  <p className="text-[11px] text-[#7D8EAE]">{t.welcome.passwordHint}</p>
                </div>

                {errorMessage && (
                  <div
                    role="alert"
                    className="rounded-xl border border-[#FB7185]/35 bg-[#FB7185]/10 px-3.5 py-2.5 text-xs leading-6 text-[#FECDD3]"
                  >
                    {errorMessage}
                  </div>
                )}

                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  fullWidth
                  disabled={isSubmitting}
                >
                  <span>
                    {isSubmitting
                      ? t.loading
                      : mode === 'register'
                        ? t.welcome.submitRegister
                        : t.welcome.submitLogin}
                  </span>
                  <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
                </Button>
              </form>
            </Surface>
          </section>
        </div>
      </main>

      <OfflineBanner t={t} />
    </div>
  );
};

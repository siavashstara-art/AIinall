import React, { useState } from 'react';
import {
  Cpu,
  GitCompareArrows,
  Globe,
  KeyRound,
  Layers,
  LayoutDashboard,
  MessageSquare,
  MoreHorizontal,
  Settings,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import {
  SUPPORTED_LOCALES,
  V1_ENABLED_LOCALE_CODES,
  type CopyDictionary,
} from '../../i18n/translations';
import type { Locale, PublicUserDto, ScreenId } from '../../types/tavana';
import { BrandMark } from '../design-system/BrandMark';
import { OfflineBanner } from './OfflineBanner';
import { PWAInstallControl } from './PWAInstallControl';

const ACTIVE_V1_LOCALES = SUPPORTED_LOCALES.filter((loc) =>
  V1_ENABLED_LOCALE_CODES.includes(loc.code),
);

interface AppShellProps {
  activeScreen: ScreenId;
  onNavigate: (screen: ScreenId) => void;
  locale: Locale;
  onChangeLocale: (locale: Locale) => void;
  user: PublicUserDto;
  t: CopyDictionary;
  children: React.ReactNode;
}

const WORKSPACE_ITEMS: Array<{
  id: Exclude<ScreenId, 'welcome'>;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', Icon: LayoutDashboard },
  { id: 'chat', Icon: MessageSquare },
  { id: 'models', Icon: Cpu },
  { id: 'smart-advisor', Icon: Sparkles },
  { id: 'ecosystem', Icon: Layers },
  { id: 'iranian-hub', Icon: Globe },
  { id: 'compare', Icon: GitCompareArrows },
  { id: 'wallet', Icon: Wallet },
  { id: 'developer', Icon: KeyRound },
  { id: 'settings', Icon: Settings },
];

const MOBILE_PRIMARY_TABS: Array<{
  id: Exclude<ScreenId, 'welcome'>;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', Icon: LayoutDashboard },
  { id: 'chat', Icon: MessageSquare },
  { id: 'compare', Icon: GitCompareArrows },
  { id: 'wallet', Icon: Wallet },
];

export const AppShell: React.FC<AppShellProps> = ({
  activeScreen,
  onNavigate,
  locale,
  onChangeLocale,
  user,
  t,
  children,
}) => {
  const [moreOpen, setMoreOpen] = useState(false);

  return (
    <div className="min-h-dvh flex flex-col lg:flex-row bg-[#070B14] text-[#F1F5FD] overflow-x-hidden">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:border-e lg:border-white/[0.07] lg:bg-[#0A101E]/90 lg:sticky lg:top-0 lg:h-dvh">
        <div className="flex items-center justify-between px-5 py-5 border-b border-white/[0.07]">
          <BrandMark subtitle={t.brandSubtitle} />
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Primary">
          {WORKSPACE_ITEMS.map(({ id, Icon }) => {
            const active = activeScreen === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onNavigate(id)}
                className={`flex w-full min-h-[44px] items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#7C5CFF]/18 text-white border border-[#7C5CFF]/35'
                    : 'text-[#9BA9C6] border border-transparent hover:bg-white/[0.04] hover:text-[#F1F5FD]'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#A78BFA]' : 'text-[#7384A8]'}`} />
                <span className="truncate">{t.nav[id]}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-white/[0.07] p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Language">
            {ACTIVE_V1_LOCALES.map((loc) => (
              <button
                key={loc.code}
                type="button"
                onClick={() => onChangeLocale(loc.code)}
                className={`min-h-[32px] rounded-lg px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                  locale === loc.code
                    ? 'bg-[#7C5CFF] text-white'
                    : 'text-[#8B9BBF] hover:bg-white/[0.05] hover:text-white'
                }`}
              >
                {loc.code.toUpperCase()}
              </button>
            ))}
          </div>
          <PWAInstallControl t={t} compact />
          <div className="pt-1 text-xs text-[#8A99BA]">
            <p className="truncate font-medium text-[#DCE6FA]">{user.displayName}</p>
            <p className="truncate bidi-ltr text-left text-[11px] text-[#7384A8]">{user.email}</p>
          </div>
        </div>
      </aside>

      {/* Mobile Sticky Top Header (compact 52px to respect 15% mobile sticky cap) */}
      <header className="sticky top-0 z-30 flex h-[52px] items-center justify-between gap-3 border-b border-white/[0.07] bg-[#090F1D]/90 px-4 backdrop-blur-md lg:hidden">
        <BrandMark compact />
        <h1 className="truncate text-sm font-semibold text-[#F1F5FD]">{t.nav[activeScreen]}</h1>
        <select
          aria-label="Language"
          value={locale}
          onChange={(e) => onChangeLocale(e.target.value as Locale)}
          className="min-h-[36px] rounded-lg border border-white/[0.1] bg-[#10182C] px-2 text-xs font-medium text-[#E6ECF8]"
        >
          {ACTIVE_V1_LOCALES.map((loc) => (
            <option key={loc.code} value={loc.code}>
              {loc.code.toUpperCase()} · {loc.nativeLabel}
            </option>
          ))}
        </select>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 pb-20 lg:pb-8">
        <div className="mx-auto w-full max-w-6xl px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
          {children}
        </div>
      </main>

      {/* Mobile Bottom Navigation (56px height + safe area) */}
      <nav
        aria-label="Mobile Navigation"
        className="fixed bottom-0 inset-x-0 z-40 grid grid-cols-5 h-[58px] pb-safe border-t border-white/[0.08] bg-[#090F1D]/95 backdrop-blur-md lg:hidden"
      >
        {MOBILE_PRIMARY_TABS.map(({ id, Icon }) => {
          const active = activeScreen === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                setMoreOpen(false);
                onNavigate(id);
              }}
              className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] cursor-pointer transition-colors ${
                active ? 'text-[#A78BFA]' : 'text-[#8495B8]'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span className="max-w-full truncate px-1 text-[10px] font-medium">{t.nav[id]}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] cursor-pointer transition-colors ${
            moreOpen ||
            activeScreen === 'models' ||
            activeScreen === 'smart-advisor' ||
            activeScreen === 'ecosystem' ||
            activeScreen === 'iranian-hub' ||
            activeScreen === 'developer' ||
            activeScreen === 'settings'
              ? 'text-[#A78BFA]'
              : 'text-[#8495B8]'
          }`}
        >
          <MoreHorizontal className="h-5 w-5" />
          <span className="text-[10px] font-medium">{t.moreMenu}</span>
        </button>
      </nav>

      {/* Mobile More Bottom Sheet */}
      {moreOpen && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/65 backdrop-blur-sm lg:hidden">
          <div className="w-full rounded-t-3xl border-t border-white/[0.1] bg-[#0D1426] p-5 pb-safe space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-[#F1F5FD]">{t.moreMenu}</span>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#9BA9C6] hover:bg-white/[0.06]"
                aria-label={t.close}
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-1.5">
              {(['models', 'smart-advisor', 'ecosystem', 'iranian-hub', 'developer', 'settings'] as const).map((screenId) => {
                const entry = WORKSPACE_ITEMS.find((i) => i.id === screenId)!;
                const Icon = entry.Icon;
                return (
                  <button
                    key={screenId}
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      onNavigate(screenId);
                    }}
                    className={`flex w-full min-h-[48px] items-center gap-3 rounded-xl px-4 text-sm font-medium ${
                      activeScreen === screenId
                        ? 'bg-[#7C5CFF]/20 text-white'
                        : 'bg-white/[0.02] text-[#C6D2EA]'
                    }`}
                  >
                    <Icon className="h-4 w-4 text-[#A78BFA]" />
                    <span>{t.nav[screenId]}</span>
                  </button>
                );
              })}
            </div>
            <div className="pt-2 border-t border-white/[0.08] flex items-center justify-between gap-3">
              <PWAInstallControl t={t} compact />
              <span className="truncate bidi-ltr text-xs text-[#7384A8]">{user.email}</span>
            </div>
          </div>
        </div>
      )}

      <OfflineBanner t={t} />
    </div>
  );
};

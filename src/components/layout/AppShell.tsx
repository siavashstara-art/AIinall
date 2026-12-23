import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Cpu,
  FlaskConical,
  GitCompareArrows,
  Globe,
  KeyRound,
  Layers,
  LayoutDashboard,
  MessageSquare,
  MoreHorizontal,
  Settings,
  Sparkles,
  Users,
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
import { CommandPalette } from './CommandPalette';
import { Search, SlidersHorizontal, Zap } from 'lucide-react';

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

const CORE_WORKSPACE_ITEMS: Array<{
  id: Exclude<ScreenId, 'welcome'>;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', Icon: LayoutDashboard },
  { id: 'chat', Icon: MessageSquare },
  { id: 'models', Icon: Cpu },
  { id: 'compare', Icon: GitCompareArrows },
  { id: 'smart-advisor', Icon: Sparkles },
  { id: 'iranian-hub', Icon: Globe },
  { id: 'wallet', Icon: Wallet },
  { id: 'developer', Icon: KeyRound },
  { id: 'settings', Icon: Settings },
];

const SECONDARY_LAB_ITEMS: Array<{
  id: Extract<ScreenId, 'council' | 'ecosystem' | 'labs'>;
  Icon: React.ComponentType<{ className?: string }>;
  badgeFa: string;
  badgeEn: string;
  badgeClass: string;
}> = [
  {
    id: 'council',
    Icon: Users,
    badgeFa: 'در دست توسعه',
    badgeEn: 'In Development',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
  {
    id: 'ecosystem',
    Icon: Layers,
    badgeFa: 'در دست توسعه',
    badgeEn: 'In Development',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
  {
    id: 'labs',
    Icon: FlaskConical,
    badgeFa: 'آینده · مسدود',
    badgeEn: 'Future · Blocked',
    badgeClass: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
  },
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
  const isFa = locale === 'fa' || locale === 'ar';
  const [moreOpen, setMoreOpen] = useState(false);
  const isSecondaryActive = SECONDARY_LAB_ITEMS.some((i) => i.id === activeScreen);
  const [labsOpen, setLabsOpen] = useState(isSecondaryActive);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [isZenMode, setIsZenMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('tavana_zen_mode');
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });

  const toggleZenMode = () => {
    setIsZenMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('tavana_zen_mode', String(next));
      } catch {}
      return next;
    });
  };

  const displayWorkspaceItems = isZenMode
    ? CORE_WORKSPACE_ITEMS.filter((item) =>
        ['dashboard', 'chat', 'iranian-hub', 'wallet'].includes(item.id)
      )
    : CORE_WORKSPACE_ITEMS;

  return (
    <div className="min-h-dvh flex flex-col lg:flex-row bg-[#070B14] text-[#F1F5FD] overflow-x-hidden">
      <CommandPalette
        isOpen={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onNavigate={onNavigate}
        locale={locale}
      />

      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-68 lg:shrink-0 lg:flex-col lg:border-e lg:border-white/[0.07] lg:bg-[#0A101E]/90 lg:sticky lg:top-0 lg:h-dvh">
        <div className="flex items-center justify-between px-5 py-5 border-b border-white/[0.07]">
          <BrandMark subtitle={t.brandSubtitle} />
        </div>

        <div className="px-3 pt-3 pb-1 space-y-2">
          {/* Quick Command Bar Trigger */}
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="flex items-center justify-between w-full px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.08] hover:border-purple-500/40 text-xs text-[#9BA9C6] transition-all cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Search className="w-3.5 h-3.5 text-purple-400" />
              <span>{isFa ? 'جستجو و کلید جادویی...' : 'Quick Command...'}</span>
            </span>
            <kbd className="px-1.5 py-0.5 rounded bg-black/40 text-[10px] text-slate-400 font-mono">Ctrl+K</kbd>
          </button>

          {/* Zen Mode / Pro Mode Switch */}
          <div className="flex items-center justify-between p-1 bg-[#060A13] rounded-xl border border-white/[0.06]">
            <button
              type="button"
              onClick={() => !isZenMode && toggleZenMode()}
              className={`flex-1 py-1 rounded-lg text-[11px] font-semibold transition-all ${
                isZenMode
                  ? 'bg-purple-600/30 text-purple-200 border border-purple-500/40 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {isFa ? 'خلوت (Zen)' : 'Zen Mode'}
            </button>
            <button
              type="button"
              onClick={() => isZenMode && toggleZenMode()}
              className={`flex-1 py-1 rounded-lg text-[11px] font-semibold transition-all ${
                !isZenMode
                  ? 'bg-indigo-600/30 text-indigo-200 border border-indigo-500/40 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {isFa ? 'حرفه‌ای (Pro)' : 'Pro Studio'}
            </button>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-1" aria-label="Primary">
          {displayWorkspaceItems.map(({ id, Icon }) => {
            const active = activeScreen === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onNavigate(id)}
                className={`flex w-full min-h-[42px] items-center gap-3 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors cursor-pointer ${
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

          {/* Collapsible Secondary / Hidden Labs Sub-Menu (visible in Pro Mode) */}
          {!isZenMode && (
            <div className="pt-3 mt-3 border-t border-white/[0.07]">
              <button
                type="button"
                onClick={() => setLabsOpen((prev) => !prev)}
                className={`flex w-full min-h-[40px] items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  isSecondaryActive || labsOpen
                    ? 'bg-white/[0.05] text-[#DDD6FE]'
                    : 'text-[#8495B8] hover:bg-white/[0.03] hover:text-[#C6D2EA]'
                }`}
                aria-expanded={labsOpen}
              >
                <span className="inline-flex items-center gap-2 truncate">
                  <FlaskConical className="h-3.5 w-3.5 text-[#A78BFA]" />
                  <span className="truncate">
                    {isFa ? 'آزمایشگاه و آینده' : 'Labs & Future'}
                  </span>
                </span>
                {labsOpen ? (
                  <ChevronUp className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                )}
              </button>

              {(labsOpen || isSecondaryActive) && (
                <div className="mt-1.5 space-y-1 ps-2">
                  {SECONDARY_LAB_ITEMS.map(({ id, Icon, badgeFa, badgeEn, badgeClass }) => {
                    const active = activeScreen === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onNavigate(id)}
                        className={`flex w-full min-h-[40px] items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#7C5CFF]/20 text-white border border-[#7C5CFF]/40'
                            : 'text-[#9BA9C6] border border-transparent hover:bg-white/[0.04] hover:text-white'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2 min-w-0">
                          <Icon className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-[#A78BFA]' : 'text-[#7384A8]'}`} />
                          <span className="truncate">{t.nav[id]}</span>
                        </span>
                        <span className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[9px] font-semibold ${badgeClass}`}>
                          {isFa ? badgeFa : badgeEn}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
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

      {/* Mobile Sticky Top Header */}
      <header className="sticky top-0 z-30 flex h-[52px] items-center justify-between gap-2 border-b border-white/[0.07] bg-[#090F1D]/90 px-3 backdrop-blur-md lg:hidden">
        <BrandMark compact />
        <h1 className="truncate text-xs font-semibold text-[#F1F5FD] flex-1 text-center">{t.nav[activeScreen]}</h1>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label="Quick Search"
            className="p-1.5 rounded-lg bg-white/[0.06] text-purple-300 border border-white/[0.08]"
          >
            <Search className="w-4 h-4" />
          </button>
          <select
            aria-label="Language"
            value={locale}
            onChange={(e) => onChangeLocale(e.target.value as Locale)}
            className="min-h-[34px] rounded-lg border border-white/[0.1] bg-[#10182C] px-1.5 text-xs font-medium text-[#E6ECF8]"
          >
            {ACTIVE_V1_LOCALES.map((loc) => (
              <option key={loc.code} value={loc.code}>
                {loc.code.toUpperCase()}
              </option>
            ))}
          </select>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 pb-20 lg:pb-8">
        <div className="mx-auto w-full max-w-6xl px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
          {children}
        </div>
      </main>

      {/* Mobile Bottom Navigation */}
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
            moreOpen || !MOBILE_PRIMARY_TABS.some((tab) => tab.id === activeScreen)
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
          <div className="w-full max-h-[82dvh] overflow-y-auto rounded-t-3xl border-t border-white/[0.1] bg-[#0D1426] p-5 pb-safe space-y-4">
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
              {CORE_WORKSPACE_ITEMS.filter((i) => !MOBILE_PRIMARY_TABS.some((m) => m.id === i.id)).map(({ id, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onNavigate(id);
                  }}
                  className={`flex w-full min-h-[46px] items-center gap-3 rounded-xl px-4 text-sm font-medium ${
                    activeScreen === id ? 'bg-[#7C5CFF]/20 text-white' : 'bg-white/[0.02] text-[#C6D2EA]'
                  }`}
                >
                  <Icon className="h-4 w-4 text-[#A78BFA]" />
                  <span>{t.nav[id]}</span>
                </button>
              ))}
            </div>

            <div className="pt-3 border-t border-white/[0.08] space-y-1.5">
              <p className="px-1 text-[11px] font-semibold text-[#A78BFA]">
                {isFa ? 'آزمایشگاه و قابلیت‌های آینده' : 'Labs & Future Capabilities'}
              </p>
              {SECONDARY_LAB_ITEMS.map(({ id, Icon, badgeFa, badgeEn, badgeClass }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onNavigate(id);
                  }}
                  className={`flex w-full min-h-[46px] items-center justify-between gap-2 rounded-xl px-4 text-sm font-medium ${
                    activeScreen === id ? 'bg-[#7C5CFF]/20 text-white' : 'bg-white/[0.02] text-[#C6D2EA]'
                  }`}
                >
                  <span className="inline-flex items-center gap-3 min-w-0">
                    <Icon className="h-4 w-4 text-[#A78BFA] shrink-0" />
                    <span className="truncate">{t.nav[id]}</span>
                  </span>
                  <span className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-semibold ${badgeClass}`}>
                    {isFa ? badgeFa : badgeEn}
                  </span>
                </button>
              ))}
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

import React, { useEffect, useState } from 'react';
import {
  Search,
  Bot,
  Cpu,
  Swords,
  Megaphone,
  Globe,
  Wallet,
  MessageSquare,
  Sparkles,
  GitCompareArrows,
  X,
  ArrowRight,
  Copy,
  Check,
  Zap,
  Flame,
  Layers,
} from 'lucide-react';
import type { ScreenId, Locale } from '../../types/tavana';
import { apiClient } from '../../lib/apiClient';

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (screen: ScreenId) => void;
  locale: Locale;
}

interface CommandItem {
  id: string;
  titleFa: string;
  titleEn: string;
  categoryFa: string;
  categoryEn: string;
  icon: React.ComponentType<{ className?: string }>;
  screen: ScreenId;
  shortcut?: string;
}

interface GoldenScript {
  id: string;
  titleFa: string;
  titleEn: string;
  category: string;
  categoryLabelFa: string;
  categoryLabelEn: string;
  efficiencyBoostFa: string;
  efficiencyBoostEn: string;
  recommendedModels: string[];
  masterScriptFa: string;
  masterScriptEn: string;
  badgeLabel: string;
  usageCount: number;
}

const COMMANDS: CommandItem[] = [
  {
    id: 'cmd-agent-builder',
    titleFa: 'دستیار ارشد ساخت هوش مصنوعی (بدون کدنویسی با چت)',
    titleEn: 'Conversational Custom AI Agent Builder',
    categoryFa: 'ایجنت‌ها و هوش مصنوعی سفارشی',
    categoryEn: 'Agents & Custom AI',
    icon: Bot,
    screen: 'iranian-hub',
    shortcut: 'Agent',
  },
  {
    id: 'cmd-gpu-brokerage',
    titleFa: 'مرکز مشاوره و اجاره GPU و سرورهای ابری (RTX 4090 / H100)',
    titleEn: 'GPU & Cloud Server Brokerage for Image & Video AI',
    categoryFa: 'سخت‌افزار و سرور ابری',
    categoryEn: 'Hardware & Cloud',
    icon: Cpu,
    screen: 'iranian-hub',
    shortcut: 'GPU',
  },
  {
    id: 'cmd-battle-arena',
    titleFa: 'رینگ جنگ هوش مصنوعی (نبرد تصادفی ۳ مدل و داوری اکثریت)',
    titleEn: 'AI Battle Arena: 3-Model Random Clash & Triple Judging',
    categoryFa: 'مسابقه و ارزیابی زنده',
    categoryEn: 'Arena & Clash',
    icon: Swords,
    screen: 'iranian-hub',
    shortcut: 'Arena',
  },
  {
    id: 'cmd-ads-sponsors',
    titleFa: 'ثبت سفارش تبلیغات و اسپانسرینگ فعالین هوش مصنوعی',
    titleEn: 'Book B2B Sponsored Ads & Datacenter Placements',
    categoryFa: 'تبلیغات و درآمدزایی B2B',
    categoryEn: 'Sponsorships & Ads',
    icon: Megaphone,
    screen: 'iranian-hub',
    shortcut: 'Ads',
  },
  {
    id: 'cmd-iranian-hub',
    titleFa: 'خانواده هوش مصنوعی ایران (سرویس‌ها، منشور همبستگی و مدل‌های بومی)',
    titleEn: 'Iranian AI Network, Solidarity Manifesto & Verified Directory',
    categoryFa: 'اکوسیستم ملی',
    categoryEn: 'National Ecosystem',
    icon: Globe,
    screen: 'iranian-hub',
  },
  {
    id: 'cmd-chat',
    titleFa: 'گفتگو با مدل‌های برتر (Claude, GPT-4o, Gemini, Dorna)',
    titleEn: 'Chat with Global & Domestic Models',
    categoryFa: 'گفتگوی هوشمند',
    categoryEn: 'Conversational AI',
    icon: MessageSquare,
    screen: 'chat',
  },
  {
    id: 'cmd-compare',
    titleFa: 'مقایسه هم‌زمان و پهلو‌به‌پهلوی چند مدل',
    titleEn: 'Side-by-Side Multi-Model Comparison',
    categoryFa: 'ابزارهای تحلیلی',
    categoryEn: 'Analytics',
    icon: GitCompareArrows,
    screen: 'compare',
  },
  {
    id: 'cmd-smart-advisor',
    titleFa: 'مشاور اقتصادی و مسیریاب هوشمند هزینه‌ها',
    titleEn: 'Smart Cost Advisor & Routing Optimizer',
    categoryFa: 'بهینه‌سازی بودجه',
    categoryEn: 'Economics',
    icon: Sparkles,
    screen: 'smart-advisor',
  },
  {
    id: 'cmd-wallet',
    titleFa: 'مدیریت کیف پول، شارژ تومانی و صورت‌حساب لجر',
    titleEn: 'Wallet, Toman Billing & Ledger Ledger Balance',
    categoryFa: 'مالی و اشتراک',
    categoryEn: 'Finance & Wallet',
    icon: Wallet,
    screen: 'wallet',
  },
];

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  onNavigate,
  locale,
}) => {
  const isFa = locale === 'fa' || locale === 'ar';
  const [activeTab, setActiveTab] = useState<'all' | 'golden_scripts'>('all');
  const [query, setQuery] = useState('');
  const [scripts, setScripts] = useState<GoldenScript[]>([]);
  const [selectedScript, setSelectedScript] = useState<GoldenScript | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      apiClient
        .listGoldenAiScripts()
        .then((res) => {
          setScripts((res.scripts || []) as GoldenScript[]);
        })
        .catch(() => {});
    }
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        if (isOpen) {
          onClose();
        }
      }
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const q = query.trim().toLowerCase();

  const filteredCommands = COMMANDS.filter((cmd) => {
    if (!q) return true;
    return (
      cmd.titleFa.toLowerCase().includes(q) ||
      cmd.titleEn.toLowerCase().includes(q) ||
      cmd.categoryFa.toLowerCase().includes(q) ||
      cmd.categoryEn.toLowerCase().includes(q) ||
      (cmd.shortcut && cmd.shortcut.toLowerCase().includes(q))
    );
  });

  const filteredScripts = scripts.filter((s) => {
    if (!q) return true;
    return (
      s.titleFa.toLowerCase().includes(q) ||
      s.titleEn.toLowerCase().includes(q) ||
      s.categoryLabelFa.toLowerCase().includes(q) ||
      s.efficiencyBoostFa.toLowerCase().includes(q)
    );
  });

  const handleCopyScript = (s: GoldenScript) => {
    const text = isFa ? s.masterScriptFa : s.masterScriptEn;
    navigator.clipboard.writeText(text);
    setCopiedId(s.id);
    apiClient.trackGoldenScriptUsage(s.id).catch(() => {});
    setTimeout(() => setCopiedId(null), 2500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-14 sm:pt-20 px-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-150">
      <div
        className="relative w-full max-w-2xl rounded-2xl border border-white/[0.14] bg-[#0A101E] shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Header */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-white/[0.08] bg-[#0D1528]">
          <Search className="w-5 h-5 text-purple-400 shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              isFa
                ? 'جستجوی دستورات، اسکریپت‌های طلایی، سرورها و ایجنت‌ها... (Ctrl+K)'
                : 'Search commands, golden scripts, GPU servers, agents...'
            }
            className="flex-1 bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Filter: Commands vs Golden Scripts */}
        <div className="flex items-center px-4 py-2 border-b border-white/[0.06] bg-[#080D18] gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('all')}
            className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
              activeTab === 'all'
                ? 'bg-purple-600/25 text-purple-200 border border-purple-500/35'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {isFa ? 'دستورات و ابزارها' : 'Tools & Commands'} ({filteredCommands.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('golden_scripts')}
            className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
              activeTab === 'golden_scripts'
                ? 'bg-amber-500/25 text-amber-200 border border-amber-500/35'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Flame className="w-3.5 h-3.5 text-amber-400" />
            <span>{isFa ? 'اسکریپت‌های طلایی هوش مصنوعی (حداکثر راندمان)' : 'Golden AI Scripts (Max Yield)'}</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-amber-500/20 text-amber-300">
              {filteredScripts.length}
            </span>
          </button>
        </div>

        {/* Results Area */}
        <div className="max-h-[420px] overflow-y-auto p-2 space-y-2">
          {activeTab === 'all' && (
            <div className="space-y-1">
              {filteredCommands.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  {isFa ? 'دستوری با این عبارت یافت نشد.' : 'No commands found.'}
                </div>
              ) : (
                filteredCommands.map((cmd) => {
                  const Icon = cmd.icon;
                  return (
                    <button
                      key={cmd.id}
                      type="button"
                      onClick={() => {
                        onNavigate(cmd.screen);
                        onClose();
                      }}
                      className="w-full flex items-center justify-between gap-3 p-3 rounded-xl hover:bg-purple-600/15 border border-transparent hover:border-purple-500/30 text-right rtl:text-right group transition-all cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-purple-400 group-hover:text-purple-300 group-hover:border-purple-500/40 transition-colors">
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <h4 className="text-xs font-bold text-white group-hover:text-purple-200 truncate">
                            {isFa ? cmd.titleFa : cmd.titleEn}
                          </h4>
                          <span className="text-[10px] text-slate-400 block mt-0.5">
                            {isFa ? cmd.categoryFa : cmd.categoryEn}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {cmd.shortcut && (
                          <span className="text-[9px] px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-400 font-mono">
                            {cmd.shortcut}
                          </span>
                        )}
                        <ArrowRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-purple-300 rtl:rotate-180 transition-transform" />
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          )}

          {activeTab === 'golden_scripts' && (
            <div className="space-y-3">
              {filteredScripts.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  {isFa ? 'اسکریپتی یافت نشد.' : 'No golden scripts matched.'}
                </div>
              ) : (
                filteredScripts.map((s) => (
                  <div
                    key={s.id}
                    className="p-3.5 rounded-xl border border-slate-800 bg-slate-950/70 hover:border-amber-500/40 transition-all space-y-2.5 text-right rtl:text-right"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="p-1.5 rounded-lg bg-amber-500/10 text-amber-400 border border-amber-500/20">
                          <Zap className="w-4 h-4" />
                        </div>
                        <div>
                          <h4 className="text-xs font-bold text-white">{isFa ? s.titleFa : s.titleEn}</h4>
                          <span className="text-[10px] text-amber-400/90 font-medium">{isFa ? s.categoryLabelFa : s.categoryLabelEn}</span>
                        </div>
                      </div>
                      <span className="text-[9px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/25">
                        {s.badgeLabel}
                      </span>
                    </div>

                    <p className="text-[11px] text-slate-300 bg-slate-900/80 p-2.5 rounded-lg border border-slate-800/80 leading-relaxed">
                      {isFa ? s.efficiencyBoostFa : s.efficiencyBoostEn}
                    </p>

                    <div className="flex items-center justify-between pt-1">
                      <div className="flex items-center gap-1 text-[10px] text-slate-400">
                        <span>{isFa ? 'مدل‌های پیشنهادی:' : 'Best Models:'}</span>
                        <span className="text-purple-300 font-mono">{s.recommendedModels.join(' • ')}</span>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleCopyScript(s)}
                          className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-amber-500/20 text-white text-[11px] font-medium border border-white/[0.1] hover:border-amber-500/40 flex items-center gap-1.5 transition-all"
                        >
                          {copiedId === s.id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-amber-400" />}
                          <span>{copiedId === s.id ? (isFa ? 'کپی شد!' : 'Copied!') : (isFa ? 'کپی پرامپت طلایی' : 'Copy Prompt')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            handleCopyScript(s);
                            onNavigate('chat');
                            onClose();
                          }}
                          className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-bold flex items-center gap-1 transition-all"
                        >
                          <span>{isFa ? 'پرتاب به چت' : 'Launch in Chat'}</span>
                          <ArrowRight className="w-3 h-3 rtl:rotate-180" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Footer info */}
        <div className="px-4 py-2.5 border-t border-white/[0.06] bg-[#070B14] flex items-center justify-between text-[11px] text-slate-500">
          <span className="flex items-center gap-1.5">
            <kbd className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-[10px] text-slate-300 font-mono">ESC</kbd>
            <span>{isFa ? 'بستن' : 'close'}</span>
          </span>
          <span className="flex items-center gap-1.5 text-amber-400/80">
            <Flame className="w-3.5 h-3.5 text-amber-400" />
            <span>{isFa ? 'اسکریپت‌های طلایی با حداکثر راندمان آماده اجرا' : 'Golden Scripts loaded & ready'}</span>
          </span>
        </div>
      </div>
    </div>
  );
};

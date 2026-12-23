import React, { useEffect, useState } from 'react';
import { Swords, Trophy, Sparkles, Send, RefreshCw, Cpu, CheckCircle2, Clock, Zap } from 'lucide-react';
import { apiClient } from '../../lib/apiClient';
import { Button } from '../design-system/Button';
import { Surface } from '../design-system/Surface';

interface BattleCompetitor {
  id: string;
  nameFa: string;
  nameEn: string;
  providerCode: string;
  modelId: string;
  origin: string;
  avatarColor: string;
}

interface BattleRound {
  battleId: string;
  prompt: string;
  competitors: [BattleCompetitor, BattleCompetitor, BattleCompetitor];
  responses: Array<{
    competitorId: string;
    text: string;
    latencyMs: number;
    tokensUsed: number;
    score: number;
  }>;
  judgeEvaluation: {
    judgeNameFa: string;
    judgeNameEn: string;
    winnerCompetitorId: string;
    reasoningFa: string;
    reasoningEn: string;
    majorityVotes: number;
  };
  createdAt: string;
}

const PRESET_PROMPTS = [
  'برنامه‌ای با ریکت و تایپ‌اسکریپت بنویسید که نمودار تحلیل قیمت رمزارز را با فیلتر زمان نمایش دهد.',
  'تحلیل جامع تفاوت‌های مدل‌های زبانی متن‌باز ایرانی با مدل‌های بین‌المللی از منظر دستور زبان و بهینه‌سازی.',
  'Write a Python script using FastAPI and asyncio to handle high-concurrency webhook events securely.',
  'راهکار جامع برای استقرار استودیو تولید تصویر و ویدیو با کارت‌های گرافیک RTX 4090 و ComfyUI.',
];

export const AiBattleArenaPanel: React.FC<{ isFa: boolean }> = ({ isFa }) => {
  const [prompt, setPrompt] = useState(PRESET_PROMPTS[0]);
  const [battles, setBattles] = useState<BattleRound[]>([]);
  const [currentBattle, setCurrentBattle] = useState<BattleRound | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadHistory = () => {
    apiClient
      .getAiBattleHistory()
      .then((res) => {
        const historyList = (res.history || []) as BattleRound[];
        setBattles(historyList);
        if (historyList.length > 0 && !currentBattle) {
          setCurrentBattle(historyList[0]);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadHistory();
  }, []);

  const handleRunBattle = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const q = prompt.trim();
    if (!q) return;

    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.runAiBattle(q);
      const newRound = res.battle as BattleRound;
      setCurrentBattle(newRound);
      setBattles((prev) => [newRound, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run AI battle clash.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-8 py-4">
      {/* Hero Banner */}
      <Surface className="p-6 bg-gradient-to-r from-purple-950/40 via-indigo-950/30 to-slate-900 border border-purple-500/30 rounded-2xl">
        <div className="flex flex-col md:flex-row items-center gap-6">
          <div className="p-4 bg-purple-500/10 border border-purple-500/20 rounded-2xl text-purple-400">
            <Swords className="w-12 h-12 animate-bounce" />
          </div>
          <div className="flex-1 space-y-2 text-right rtl:text-right">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-500/10 border border-purple-500/20 text-purple-400 text-xs font-medium">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{isFa ? 'مسابقه و نبرد تصادفی ۳ مدل هوش مصنوعی' : '3-Model Random Clash & Majority Voting'}</span>
            </div>
            <h2 className="text-2xl font-bold text-white">
              {isFa ? 'رینگ جنگ هوش‌های مصنوعی (AI Battle Arena با داوری سه‌گانه ۲ از ۳)' : 'AI Battle Arena: Triple Judge Panel & 2-of-3 Majority Voting'}
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              {isFa
                ? 'در هر دور، ۳ مدل هوش مصنوعی به صورت کاملاً تصادفی از میان مدل‌های بومی و بین‌المللی انتخاب شده و به پرامپت شما پاسخ می‌دهند. هیئت داوران سه‌گانه مستقل با سیستم رای اکثریت (۲ از ۳ رای) برنده را تعیین می‌کنند.'
                : 'Three random AI competitors clash on your prompt. Three independent judges evaluate responses using a 2-of-3 majority voting system.'}
            </p>
          </div>
        </div>
      </Surface>

      {/* Prompt Submission & Presets */}
      <Surface className="p-6 border border-slate-800 rounded-2xl bg-slate-900/80 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-purple-400" />
            <span>{isFa ? 'پرامپت نبرد (Prompt for Clash)' : 'Battle Prompt'}</span>
          </h3>
          <span className="text-xs text-slate-400">{isFa ? 'انتخاب تصادفی ۳ رقیب از مخزن' : '3 Random Competitors'}</span>
        </div>

        <div className="flex flex-wrap gap-2">
          {PRESET_PROMPTS.map((p, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setPrompt(p)}
              className="text-xs px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 hover:border-purple-500/50 text-slate-300 transition-all text-right rtl:text-right"
            >
              {p.slice(0, 50)}...
            </button>
          ))}
        </div>

        <form onSubmit={handleRunBattle} className="space-y-4">
          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={isFa ? 'پرامپت یا سوال خود را برای رقابت مدل‌ها بنویسید...' : 'Enter your prompt for the AI battle...'}
            className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-800 text-white text-sm focus:outline-none focus:border-purple-500 leading-relaxed"
          />

          {error && <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs">{error}</div>}

          <Button type="submit" variant="primary" disabled={loading} className="w-full py-3.5 flex items-center justify-center gap-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold rounded-xl shadow-lg shadow-purple-950/50">
            {loading ? <RefreshCw className="w-5 h-5 animate-spin" /> : <Swords className="w-5 h-5" />}
            <span>{loading ? (isFa ? 'در حال اجرای جنگ مدل‌ها و رای‌گیری داوران...' : 'Running 3-Model Battle & Judging...') : (isFa ? 'شروع نبرد تصادفی ۳ مدل (Run Battle Clash)' : 'Launch 3-Model Battle Clash')}</span>
          </Button>
        </form>
      </Surface>

      {/* Current Battle Result / Arena Display */}
      {currentBattle && (
        <div className="space-y-6">
          {/* Judge Evaluation Banner */}
          <Surface className="p-5 bg-gradient-to-r from-amber-950/30 via-purple-950/20 to-slate-900 border border-amber-500/30 rounded-2xl flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-2xl text-amber-400">
                <Trophy className="w-8 h-8" />
              </div>
              <div className="space-y-1 text-right rtl:text-right">
                <div className="text-xs font-semibold text-amber-400 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{isFa ? `برنده نبرد با اکثریت آرا (${currentBattle.judgeEvaluation.majorityVotes} از ۳ رای داوران)` : `Battle Winner (${currentBattle.judgeEvaluation.majorityVotes}/3 Majority Votes)`}</span>
                </div>
                <h3 className="text-lg font-bold text-white">
                  {currentBattle.competitors.find((c) => c.id === currentBattle.judgeEvaluation.winnerCompetitorId)?.[isFa ? 'nameFa' : 'nameEn']}
                </h3>
                <p className="text-xs text-slate-300">
                  {isFa ? currentBattle.judgeEvaluation.reasoningFa : currentBattle.judgeEvaluation.reasoningEn}
                </p>
              </div>
            </div>
            <div className="text-xs text-slate-400 bg-slate-950/80 px-4 py-2 rounded-xl border border-slate-800 text-center">
              <span className="block text-purple-400 font-bold">{currentBattle.judgeEvaluation.judgeNameFa}</span>
              <span>{isFa ? 'سیستم داوری مستقل سه‌گانه' : 'Triple Independent Judge Panel'}</span>
            </div>
          </Surface>

          {/* 3 Competitors Side-by-Side Responses */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {currentBattle.competitors.map((comp) => {
              const resp = currentBattle.responses.find((r) => r.competitorId === comp.id);
              const isWinner = currentBattle.judgeEvaluation.winnerCompetitorId === comp.id;

              return (
                <Surface
                  key={comp.id}
                  className={`p-5 flex flex-col justify-between border rounded-xl bg-slate-900/80 transition-all ${
                    isWinner ? 'border-amber-500/60 shadow-lg shadow-amber-950/20 ring-1 ring-amber-500/30' : 'border-slate-800'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="w-3 h-3 rounded-full" style={{ backgroundColor: comp.avatarColor || '#a855f7' }} />
                        <span className="text-xs font-bold text-white">{isFa ? comp.nameFa : comp.nameEn}</span>
                      </div>
                      {isWinner && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center gap-1">
                          <Trophy className="w-3 h-3" />
                          <span>{isFa ? 'برنده' : 'Winner'}</span>
                        </span>
                      )}
                    </div>

                    <div className="text-[11px] text-slate-400 flex items-center gap-3">
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3 text-purple-400" />
                        {resp?.latencyMs || 400}ms
                      </span>
                      <span className="flex items-center gap-1">
                        <Zap className="w-3 h-3 text-amber-400" />
                        {resp?.tokensUsed || 150} tokens
                      </span>
                      <span className="text-purple-300 font-bold">Score: {resp?.score || 85}</span>
                    </div>

                    <div className="p-3.5 bg-slate-950 rounded-lg border border-slate-800/80 text-xs text-slate-200 leading-relaxed whitespace-pre-wrap max-h-[300px] overflow-y-auto">
                      {resp?.text || (isFa ? 'بدون پاسخ' : 'No response')}
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
                    <span>{comp.origin === 'IRANIAN' ? (isFa ? 'مدل بومی' : 'Domestic AI') : (isFa ? 'مدل بین‌المللی' : 'Global AI')}</span>
                    <span className="font-mono text-purple-400">{comp.modelId}</span>
                  </div>
                </Surface>
              );
            })}
          </div>
        </div>
      )}

      {/* Match History */}
      <div className="space-y-4 pt-4">
        <h3 className="text-base font-bold text-white flex items-center gap-2">
          <Clock className="w-5 h-5 text-purple-400" />
          <span>{isFa ? 'تاریخچه نبردهای اخیر آرنا' : 'Recent Battle History'}</span>
        </h3>

        <div className="space-y-3">
          {battles.slice(0, 10).map((battle) => {
            const winner = battle.competitors.find((c) => c.id === battle.judgeEvaluation.winnerCompetitorId);
            return (
              <div
                key={battle.battleId}
                onClick={() => setCurrentBattle(battle)}
                className={`p-4 border rounded-xl bg-slate-900/60 hover:border-purple-500/40 cursor-pointer transition-all flex flex-col md:flex-row items-start md:items-center justify-between gap-4 ${
                  currentBattle?.battleId === battle.battleId ? 'border-purple-500/60 bg-purple-950/10' : 'border-slate-800'
                }`}
              >
                <div className="space-y-1 text-right rtl:text-right flex-1">
                  <p className="text-xs text-slate-200 font-medium line-clamp-1">{battle.prompt}</p>
                  <span className="text-[10px] text-slate-400">
                    {new Date(battle.createdAt).toLocaleString(isFa ? 'fa-IR' : 'en-US')}
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <span className="text-xs px-2.5 py-1 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20 flex items-center gap-1.5 font-bold">
                    <Trophy className="w-3.5 h-3.5" />
                    <span>{winner ? (isFa ? winner.nameFa : winner.nameEn) : 'Winner'}</span>
                  </span>
                  <span className="text-xs text-purple-400 font-medium">
                    {isFa ? `${battle.judgeEvaluation.majorityVotes} از ۳ رای` : `${battle.judgeEvaluation.majorityVotes}/3 votes`}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

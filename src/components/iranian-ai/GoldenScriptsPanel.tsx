import React, { useEffect, useState } from 'react';
import {
  Flame,
  Sparkles,
  Zap,
  Copy,
  Check,
  Send,
  Sliders,
  CheckCircle2,
  Cpu,
  Layers,
  ArrowRight,
} from 'lucide-react';
import { apiClient } from '../../lib/apiClient';
import { Button } from '../design-system/Button';
import { Surface } from '../design-system/Surface';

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
  parameters: Array<{ key: string; labelFa: string; labelEn: string; defaultValue: string }>;
  sampleUsageFa: string;
  usageCount: number;
  badgeLabel: string;
}

export const GoldenScriptsPanel: React.FC<{ isFa: boolean; onNavigateToChat?: () => void }> = ({
  isFa,
  onNavigateToChat,
}) => {
  const [scripts, setScripts] = useState<GoldenScript[]>([]);
  const [selectedScript, setSelectedScript] = useState<GoldenScript | null>(null);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [resolvedPrompt, setResolvedPrompt] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState('ALL');

  const loadScripts = () => {
    setLoading(true);
    apiClient
      .listGoldenAiScripts(categoryFilter)
      .then((res) => {
        const list = (res.scripts || []) as GoldenScript[];
        setScripts(list);
        if (list.length > 0 && !selectedScript) {
          selectScript(list[0]);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadScripts();
  }, [categoryFilter]);

  const selectScript = (s: GoldenScript) => {
    setSelectedScript(s);
    const initialInputs: Record<string, string> = {};
    s.parameters.forEach((p) => {
      initialInputs[p.key] = p.defaultValue;
    });
    setInputs(initialInputs);
    computeResolved(s, initialInputs);
  };

  const computeResolved = (s: GoldenScript, currentInputs: Record<string, string>) => {
    let tpl = isFa ? s.masterScriptFa : s.masterScriptEn;
    s.parameters.forEach((p) => {
      const val = currentInputs[p.key] || p.defaultValue;
      tpl = tpl.replaceAll(`{{${p.key}}}`, val);
    });
    setResolvedPrompt(tpl);
  };

  const handleInputChange = (key: string, val: string) => {
    if (!selectedScript) return;
    const next = { ...inputs, [key]: val };
    setInputs(next);
    computeResolved(selectedScript, next);
  };

  const handleCopy = () => {
    if (!resolvedPrompt || !selectedScript) return;
    navigator.clipboard.writeText(resolvedPrompt);
    setCopied(true);
    apiClient.trackGoldenScriptUsage(selectedScript.id).catch(() => {});
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div className="space-y-8 py-4">
      {/* Hero Banner */}
      <Surface className="p-6 bg-gradient-to-r from-amber-950/40 via-orange-950/30 to-slate-900 border border-amber-500/30 rounded-2xl">
        <div className="flex flex-col md:flex-row items-center gap-6">
          <div className="p-4 bg-amber-500/10 border border-amber-500/20 rounded-2xl text-amber-400">
            <Flame className="w-12 h-12 animate-pulse" />
          </div>
          <div className="flex-1 space-y-2 text-right rtl:text-right">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-400 text-xs font-medium">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{isFa ? 'مخزن اسکریپت‌های طلایی و الگوهای استخراج حداکثر راندمان از هوش مصنوعی' : 'Golden AI Scripts & Maximum Yield Repository'}</span>
            </div>
            <h2 className="text-2xl font-bold text-white">
              {isFa ? 'اسکریپت‌های طلایی: استخراج حداکثر هوش، راندمان و درآمد از مدل‌ها' : 'Golden AI Scripts: Unlock Maximum IQ & Yield'}
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              {isFa
                ? 'مجموعه‌ای از قدرتمندترین متدولوژی‌های فرامدل (Meta-Prompting)، مهندسی استدلال، سناریوهای بازاریابی ویروسی، ممیزی حقوقی نفوذناپذیر، و تولید محتوای سینمایی؛ مهندسی شده برای حذف خطای مدل‌ها و گرفتن بالاترین خروجی ممکن.'
                : 'Curated meta-prompts, neuromarketing funnels, legal audit fortresses, and cinematic vision scripts designed to maximize response depth and eliminate AI hallucinations.'}
            </p>
          </div>
        </div>
      </Surface>

      {/* Main Interactive Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Scripts List (5 Cols) */}
        <Surface className="lg:col-span-5 p-6 border border-slate-800 rounded-2xl bg-slate-900/80 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Zap className="w-4 h-4 text-amber-400" />
              <span>{isFa ? 'فهرست اسکریپت‌های طلایی' : 'Golden Scripts Directory'}</span>
            </h3>
            <span className="text-[11px] text-slate-400 font-mono">{scripts.length} {isFa ? 'اسکریپت' : 'scripts'}</span>
          </div>

          <div className="space-y-2.5 max-h-[550px] overflow-y-auto pr-1">
            {scripts.map((s) => (
              <div
                key={s.id}
                onClick={() => selectScript(s)}
                className={`p-3.5 rounded-xl border cursor-pointer transition-all text-right rtl:text-right space-y-1.5 ${
                  selectedScript?.id === s.id
                    ? 'border-amber-500/60 bg-amber-950/20 shadow-md'
                    : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white">{isFa ? s.titleFa : s.titleEn}</span>
                  <span className="text-[9px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/25">
                    {s.badgeLabel}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 line-clamp-1">{isFa ? s.efficiencyBoostFa : s.efficiencyBoostEn}</p>
                <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1">
                  <span>{isFa ? s.categoryLabelFa : s.categoryLabelEn}</span>
                  <span className="text-purple-300">{s.usageCount} {isFa ? 'بار استفاده' : 'runs'}</span>
                </div>
              </div>
            ))}
          </div>
        </Surface>

        {/* Script Customizer & Live Output (7 Cols) */}
        <Surface className="lg:col-span-7 p-6 border border-slate-800 rounded-2xl bg-slate-900/80 space-y-6">
          {selectedScript ? (
            <div className="space-y-5 text-right rtl:text-right">
              <div className="border-b border-slate-800 pb-3 flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-white">{isFa ? selectedScript.titleFa : selectedScript.titleEn}</h3>
                  <span className="text-xs text-amber-400 font-medium">{isFa ? selectedScript.efficiencyBoostFa : selectedScript.efficiencyBoostEn}</span>
                </div>
                <span className="text-xs px-2.5 py-1 rounded bg-slate-950 border border-slate-800 text-purple-300 font-mono">
                  {selectedScript.recommendedModels.join(' • ')}
                </span>
              </div>

              {/* Dynamic Parameter Inputs */}
              {selectedScript.parameters.length > 0 && (
                <div className="space-y-3 p-4 bg-slate-950/80 rounded-xl border border-slate-800">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-300">
                    <Sliders className="w-3.5 h-3.5 text-amber-400" />
                    <span>{isFa ? 'شخصی‌سازی متغیرهای پرامپت (تنظیم با یک نگاه):' : 'Customize Variables:'}</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {selectedScript.parameters.map((p) => (
                      <div key={p.key} className="space-y-1">
                        <label className="text-[11px] text-slate-400 block">{isFa ? p.labelFa : p.labelEn}</label>
                        <input
                          type="text"
                          value={inputs[p.key] || ''}
                          onChange={(e) => handleInputChange(p.key, e.target.value)}
                          className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-white text-xs focus:outline-none focus:border-amber-500"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Live Resolved Prompt Box */}
              <div className="space-y-2">
                <span className="text-xs font-bold text-slate-300 block">{isFa ? 'پرامپت نهایی حل‌شده و آماده ارسال:' : 'Final Resolved Master Prompt:'}</span>
                <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 text-xs text-slate-200 leading-relaxed font-mono whitespace-pre-wrap max-h-[280px] overflow-y-auto">
                  {resolvedPrompt}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-3 pt-2">
                <Button
                  variant="primary"
                  onClick={handleCopy}
                  className="flex-1 py-3 flex items-center justify-center gap-2 bg-gradient-to-r from-amber-600 to-yellow-600 hover:from-amber-500 hover:to-yellow-500 text-slate-950 font-bold rounded-xl"
                >
                  {copied ? <Check className="w-4 h-4 text-emerald-950" /> : <Copy className="w-4 h-4" />}
                  <span>{copied ? (isFa ? 'پرامپت طلایی کپی شد!' : 'Copied to Clipboard!') : (isFa ? 'کپی پرامپت طلایی برای استفاده' : 'Copy Golden Prompt')}</span>
                </Button>
              </div>
            </div>
          ) : (
            <div className="py-20 text-center text-slate-400 text-xs">
              {isFa ? 'یک اسکریپت را از ستون انتخاب کنید.' : 'Select a script to configure.'}
            </div>
          )}
        </Surface>
      </div>
    </div>
  );
};

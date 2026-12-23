import React, { useCallback, useEffect, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Code,
   Cpu,
  FileText,
  Lock,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Terminal,
  Trash2,
  Users,
} from 'lucide-react';
import { apiClient, ApiClientError } from '../../lib/apiClient';
import type { Locale } from '../../types/tavana';

interface EngineeringCouncilPanelProps {
  locale: Locale;
  userTier: string;
  onNavigateToWallet: () => void;
}

export const EngineeringCouncilPanel: React.FC<EngineeringCouncilPanelProps> = ({
  locale,
  userTier,
  onNavigateToWallet,
}) => {
  const isFa = locale === 'fa';
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [overview, setOverview] = useState<Record<string, any> | null>(null);
  const [workspaces, setWorkspaces] = useState<Array<Record<string, any>>>([]);
  const [activeWorkspace, setActiveWorkspace] = useState<Record<string, any> | null>(null);

  // New workspace form
  const [newProjectName, setNewProjectName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newTierRequired, setNewTierRequired] = useState<'PLUS' | 'PRO'>('PLUS');

  // Chat input
  const [chatRole, setChatRole] = useState<'claude' | 'deepseek' | 'chatgpt'>('claude');
  const [chatMessage, setChatMessage] = useState('');

  // Inline delete confirmation (iframe-safe)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setStatusMsg(null);
    try {
      const [ov, wsp] = await Promise.all([
        apiClient.getCouncilOverview(),
        apiClient.listCouncilWorkspaces().catch(() => ({ count: 0, workspaces: [] })),
      ]);
      setOverview(ov);
      setWorkspaces(wsp.workspaces);
      if (wsp.workspaces.length > 0) {
        setActiveWorkspace((prev) => prev ?? wsp.workspaces[0]);
      }
    } catch (err) {
      setStatusMsg({
        kind: 'err',
        text: err instanceof ApiClientError ? err.message : err instanceof Error ? err.message : 'Failed to load council.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjectName.trim() || !newDescription.trim()) return;
    setStatusMsg(null);
    try {
      const res = await apiClient.createCouncilWorkspace({
        projectName: newProjectName,
        description: newDescription,
        tierRequired: newTierRequired,
      });
      setWorkspaces((prev) => [res.workspace, ...prev]);
      setActiveWorkspace(res.workspace);
      setNewProjectName('');
      setNewDescription('');
      setStatusMsg({ kind: 'ok', text: isFa ? 'فضای کاری شورای مهندسی ایجاد شد.' : 'Engineering workspace created.' });
    } catch (err) {
      setStatusMsg({
        kind: 'err',
        text: err instanceof ApiClientError ? err.message : err instanceof Error ? err.message : 'Failed to create workspace.',
      });
    }
  };

  const handleSelectWorkspace = async (id: string) => {
    try {
      const res = await apiClient.getCouncilWorkspace(id);
      setActiveWorkspace(res.workspace);
    } catch (err) {
      setStatusMsg({
        kind: 'err',
        text: err instanceof ApiClientError ? err.message : 'Failed to fetch workspace detail.',
      });
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace || !chatMessage.trim()) return;
    setStatusMsg(null);
    try {
      const res = await apiClient.interactWithCouncil(activeWorkspace.id, {
        roleCode: chatRole,
        message: chatMessage,
      });
      setActiveWorkspace(res.workspace);
      setChatMessage('');
      setStatusMsg({ kind: 'ok', text: isFa ? 'پاسخ شورا دریافت شد.' : 'Council response received.' });
    } catch (err) {
      setStatusMsg({
        kind: 'err',
        text: err instanceof ApiClientError ? err.message : err instanceof Error ? err.message : 'Chat interaction failed.',
      });
    }
  };

  const handleRunReview = async () => {
    if (!activeWorkspace) return;
    setStatusMsg(null);
    try {
      const res = await apiClient.runCouncilReview(activeWorkspace.id);
      setActiveWorkspace(res.workspace);
      setStatusMsg({ kind: 'ok', text: isFa ? 'ممیزی جامع ۳‌لایه با موفقیت انجام شد.' : 'Multi-model council review complete.' });
    } catch (err) {
      setStatusMsg({
        kind: 'err',
        text: err instanceof ApiClientError ? err.message : err instanceof Error ? err.message : 'Council review failed.',
      });
    }
  };

  const handleDeleteWorkspace = async (id: string) => {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    setConfirmDeleteId(null);
    try {
      await apiClient.deleteCouncilWorkspace(id);
      setWorkspaces((prev) => prev.filter((w) => w.id !== id));
      if (activeWorkspace?.id === id) {
        setActiveWorkspace(null);
      }
      setStatusMsg({ kind: 'ok', text: isFa ? 'فضای کاری حذف شد.' : 'Workspace deleted.' });
    } catch (err) {
      setStatusMsg({
        kind: 'err',
        text: err instanceof ApiClientError ? err.message : 'Delete failed.',
      });
    }
  };

  return (
    <div className="space-y-6 text-[#C6D2EA]">
      {/* Header Banner */}
      <div className="rounded-2xl border border-white/[0.08] bg-gradient-to-r from-[#7C5CFF]/15 via-[#0B1220] to-[#7C5CFF]/10 p-6 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-md bg-[#7C5CFF]/30 px-2 py-0.5 text-[11px] font-semibold text-[#C4B5FD]">
                {isFa ? 'اسکریپت ۲۰: شورای مهندسی AIinALL' : 'Script 20: Engineering Council'}
              </span>
              <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                {isFa ? 'آفرینا + شهر تناوا' : 'Afrina + Tavana City'}
              </span>
            </div>
            <h1 className="text-xl font-bold text-white mt-2">
              {isFa ? 'کلود · دیپ‌سیک · چت‌گپ (شورای توسعه محصول و نرم‌افزار)' : 'Claude · DeepSeek · ChatGPT (Software & Product Council)'}
            </h1>
            <p className="text-xs text-[#9BA9C6] mt-1 max-w-2xl">
              {overview?.aiGatewayStatus === 'LIVE'
                ? isFa
                  ? 'درگاه هوش مصنوعی زنده متصل است؛ پاسخ‌ها از طریق ارائه‌دهنده فعال ثبت و ذخیره می‌شوند.'
                  : 'Live AI Gateway connected; responses execute through the active provider and persist per user.'
                : isFa
                  ? 'در دست کدنویسی / پیش‌نمایش آفلاین: تا زمان تنظیم کلید API در سرور، درخواست‌ها بدون خروجی جعلی ذخیره می‌شوند.'
                  : 'In development / offline preview: requests persist per user without fabricated live model outputs until an API key is configured.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full border border-white/[0.1] bg-white/[0.04] px-3 py-1 text-xs text-white">
              {isFa ? `سطح اشتراک: ${userTier}` : `Tier: ${userTier}`}
            </span>
          </div>
        </div>
      </div>

      {statusMsg && (
        <div
          className={`rounded-xl border p-3.5 text-xs ${
            statusMsg.kind === 'ok'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-100'
              : 'border-amber-500/30 bg-amber-500/10 text-amber-100'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* Council Members Grid */}
      {overview && (
        <div className="grid gap-4 sm:grid-cols-3">
          {(overview.roles ?? []).map((r: any) => (
            <div
              key={r.code}
              className={`rounded-xl border p-4 space-y-2 ${
                r.entitledForUser
                  ? 'border-white/[0.1] bg-white/[0.03]'
                  : 'border-amber-500/30 bg-amber-500/5 opacity-80'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#A78BFA]">{r.providerFamily}</span>
                <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${r.entitledForUser ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'}`}>
                  {r.minTier}
                </span>
              </div>
              <p className="text-sm font-bold text-white">{isFa ? r.nameFa : r.nameEn}</p>
              <p className="text-[11px] text-[#9BA9C6] leading-relaxed">{isFa ? r.responsibilityFa : r.responsibilityEn}</p>
            </div>
          ))}
        </div>
      )}

      {/* Main Workspace Section */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left Col: Workspaces List & Creator */}
        <div className="space-y-4">
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4 space-y-4">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Terminal className="h-4 w-4 text-[#A78BFA]" />
              {isFa ? 'ایجاد پروژه و فضای کاری جدید' : 'Create Engineering Workspace'}
            </h3>
            <form onSubmit={handleCreateWorkspace} className="space-y-3 text-xs">
              <div>
                <label className="text-[#9BA9C6]">{isFa ? 'نام پروژه یا محصول' : 'Project Name'}</label>
                <input
                  type="text"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  placeholder={isFa ? 'مثلاً صرافی ارز دیجیتال یا هوش مصنوعی پزشکی' : 'e.g. Fintech App or Medical AI'}
                  className="w-full mt-1 rounded-lg border border-white/[0.1] bg-[#0B1220] p-2.5 text-white"
                />
              </div>
              <div>
                <label className="text-[#9BA9C6]">{isFa ? 'شرح و نیازمندی‌ها' : 'Description & Goals'}</label>
                <textarea
                  rows={3}
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder={isFa ? 'شرح مختصر اهداف و فناوری‌های مدنظر...' : 'Short description and tech stack...'}
                  className="w-full mt-1 rounded-lg border border-white/[0.1] bg-[#0B1220] p-2.5 text-white"
                />
              </div>
              <div>
                <label className="text-[#9BA9C6]">{isFa ? 'سطح شورا (Plus / Pro)' : 'Council Tier'}</label>
                <select
                  value={newTierRequired}
                  onChange={(e) => setNewTierRequired(e.target.value as 'PLUS' | 'PRO')}
                  className="w-full mt-1 rounded-lg border border-white/[0.1] bg-[#0B1220] p-2.5 text-white"
                >
                  <option value="PLUS">{isFa ? 'Plus (کلود + دیپ‌سیک)' : 'Plus (Claude + DeepSeek)'}</option>
                  <option value="PRO">{isFa ? 'Pro (شورا کامل + چت‌گپ)' : 'Pro (Full Council + ChatGPT)'}</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={!newProjectName.trim() || !newDescription.trim()}
                className="w-full min-h-[38px] rounded-lg bg-[#7C5CFF] font-semibold text-white disabled:opacity-50 cursor-pointer"
              >
                {isFa ? 'راه‌اندازی فضای کاری شورا' : 'Initialize Council Workspace'}
              </button>
            </form>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4 space-y-3">
            <h3 className="text-sm font-semibold text-white flex items-center justify-between">
              <span>{isFa ? 'فضانشین‌های پروژه‌های شما' : 'Your Workspaces'}</span>
              <span className="text-xs text-[#A78BFA]">{workspaces.length}</span>
            </h3>
            <div className="space-y-2 max-h-[320px] overflow-y-auto">
              {workspaces.map((w) => (
                <div
                  key={w.id}
                  onClick={() => handleSelectWorkspace(w.id)}
                  className={`flex items-center justify-between rounded-lg border p-3 text-start transition-colors cursor-pointer ${
                    activeWorkspace?.id === w.id
                      ? 'border-[#7C5CFF] bg-[#7C5CFF]/20 text-white'
                      : 'border-white/[0.06] bg-white/[0.02] text-[#9BA9C6] hover:bg-white/[0.04]'
                  }`}
                >
                  <div>
                    <p className="font-semibold text-white text-xs">{w.projectName}</p>
                    <p className="text-[10px] text-[#8A99BA] line-clamp-1">{w.description}</p>
                  </div>
                  {confirmDeleteId === w.id ? (
                    <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => handleDeleteWorkspace(w.id)}
                        className="rounded bg-rose-500/20 px-2 py-1 text-[10px] font-semibold text-rose-200 hover:bg-rose-500/30 cursor-pointer"
                      >
                        {isFa ? 'تأیید حذف' : 'Confirm'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded bg-white/[0.06] px-2 py-1 text-[10px] text-[#CBD5E1] hover:bg-white/[0.12] cursor-pointer"
                      >
                        {isFa ? 'لغو' : 'Cancel'}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteWorkspace(w.id);
                      }}
                      className="text-rose-400 hover:text-rose-300 p-1 cursor-pointer"
                      title={isFa ? 'حذف فضای کاری' : 'Delete workspace'}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
              {workspaces.length === 0 && (
                <p className="text-xs text-[#8A99BA] text-center py-4">
                  {isFa ? 'هنوز فضای کاری ایجاد نشده است.' : 'No workspaces created yet.'}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Right 2 Cols: Active Workspace Orchestration & Chat */}
        <div className="lg:col-span-2 space-y-4">
          {activeWorkspace ? (
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-[#7C5CFF]/20 px-2 py-0.5 text-[10px] font-semibold text-[#C4B5FD]">
                      {activeWorkspace.tierRequired} COUNCIL
                    </span>
                    <h2 className="text-lg font-bold text-white">{activeWorkspace.projectName}</h2>
                  </div>
                  <p className="text-xs text-[#9BA9C6] mt-1">{activeWorkspace.description}</p>
                </div>
                <button
                  type="button"
                  onClick={handleRunReview}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white shadow hover:bg-emerald-500 cursor-pointer"
                >
                  <ShieldCheck className="h-4 w-4" />
                  {isFa ? 'اجرای ممیزی جامع شورا (Pro)' : 'Run Multi-Model Audit (Pro)'}
                </button>
              </div>

              {/* Tasks & Contributions */}
              <div className="grid gap-4 sm:grid-cols-2 text-xs">
                <div className="rounded-lg border border-white/[0.06] bg-[#0B1220] p-3 space-y-2">
                  <p className="font-semibold text-white">{isFa ? 'وظایف مهندسی فعال' : 'Active Engineering Tasks'}</p>
                  <div className="space-y-1.5">
                    {(activeWorkspace.tasks ?? []).map((t: any) => (
                      <div key={t.id} className="flex items-center justify-between text-[11px]">
                        <span className="text-[#C6D2EA]">{t.title}</span>
                        <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-[#A78BFA]">{t.assignedModel}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-lg border border-white/[0.06] bg-[#0B1220] p-3 space-y-2">
                  <p className="font-semibold text-white">{isFa ? 'مشارکت مدل‌های شورا' : 'Council Model Contributions'}</p>
                  <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
                    <div className="rounded bg-white/[0.03] p-2">
                      <p className="text-white font-bold">{activeWorkspace.modelContributions?.claude ?? 0}</p>
                      <p className="text-[10px] text-[#9BA9C6]">Claude</p>
                    </div>
                    <div className="rounded bg-white/[0.03] p-2">
                      <p className="text-white font-bold">{activeWorkspace.modelContributions?.deepseek ?? 0}</p>
                      <p className="text-[10px] text-[#9BA9C6]">DeepSeek</p>
                    </div>
                    <div className="rounded bg-white/[0.03] p-2">
                      <p className="text-white font-bold">{activeWorkspace.modelContributions?.chatgpt ?? 0}</p>
                      <p className="text-[10px] text-[#9BA9C6]">ChatGPT</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Messages / Conversation History */}
              <div className="space-y-3">
                <h4 className="text-xs font-semibold text-white">
                  {isFa ? 'تاریخچه گفت‌وگو و ارکستراسیون شورا' : 'Council Orchestration History'}
                </h4>
                <div className="space-y-2.5 max-h-[360px] overflow-y-auto rounded-lg border border-white/[0.06] bg-[#0B1220] p-4 text-xs">
                  {(activeWorkspace.messages ?? []).map((m: any) => (
                    <div
                      key={m.id}
                      className={`rounded-lg p-3 space-y-1 ${
                        m.roleCode === 'user'
                          ? 'bg-[#7C5CFF]/15 border border-[#7C5CFF]/30 ml-8'
                          : 'bg-white/[0.03] border border-white/[0.05] mr-8'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10px] text-[#A78BFA]">
                        <span className="font-bold uppercase">{m.roleCode}</span>
                        <span>{new Date(m.createdAt).toLocaleTimeString()}</span>
                      </div>
                      <p className="text-white whitespace-pre-wrap leading-relaxed">{m.content}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Chat Input */}
              <form onSubmit={handleSendChat} className="space-y-3 pt-2">
                <div className="flex items-center gap-3">
                  <label className="text-xs text-[#9BA9C6]">{isFa ? 'مخاطب قرار دادن نقش:' : 'Target Council Role:'}</label>
                  <select
                    value={chatRole}
                    onChange={(e) => setChatRole(e.target.value as any)}
                    className="rounded-lg border border-white/[0.1] bg-[#0B1220] px-3 py-1.5 text-xs text-white"
                  >
                    <option value="claude">{isFa ? 'کلود (مهندس پیاده‌سازی)' : 'Claude (Developer)'}</option>
                    <option value="deepseek">{isFa ? 'دیپ‌سیک (تحلیلگر فنی)' : 'DeepSeek (Analyst)'}</option>
                    <option value="chatgpt">{isFa ? 'چت‌گپ (ممیز کیفیت)' : 'ChatGPT (Auditor)'}</option>
                  </select>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={chatMessage}
                    onChange={(e) => setChatMessage(e.target.value)}
                    placeholder={isFa ? 'دستور یا سوال مهندسی خود را بنویسید...' : 'Enter your engineering instruction or query...'}
                    className="flex-1 rounded-lg border border-white/[0.1] bg-[#0B1220] p-3 text-xs text-white"
                  />
                  <button
                    type="submit"
                    disabled={!chatMessage.trim()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#7C5CFF] px-4 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                  >
                    <Send className="h-4 w-4" />
                    {isFa ? 'ارسال' : 'Send'}
                  </button>
                </div>
              </form>

              {/* Ecosystem IP & Exit Rights Notice */}
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 text-[11px] text-emerald-200/90 space-y-1">
                <p className="font-semibold flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  {isFa ? 'سیاست مالکیت و حقوق انحصاری کاربر' : 'User Ownership & IP Policy'}
                </p>
                <p>
                  {isFa
                    ? activeWorkspace.ecosystemPolicy?.userRightsFa
                    : activeWorkspace.ecosystemPolicy?.userRightsEn}
                </p>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.02] p-12 text-center">
              <Cpu className="h-10 w-10 text-[#A78BFA] mb-3" />
              <p className="text-sm font-semibold text-white">
                {isFa ? 'هیچ فضای کاری انتخابی وجود ندارد' : 'No Workspace Selected'}
              </p>
              <p className="text-xs text-[#9BA9C6] mt-1">
                {isFa ? 'لطفاً از ستون سمت چپ یک پروژه ایجاد کنید یا انتخاب نمایید.' : 'Please create or select an engineering workspace from the left panel.'}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

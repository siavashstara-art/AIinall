import React, { useCallback, useEffect, useState } from 'react';
import { Code2 } from 'lucide-react';
import type { CopyDictionary } from '../../i18n/translations';
import { ApiClientError, apiClient } from '../../lib/apiClient';
import type { CodeStudioTierPolicyDto, SubscriptionTierCode } from '../../types/tavana';
import { Button } from '../design-system/Button';
import { Surface } from '../design-system/Surface';

interface AdminCodeStudioPanelProps {
  t: CopyDictionary;
  onRefreshWorkspace: () => void;
}

const TIERS: SubscriptionTierCode[] = ['FREE', 'BASIC_GO', 'PLUS', 'PRO'];
const MODEL_OPTIONS = ['tavana-fast-lite', 'tavana-balanced-core', 'tavana-quality-pro'];

export const AdminCodeStudioPanel: React.FC<AdminCodeStudioPanelProps> = ({
  t,
  onRefreshWorkspace,
}) => {
  const [policies, setPolicies] = useState<CodeStudioTierPolicyDto[]>([]);
  const [selectedTier, setSelectedTier] = useState<SubscriptionTierCode>('PLUS');
  const [enabled, setEnabled] = useState(true);
  const [maxWorkspaces, setMaxWorkspaces] = useState('5');
  const [maxRepoSizeMb, setMaxRepoSizeMb] = useState('50');
  const [maxSessionsPerDay, setMaxSessionsPerDay] = useState('25');
  const [maxSandboxRunsPerDay, setMaxSandboxRunsPerDay] = useState('40');
  const [maxRunTimeoutSec, setMaxRunTimeoutSec] = useState('30');
  const [maxParallelTasks, setMaxParallelTasks] = useState('1');
  const [priorityWeight, setPriorityWeight] = useState('50');
  const [webResearchEnabled, setWebResearchEnabled] = useState(true);
  const [githubEnabled, setGithubEnabled] = useState(true);
  const [allowedModels, setAllowedModels] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const hydrate = useCallback((p: CodeStudioTierPolicyDto) => {
    setEnabled(p.enabled);
    setMaxWorkspaces(String(p.maxWorkspaces));
    setMaxRepoSizeMb(String(p.maxRepoSizeMb));
    setMaxSessionsPerDay(String(p.maxSessionsPerDay));
    setMaxSandboxRunsPerDay(String(p.maxSandboxRunsPerDay));
    setMaxRunTimeoutSec(String(p.maxRunTimeoutSec));
    setMaxParallelTasks(String(p.maxParallelTasks));
    setPriorityWeight(String(p.priorityWeight));
    setWebResearchEnabled(p.webResearchEnabled);
    setGithubEnabled(p.githubEnabled);
    setAllowedModels([...p.allowedModelCodes]);
  }, []);

  useEffect(() => {
    let active = true;
    void apiClient
      .listAdminCodeStudioPolicies()
      .then((res) => {
        if (!active) return;
        setPolicies(res.policies);
        const initial =
          res.policies.find((p) => p.tierCode === selectedTier) ?? res.policies[0];
        if (initial) {
          setSelectedTier(initial.tierCode);
          hydrate(initial);
        }
      })
      .catch(() => {
        // Non-admin handled silently
      });
    return () => {
      active = false;
    };
  }, [hydrate, selectedTier]);

  const handleSelectTier = (tier: SubscriptionTierCode) => {
    setSelectedTier(tier);
    setFeedback(null);
    const match = policies.find((p) => p.tierCode === tier);
    if (match) hydrate(match);
  };

  const toggleModel = (code: string) => {
    setAllowedModels((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code],
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setFeedback(null);
    setIsSaving(true);
    try {
      const { policy } = await apiClient.updateAdminCodeStudioPolicy(selectedTier, {
        enabled,
        maxWorkspaces: Number(maxWorkspaces),
        maxRepoSizeMb: Number(maxRepoSizeMb),
        maxSessionsPerDay: Number(maxSessionsPerDay),
        maxSandboxRunsPerDay: Number(maxSandboxRunsPerDay),
        maxRunTimeoutSec: Number(maxRunTimeoutSec),
        maxParallelTasks: Number(maxParallelTasks),
        priorityWeight: Number(priorityWeight),
        webResearchEnabled,
        githubEnabled,
        allowedModelCodes: allowedModels,
      });
      setPolicies((prev) => prev.map((p) => (p.tierCode === policy.tierCode ? policy : p)));
      hydrate(policy);
      setFeedback({ type: 'ok', text: t.codeStudio.adminSavedMessage });
      onRefreshWorkspace();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof ApiClientError ? err.payload.message : t.chat.statusError,
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Surface variant="solid" className="p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Code2 className="h-4 w-4 text-[#2DD4BF]" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-[#EEF3FC]">{t.codeStudio.adminTitle}</h2>
          </div>
          <p className="text-xs leading-6 text-[#8A99BA]">{t.codeStudio.adminSubtitle}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {TIERS.map((tier) => (
          <button
            key={tier}
            type="button"
            onClick={() => handleSelectTier(tier)}
            className={`min-h-[38px] rounded-xl border px-3 text-xs font-medium cursor-pointer transition-colors ${
              selectedTier === tier
                ? 'border-[#2DD4BF]/60 bg-[#2DD4BF]/15 text-white'
                : 'border-white/[0.08] bg-white/[0.02] text-[#9BA9C6] hover:bg-white/[0.05]'
            }`}
          >
            {tier}
          </button>
        ))}
      </div>

      <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
        <div className="flex flex-wrap gap-5 text-xs text-[#DCE6FA]">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="h-4 w-4 accent-[#7C5CFF]"
            />
            <span>{t.codeStudio.adminEnabled}</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={webResearchEnabled}
              onChange={(e) => setWebResearchEnabled(e.target.checked)}
              className="h-4 w-4 accent-[#7C5CFF]"
            />
            <span>{t.codeStudio.adminWebResearch}</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={githubEnabled}
              onChange={(e) => setGithubEnabled(e.target.checked)}
              className="h-4 w-4 accent-[#7C5CFF]"
            />
            <span>{t.codeStudio.adminGitHub}</span>
          </label>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: t.codeStudio.adminMaxWorkspaces, val: maxWorkspaces, set: setMaxWorkspaces },
            { label: t.codeStudio.adminMaxRepoMb, val: maxRepoSizeMb, set: setMaxRepoSizeMb },
            { label: t.codeStudio.adminSessionsPerDay, val: maxSessionsPerDay, set: setMaxSessionsPerDay },
            { label: t.codeStudio.adminRunsPerDay, val: maxSandboxRunsPerDay, set: setMaxSandboxRunsPerDay },
            { label: t.codeStudio.adminTimeoutSec, val: maxRunTimeoutSec, set: setMaxRunTimeoutSec },
            { label: t.codeStudio.adminParallelTasks, val: maxParallelTasks, set: setMaxParallelTasks },
            { label: t.codeStudio.adminPriority, val: priorityWeight, set: setPriorityWeight },
          ].map((field) => (
            <label key={field.label} className="space-y-1">
              <span className="block text-[11px] text-[#8A99BA]">{field.label}</span>
              <input
                type="number"
                min={0}
                value={field.val}
                onChange={(e) => field.set(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-white/[0.1] bg-[#080E1B] px-3 text-xs text-[#F1F5FD] bidi-ltr"
              />
            </label>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          {MODEL_OPTIONS.map((code) => {
            const active = allowedModels.includes(code);
            return (
              <button
                key={code}
                type="button"
                onClick={() => toggleModel(code)}
                className={`min-h-[34px] rounded-lg border px-2.5 text-[11px] font-mono cursor-pointer transition-colors ${
                  active
                    ? 'border-[#7C5CFF]/60 bg-[#7C5CFF]/20 text-white'
                    : 'border-white/[0.08] bg-white/[0.02] text-[#7D8EAE]'
                }`}
              >
                {code}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="primary" size="md" disabled={isSaving}>
            {isSaving ? t.saving : t.codeStudio.adminSaveButton}
          </Button>
          {feedback && (
            <span className={`text-xs ${feedback.type === 'ok' ? 'text-[#2DD4BF]' : 'text-rose-400'}`}>
              {feedback.text}
            </span>
          )}
        </div>
      </form>
    </Surface>
  );
};

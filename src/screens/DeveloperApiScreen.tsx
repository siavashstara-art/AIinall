import React, { useState } from 'react';
import { Check, Copy, KeyRound, Pause, Play, RefreshCw, ShieldAlert, Trash2 } from 'lucide-react';
import { formatBigIntMinor, formatInt, type CopyDictionary } from '../i18n/translations';
import { ApiClientError, apiClient } from '../lib/apiClient';
import type { ApiKeyDto, Locale, UsageSummaryDto } from '../types/tavana';
import { BidiText } from '../components/design-system/BidiText';
import { Button } from '../components/design-system/Button';
import { CodeBlock } from '../components/design-system/CodeBlock';
import { StatusText } from '../components/design-system/StatusText';
import { Surface } from '../components/design-system/Surface';

interface DeveloperApiScreenProps {
  locale: Locale;
  t: CopyDictionary;
  apiKeys: ApiKeyDto[];
  usage: UsageSummaryDto | null;
  isLoading: boolean;
  onRefresh: () => void;
  onKeyCreated: (key: ApiKeyDto) => void;
  onKeyUpdated: (key: ApiKeyDto) => void;
}

export const DeveloperApiScreen: React.FC<DeveloperApiScreenProps> = ({
  locale,
  t,
  apiKeys,
  usage,
  isLoading,
  onRefresh,
  onKeyCreated,
  onKeyUpdated,
}) => {
  const [name, setName] = useState('');
  const [rateLimitRpm, setRateLimitRpm] = useState('30');
  const [spendCapMinor, setSpendCapMinor] = useState('250000');
  const [isCreating, setIsCreating] = useState(false);
  const [mutatingKeyId, setMutatingKeyId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [oneTimeSecret, setOneTimeSecret] = useState<string | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCreating) return;
    setErrorMessage(null);

    const trimmedName = name.trim();
    const parsedRpm = Number(rateLimitRpm);
    const trimmedCap = spendCapMinor.trim();

    if (trimmedName.length < 2) {
      setErrorMessage(t.developer.keyNamePlaceholder);
      return;
    }
    if (!Number.isInteger(parsedRpm) || parsedRpm < 1 || parsedRpm > 600) {
      setErrorMessage('Rate limit must be an integer between 1 and 600 RPM.');
      return;
    }
    if (!/^\d+$/.test(trimmedCap)) {
      setErrorMessage('Spend cap must be a non-negative integer.');
      return;
    }

    setIsCreating(true);
    try {
      const result = await apiClient.createApiKey({
        name: trimmedName,
        rateLimitRpm: parsedRpm,
        spendCapMinor: trimmedCap,
      });
      onKeyCreated(result.apiKey);
      setOneTimeSecret(result.secretKeyOnce);
      setCopiedSecret(false);
      setName('');
    } catch (err) {
      setErrorMessage(err instanceof ApiClientError ? err.payload.message : t.chat.statusError);
    } finally {
      setIsCreating(false);
    }
  };

  const handleStatusChange = async (id: string, status: 'ACTIVE' | 'PAUSED' | 'REVOKED') => {
    if (mutatingKeyId) return;
    setErrorMessage(null);
    setMutatingKeyId(id);
    try {
      const result = await apiClient.updateApiKey(id, { status });
      onKeyUpdated(result.apiKey);
    } catch (err) {
      setErrorMessage(err instanceof ApiClientError ? err.payload.message : t.chat.statusError);
    } finally {
      setMutatingKeyId(null);
    }
  };

  const handleCopySecret = async () => {
    if (!oneTimeSecret) return;
    try {
      await navigator.clipboard.writeText(oneTimeSecret);
      setCopiedSecret(true);
    } catch {
      setCopiedSecret(false);
    }
  };

  const curlTemplate = `curl -X POST "${typeof window !== 'undefined' ? window.location.origin : 'https://api.tavana.ai'}/api/v1/chat" \\
  -H "Authorization: Bearer tvn_live_REPLACE_WITH_YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -H "Idempotency-Key: req-unique-uuid-001" \\
  -d '{
    "profile": "BALANCED",
    "maxOutputTokens": 1024,
    "stream": false,
    "messages": [{ "role": "user", "text": "Hello TAVANA AI" }]
  }'`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-bold text-[#F8FAFF]">{t.developer.title}</h1>
          <p className="text-xs sm:text-sm text-[#8A99BA]">{t.developer.subtitle}</p>
        </div>
        <Button variant="secondary" size="sm" onClick={onRefresh} disabled={isLoading}>
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{t.retry}</span>
        </Button>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-[#FB7185]/35 bg-[#FB7185]/10 px-4 py-3 text-xs text-[#FECDD3]"
        >
          {errorMessage}
        </div>
      )}

      {/* One-time Secret Key Banner */}
      {oneTimeSecret && (
        <Surface variant="glass" className="border-[#2DD4BF]/40 p-5 space-y-3">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#2DD4BF]" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[#F8FAFF]">{t.developer.oneTimeSecretTitle}</p>
              <p className="text-xs leading-6 text-[#9BA9C6]">{t.developer.oneTimeSecretWarning}</p>
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <code
              dir="ltr"
              className="bidi-ltr flex-1 overflow-x-auto rounded-xl border border-white/[0.1] bg-[#060A13] px-3.5 py-2.5 font-mono text-xs text-[#5EEAD4]"
            >
              {oneTimeSecret}
            </code>
            <div className="flex items-center gap-2">
              <Button variant="turquoise" size="sm" onClick={() => void handleCopySecret()}>
                {copiedSecret ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                <span>{copiedSecret ? t.chat.copied : t.chat.copy}</span>
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setOneTimeSecret(null)}>
                {t.close}
              </Button>
            </div>
          </div>
        </Surface>
      )}

      {/* Create Key Form */}
      <Surface variant="glass" className="p-5 space-y-4">
        <h2 className="text-sm font-semibold text-[#EEF3FC]">{t.developer.createKeyHeading}</h2>
        <form onSubmit={handleCreate} className="grid grid-cols-1 gap-4 sm:grid-cols-12 sm:items-end">
          <div className="sm:col-span-5 space-y-1.5">
            <label htmlFor="api-key-name" className="block text-xs font-medium text-[#CBD7EE]">
              {t.developer.keyNameLabel}
            </label>
            <input
              id="api-key-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t.developer.keyNamePlaceholder}
              className="min-h-[44px] w-full rounded-xl border border-white/[0.1] bg-[#080E1B] px-3.5 text-sm text-[#F1F5FD] focus:border-[#7C5CFF] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2 space-y-1.5">
            <label htmlFor="api-key-rpm" className="block text-xs font-medium text-[#CBD7EE]">
              {t.developer.rateLimitLabel}
            </label>
            <input
              id="api-key-rpm"
              type="number"
              min={1}
              max={600}
              dir="ltr"
              value={rateLimitRpm}
              onChange={(e) => setRateLimitRpm(e.target.value)}
              className="bidi-ltr min-h-[44px] w-full rounded-xl border border-white/[0.1] bg-[#080E1B] px-3 text-left text-sm text-[#F1F5FD] focus:border-[#7C5CFF] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-3 space-y-1.5">
            <label htmlFor="api-key-cap" className="block text-xs font-medium text-[#CBD7EE]">
              {t.developer.spendCapLabel}
            </label>
            <input
              id="api-key-cap"
              type="text"
              inputMode="numeric"
              dir="ltr"
              value={spendCapMinor}
              onChange={(e) => setSpendCapMinor(e.target.value)}
              className="bidi-ltr min-h-[44px] w-full rounded-xl border border-white/[0.1] bg-[#080E1B] px-3 text-left text-sm text-[#F1F5FD] focus:border-[#7C5CFF] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <Button type="submit" variant="primary" size="md" fullWidth disabled={isCreating}>
              {isCreating ? t.saving : t.developer.createKeyButton}
            </Button>
          </div>
        </form>
      </Surface>

      {/* Registered Keys List */}
      <section className="space-y-3">
        <h2 className="text-sm sm:text-base font-semibold text-[#EEF3FC]">
          {t.developer.keysListTitle}
        </h2>
        {apiKeys.length === 0 ? (
          <Surface variant="subtle" className="p-8 text-center space-y-2">
            <KeyRound className="mx-auto h-6 w-6 text-[#7384A8]" aria-hidden="true" />
            <p className="text-xs sm:text-sm text-[#8A99BA]">{t.developer.emptyKeys}</p>
          </Surface>
        ) : (
          <div className="space-y-3">
            {apiKeys.map((key) => {
              const busy = mutatingKeyId === key.id;
              return (
                <Surface
                  key={key.id}
                  variant="solid"
                  className="p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-sm font-semibold text-[#F8FAFF]">{key.name}</span>
                      <BidiText className="text-xs text-[#A78BFA]">{key.keyPrefix}</BidiText>
                      <StatusText
                        tone={
                          key.status === 'ACTIVE'
                            ? 'positive'
                            : key.status === 'PAUSED'
                              ? 'pending'
                              : 'negative'
                        }
                        label={t.developer.statusLabels[key.status]}
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#8A99BA]">
                      <span>
                        <BidiText className="text-[#CBD7EE]">{key.rateLimitRpm}</BidiText>{' '}
                        {t.developer.rpmUnit}
                      </span>
                      <span>
                        {t.developer.spentOfCap}:{' '}
                        <BidiText className="text-[#2DD4BF]">
                          {formatBigIntMinor(key.spentMinor, locale)}
                        </BidiText>{' '}
                        /{' '}
                        <BidiText className="text-[#CBD7EE]">
                          {formatBigIntMinor(key.spendCapMinor, locale)}
                        </BidiText>{' '}
                        {t.currencyUnit}
                      </span>
                    </div>
                  </div>

                  {key.status !== 'REVOKED' && (
                    <div className="flex flex-wrap items-center gap-2">
                      {key.status === 'ACTIVE' ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busy}
                          onClick={() => void handleStatusChange(key.id, 'PAUSED')}
                        >
                          <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t.developer.pauseKey}</span>
                        </Button>
                      ) : (
                        <Button
                          variant="turquoise"
                          size="sm"
                          disabled={busy}
                          onClick={() => void handleStatusChange(key.id, 'ACTIVE')}
                        >
                          <Play className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t.developer.activateKey}</span>
                        </Button>
                      )}
                      <Button
                        variant="danger"
                        size="sm"
                        disabled={busy}
                        onClick={() => void handleStatusChange(key.id, 'REVOKED')}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t.developer.revokeKey}</span>
                      </Button>
                    </div>
                  )}
                </Surface>
              );
            })}
          </div>
        )}
      </section>

      {/* Recorded Usage */}
      <section className="space-y-3">
        <h2 className="text-sm sm:text-base font-semibold text-[#EEF3FC]">
          {t.developer.usageSectionTitle}
        </h2>
        {!usage || usage.records.length === 0 ? (
          <Surface variant="subtle" className="p-6 text-center text-xs sm:text-sm text-[#8A99BA]">
            {t.developer.emptyUsage}
          </Surface>
        ) : (
          <Surface variant="solid" className="divide-y divide-white/[0.06] overflow-hidden">
            {usage.records.map((rec) => (
              <div
                key={rec.id}
                className="flex flex-col gap-1.5 p-4 sm:flex-row sm:items-center sm:justify-between text-xs"
              >
                <div className="space-y-0.5">
                  <BidiText className="font-medium text-[#EEF3FC]">{rec.modelId}</BidiText>
                  <p className="text-[#8A99BA]">
                    {formatInt(rec.totalTokens, locale)} tokens · {rec.meteringStatus}
                  </p>
                </div>
                <div className="text-end">
                  <BidiText className="font-semibold text-[#2DD4BF]">
                    {formatBigIntMinor(rec.billedAmountMinor, locale)}
                  </BidiText>{' '}
                  <span className="text-[#8A99BA]">{t.currencyUnit}</span>
                </div>
              </div>
            ))}
          </Surface>
        )}
      </section>

      {/* API Template */}
      <section className="space-y-2">
        <h2 className="text-sm sm:text-base font-semibold text-[#EEF3FC]">
          {t.developer.curlHeading}
        </h2>
        <CodeBlock
          language="bash"
          code={curlTemplate}
          copyLabel={t.chat.copy}
          copiedLabel={t.chat.copied}
        />
      </section>
    </div>
  );
};

import React, { useEffect, useRef, useState } from 'react';
import { GitCompareArrows, Send, Square } from 'lucide-react';
import { formatBigIntMinor, type CopyDictionary } from '../i18n/translations';
import { ApiClientError, apiClient } from '../lib/apiClient';
import type { ApiErrorPayload, BackendModelDto, Locale } from '../types/tavana';
import { BidiText } from '../components/design-system/BidiText';
import { Button } from '../components/design-system/Button';
import { NoticeBanner } from '../components/design-system/NoticeBanner';
import { StatusText } from '../components/design-system/StatusText';
import { Surface } from '../components/design-system/Surface';

interface CompareScreenProps {
  locale: Locale;
  t: CopyDictionary;
  models: BackendModelDto[];
  maxOutputTokens: number;
}

interface CompareResultState {
  prompt: string;
  modelA: string;
  modelB: string;
  status: 'provider-unavailable' | 'error' | 'aborted';
  message: string;
  correlationId?: string;
  preflight?: ApiErrorPayload['preflight'];
}

export const CompareScreen: React.FC<CompareScreenProps> = ({
  locale,
  t,
  models,
  maxOutputTokens,
}) => {
  const [modelA, setModelA] = useState<string>('');
  const [modelB, setModelB] = useState<string>('');
  const [prompt, setPrompt] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<CompareResultState | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (models.length >= 2) {
      if (!modelA || !models.some((m) => m.code === modelA)) {
        setModelA(models[0].code);
      }
      if (!modelB || !models.some((m) => m.code === modelB) || modelB === modelA) {
        const second = models.find((m) => m.code !== (modelA || models[0].code));
        if (second) setModelB(second.code);
      }
    } else if (models.length === 1 && !modelA) {
      setModelA(models[0].code);
    }
  }, [models, modelA, modelB]);

  const handleStop = () => {
    abortRef.current?.abort();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setValidationError(null);

    const trimmed = prompt.trim();
    if (!trimmed) {
      setValidationError(t.compare.emptyPromptError);
      return;
    }
    if (!modelA || !modelB || modelA === modelB) {
      setValidationError(t.compare.distinctError);
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setIsSubmitting(true);

    const idempotencyKey =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? `cmp-${crypto.randomUUID()}`
        : `cmp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    try {
      await apiClient.submitCompare(
        {
          modelCodes: [modelA, modelB],
          maxOutputTokens,
          prompt: trimmed,
        },
        idempotencyKey,
        controller.signal,
      );
      setResult({
        prompt: trimmed,
        modelA,
        modelB,
        status: 'provider-unavailable',
        message: t.compare.providerUnavailableNote,
      });
    } catch (err) {
      if (controller.signal.aborted) {
        setResult({
          prompt: trimmed,
          modelA,
          modelB,
          status: 'aborted',
          message: t.chat.statusAborted,
        });
      } else if (err instanceof ApiClientError) {
        setResult({
          prompt: trimmed,
          modelA,
          modelB,
          status:
            err.status === 501 || err.payload.code === 'PROVIDER_NOT_CONNECTED'
              ? 'provider-unavailable'
              : 'error',
          message: err.payload.message,
          correlationId: err.payload.correlationId,
          preflight: err.payload.preflight,
        });
      } else {
        setResult({
          prompt: trimmed,
          modelA,
          modelB,
          status: 'error',
          message: err instanceof Error ? err.message : t.chat.statusError,
        });
      }
    } finally {
      abortRef.current = null;
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-xl sm:text-2xl font-bold text-[#F8FAFF]">{t.compare.title}</h1>
        <p className="text-xs sm:text-sm text-[#8A99BA]">{t.compare.subtitle}</p>
      </div>

      <Surface variant="glass" className="p-4 sm:p-5">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="compare-model-a" className="block text-xs font-medium text-[#CBD7EE]">
                {t.compare.modelALabel}
              </label>
              <select
                id="compare-model-a"
                value={modelA}
                onChange={(e) => setModelA(e.target.value)}
                disabled={models.length === 0 || isSubmitting}
                className="min-h-[44px] w-full rounded-xl border border-white/[0.1] bg-[#080E1B] px-3 text-xs sm:text-sm text-[#F1F5FD]"
              >
                {models.map((m) => (
                  <option key={m.code} value={m.code}>
                    {m.displayName} ({m.code})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="compare-model-b" className="block text-xs font-medium text-[#CBD7EE]">
                {t.compare.modelBLabel}
              </label>
              <select
                id="compare-model-b"
                value={modelB}
                onChange={(e) => setModelB(e.target.value)}
                disabled={models.length === 0 || isSubmitting}
                className="min-h-[44px] w-full rounded-xl border border-white/[0.1] bg-[#080E1B] px-3 text-xs sm:text-sm text-[#F1F5FD]"
              >
                {models.map((m) => (
                  <option key={m.code} value={m.code}>
                    {m.displayName} ({m.code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={t.composer.comparePlaceholder}
            className="w-full resize-none rounded-xl border border-white/[0.08] bg-[#080D19] px-4 py-3 text-sm leading-7 text-[#F1F5FD] placeholder:text-[#667799] focus:border-[#7C5CFF]/60 focus:outline-none"
          />

          {validationError && (
            <div
              role="alert"
              className="rounded-xl border border-[#FB7185]/35 bg-[#FB7185]/10 px-3.5 py-2.5 text-xs text-[#FECDD3]"
            >
              {validationError}
            </div>
          )}

          <div className="flex justify-end gap-2">
            {isSubmitting ? (
              <Button variant="danger" size="md" onClick={handleStop}>
                <Square className="h-4 w-4" aria-hidden="true" />
                <span>{t.composer.stop}</span>
              </Button>
            ) : (
              <Button
                type="submit"
                variant="primary"
                size="md"
                disabled={models.length < 2 || isSubmitting}
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                <span>{t.compare.runCompare}</span>
              </Button>
            )}
          </div>
        </form>
      </Surface>

      {!result ? (
        <Surface variant="subtle" className="p-8 text-center space-y-2.5">
          <GitCompareArrows className="mx-auto h-7 w-7 text-[#7C5CFF]" aria-hidden="true" />
          <h2 className="text-sm sm:text-base font-semibold text-[#EEF3FC]">
            {t.compare.emptyTitle}
          </h2>
          <p className="mx-auto max-w-lg text-xs sm:text-sm leading-6 text-[#8A99BA]">
            {t.compare.emptyBody}
          </p>
        </Surface>
      ) : (
        <div className="space-y-4">
          {result.status === 'provider-unavailable' ? (
            <NoticeBanner
              title={t.providerNotConnectedTitle}
              body={t.compare.providerUnavailableNote}
              tone="caution"
            />
          ) : (
            <div
              role="alert"
              className="rounded-xl border border-[#FB7185]/35 bg-[#FB7185]/10 px-4 py-3 text-xs text-[#FECDD3]"
            >
              {result.message}
            </div>
          )}

          {result.preflight?.totalEstimatedWorstCaseMinor && (
            <Surface variant="solid" className="p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs sm:text-sm text-[#CBD7EE]">
                {t.compare.totalEstimate}:{' '}
                <BidiText className="font-bold text-[#2DD4BF]">
                  {formatBigIntMinor(result.preflight.totalEstimatedWorstCaseMinor, locale)}
                </BidiText>{' '}
                <span>{t.currencyUnit}</span>
              </div>
              {result.correlationId && (
                <div className="text-xs text-[#8A99BA]">
                  {t.chat.correlationId}: <BidiText>{result.correlationId}</BidiText>
                </div>
              )}
            </Surface>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {(result.preflight?.candidates ?? [
              { modelCode: result.modelA, estimatedWorstCaseMinor: '0' },
              { modelCode: result.modelB, estimatedWorstCaseMinor: '0' },
            ]).map((candidate) => (
              <Surface key={candidate.modelCode} variant="solid" className="p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <BidiText className="text-sm font-semibold text-[#F8FAFF]">
                    {candidate.modelCode}
                  </BidiText>
                  <StatusText
                    tone={result.status === 'provider-unavailable' ? 'pending' : 'negative'}
                    label={
                      result.status === 'provider-unavailable'
                        ? t.chat.statusProviderUnavailable
                        : t.chat.statusError
                    }
                  />
                </div>
                {candidate.estimatedWorstCaseMinor !== '0' && (
                  <p className="text-xs text-[#9BA9C6]">
                    {t.compare.candidateEstimate}:{' '}
                    <BidiText className="font-semibold text-[#2DD4BF]">
                      {formatBigIntMinor(candidate.estimatedWorstCaseMinor, locale)}
                    </BidiText>{' '}
                    {t.currencyUnit}
                  </p>
                )}
                <p className="text-xs leading-6 text-[#8A99BA]">{result.message}</p>
              </Surface>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

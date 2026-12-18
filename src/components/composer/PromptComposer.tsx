import React, { useRef } from 'react';
import { ImagePlus, Send, Square, X } from 'lucide-react';
import { formatBigIntMinor, formatInt, type CopyDictionary } from '../../i18n/translations';
import type { BackendModelDto, ChatAttachment, Locale, RoutingProfile } from '../../types/tavana';
import { BidiText } from '../design-system/BidiText';
import { Button } from '../design-system/Button';
import { SegmentedControl } from '../design-system/SegmentedControl';
import { Surface } from '../design-system/Surface';

interface PromptComposerProps {
  prompt: string;
  onChangePrompt: (value: string) => void;
  profile: RoutingProfile;
  onChangeProfile: (profile: RoutingProfile) => void;
  models: BackendModelDto[];
  selectedModelCode: string;
  onChangeModelCode: (code: string) => void;
  maxOutputTokens: number;
  attachments: ChatAttachment[];
  onAddAttachment: (attachment: ChatAttachment) => void;
  onRemoveAttachment: (id: string) => void;
  onSubmit: () => void;
  onStop?: () => void;
  isSubmitting: boolean;
  locale: Locale;
  t: CopyDictionary;
}

function estimateLocalWorstCase(
  text: string,
  model: BackendModelDto | undefined,
  maxOutputTokens: number,
  attachmentCount: number,
): { inputTokens: number; worstCaseMinor: bigint } {
  const inputTokens =
    text.trim().length > 0
      ? Math.max(8, Math.ceil(text.trim().length / 3.2)) + attachmentCount * 320
      : attachmentCount * 320;
  if (!model?.pricing || inputTokens === 0) {
    return { inputTokens, worstCaseMinor: 0n };
  }
  const inPrice = BigInt(model.pricing.inputPricePer1MMinor);
  const outPrice = BigInt(model.pricing.outputPricePer1MMinor);
  const overhead = BigInt(model.pricing.overheadPerReqMinor);
  const totalNum = BigInt(inputTokens) * inPrice + BigInt(maxOutputTokens) * outPrice;
  const tokenCost = totalNum === 0n ? 0n : (totalNum + 999_999n) / 1_000_000n;
  return { inputTokens, worstCaseMinor: tokenCost + overhead };
}

export const PromptComposer: React.FC<PromptComposerProps> = ({
  prompt,
  onChangePrompt,
  profile,
  onChangeProfile,
  models,
  selectedModelCode,
  onChangeModelCode,
  maxOutputTokens,
  attachments,
  onAddAttachment,
  onRemoveAttachment,
  onSubmit,
  onStop,
  isSubmitting,
  locale,
  t,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeModel =
    models.find((m) => m.code === selectedModelCode) ??
    models.find((m) => m.routingProfile === profile) ??
    models[0];

  const estimate = estimateLocalWorstCase(prompt, activeModel, maxOutputTokens, attachments.length);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    const previewUrl = URL.createObjectURL(file);
    onAddAttachment({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: file.name,
      sizeLabel: `${Math.max(1, Math.round(file.size / 1024))} KB`,
      mimeType: file.type,
      previewUrl,
    });
    e.target.value = '';
  };

  return (
    <Surface variant="glass" className="p-4 sm:p-5 space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SegmentedControl<RoutingProfile>
          ariaLabel="Routing profile"
          value={profile}
          onChange={(next) => {
            onChangeProfile(next);
            const match = models.find((m) => m.routingProfile === next);
            if (match) onChangeModelCode(match.code);
          }}
          options={[
            { value: 'ECONOMY', label: t.profiles.ECONOMY.label },
            { value: 'BALANCED', label: t.profiles.BALANCED.label },
            { value: 'QUALITY', label: t.profiles.QUALITY.label },
          ]}
          className="w-full sm:w-auto"
        />

        <div className="flex items-center gap-2">
          <label htmlFor="composer-model-select" className="text-xs text-[#8A99BA] whitespace-nowrap">
            {t.composer.selectModel}:
          </label>
          <select
            id="composer-model-select"
            value={activeModel?.code ?? ''}
            onChange={(e) => onChangeModelCode(e.target.value)}
            disabled={models.length === 0}
            className="min-h-[40px] flex-1 sm:flex-none rounded-xl border border-white/[0.1] bg-[#0A1120] px-3 text-xs font-medium text-[#E6ECF8]"
          >
            {models.length === 0 ? (
              <option value="">{t.composer.noModelsLoaded}</option>
            ) : (
              models.map((m) => (
                <option key={m.code} value={m.code}>
                  {m.displayName} ({m.code})
                </option>
              ))
            )}
          </select>
        </div>
      </div>

      {attachments.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {attachments.map((att) => (
            <div
              key={att.id}
              className="flex items-center gap-2 rounded-xl border border-white/[0.1] bg-[#0B1222] p-1.5 pe-2.5"
            >
              <img
                src={att.previewUrl}
                alt={att.name}
                className="h-9 w-9 rounded-lg object-cover"
              />
              <div className="min-w-0 text-xs">
                <p className="max-w-[140px] truncate text-[#E6ECF8]">{att.name}</p>
                <p className="text-[11px] text-[#7F90B2]">{att.sizeLabel}</p>
              </div>
              <button
                type="button"
                onClick={() => onRemoveAttachment(att.id)}
                className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg text-[#9BA9C6] hover:bg-white/[0.06] hover:text-white cursor-pointer"
                aria-label={t.close}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <textarea
        rows={3}
        value={prompt}
        onChange={(e) => onChangePrompt(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !isSubmitting && prompt.trim()) {
            e.preventDefault();
            onSubmit();
          }
        }}
        placeholder={t.composer.placeholder}
        className="w-full resize-none rounded-xl border border-white/[0.08] bg-[#080D19] px-4 py-3 text-sm leading-7 text-[#F1F5FD] placeholder:text-[#667799] focus:border-[#7C5CFF]/60 focus:outline-none"
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#8A99BA]">
          <span>
            {t.composer.estimatedWorstCase}:{' '}
            <BidiText className="font-semibold text-[#2DD4BF]">
              {formatBigIntMinor(estimate.worstCaseMinor, locale)}
            </BidiText>{' '}
            <span>{t.currencyUnit}</span>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {t.composer.inputTokens}:{' '}
            <BidiText className="text-[#CBD7EE]">{formatInt(estimate.inputTokens, locale)}</BidiText>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {t.composer.maxOutputTokens}:{' '}
            <BidiText className="text-[#CBD7EE]">{formatInt(maxOutputTokens, locale)}</BidiText>
          </span>
        </div>

        <div className="flex items-center justify-end gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleFileChange}
            className="hidden"
          />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            disabled={isSubmitting || (activeModel ? !activeModel.supportsVision : false)}
            title={t.composer.attachImage}
          >
            <ImagePlus className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">{t.composer.attachImage}</span>
          </Button>

          {isSubmitting && onStop ? (
            <Button variant="danger" size="sm" onClick={onStop}>
              <Square className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.composer.stop}</span>
            </Button>
          ) : (
            <Button
              variant="primary"
              size="sm"
              disabled={isSubmitting || prompt.trim().length === 0 || models.length === 0}
              onClick={onSubmit}
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span>{t.composer.send}</span>
            </Button>
          )}
        </div>
      </div>
    </Surface>
  );
};

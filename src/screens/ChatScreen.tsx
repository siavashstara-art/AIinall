import React, { useState } from 'react';
import { Check, Copy, MessageSquare, Trash2 } from 'lucide-react';
import { formatBigIntMinor, type CopyDictionary } from '../i18n/translations';
import type {
  BackendModelDto,
  ChatAttachment,
  ChatTurnItem,
  Locale,
  RoutingProfile,
} from '../types/tavana';
import { PromptComposer } from '../components/composer/PromptComposer';
import { BidiText } from '../components/design-system/BidiText';
import { Button } from '../components/design-system/Button';
import { NoticeBanner } from '../components/design-system/NoticeBanner';
import { StatusText } from '../components/design-system/StatusText';
import { Surface } from '../components/design-system/Surface';

interface ChatScreenProps {
  locale: Locale;
  t: CopyDictionary;
  models: BackendModelDto[];
  turns: ChatTurnItem[];
  onClearTurns: () => void;
  prompt: string;
  onChangePrompt: (value: string) => void;
  profile: RoutingProfile;
  onChangeProfile: (profile: RoutingProfile) => void;
  selectedModelCode: string;
  onChangeModelCode: (code: string) => void;
  maxOutputTokens: number;
  attachments: ChatAttachment[];
  onAddAttachment: (attachment: ChatAttachment) => void;
  onRemoveAttachment: (id: string) => void;
  onSubmitChat: () => void;
  onStopChat: () => void;
  isSubmitting: boolean;
}

export const ChatScreen: React.FC<ChatScreenProps> = ({
  locale,
  t,
  models,
  turns,
  onClearTurns,
  prompt,
  onChangePrompt,
  profile,
  onChangeProfile,
  selectedModelCode,
  onChangeModelCode,
  maxOutputTokens,
  attachments,
  onAddAttachment,
  onRemoveAttachment,
  onSubmitChat,
  onStopChat,
  isSubmitting,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      setCopiedId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-bold text-[#F8FAFF]">{t.chat.title}</h1>
          <p className="text-xs sm:text-sm text-[#8A99BA]">{t.chat.subtitle}</p>
        </div>
        {turns.length > 0 && (
          <Button variant="ghost" size="sm" onClick={onClearTurns} disabled={isSubmitting}>
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.chat.clearThread}</span>
          </Button>
        )}
      </div>

      {/* Conversation Thread */}
      <section className="space-y-3 min-h-[260px]">
        {turns.length === 0 ? (
          <Surface variant="subtle" className="p-8 text-center space-y-3">
            <MessageSquare className="mx-auto h-7 w-7 text-[#7C5CFF]" aria-hidden="true" />
            <h2 className="text-sm sm:text-base font-semibold text-[#EEF3FC]">
              {t.chat.emptyTitle}
            </h2>
            <p className="mx-auto max-w-lg text-xs sm:text-sm leading-6 text-[#8A99BA]">
              {t.chat.emptyBody}
            </p>
          </Surface>
        ) : (
          turns.map((turn) => {
            const isUser = turn.role === 'user';
            return (
              <Surface
                key={turn.id}
                variant={isUser ? 'solid' : 'glass'}
                className={`p-4 sm:p-5 space-y-3 ${
                  isUser ? 'border-[#7C5CFF]/25 bg-[#121931]/90' : ''
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#8A99BA]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[#DCE6FA]">
                      {isUser ? t.nav.welcome : 'AIinALL'}
                    </span>
                    {turn.modelCode && (
                      <>
                        <span aria-hidden="true">·</span>
                        <BidiText className="text-[#A78BFA]">{turn.modelCode}</BidiText>
                      </>
                    )}
                    {!isUser && turn.providerCode && (
                      <>
                        <span aria-hidden="true">·</span>
                        <BidiText className="text-[#8A99BA]">{turn.providerCode}</BidiText>
                      </>
                    )}
                    {!isUser && (
                      <>
                        <span aria-hidden="true">·</span>
                        <StatusText
                          tone={
                            turn.status === 'submitted'
                              ? 'positive'
                              : turn.status === 'provider-unavailable'
                                ? 'pending'
                                : turn.status === 'aborted'
                                  ? 'neutral'
                                  : 'negative'
                          }
                          label={
                            turn.status === 'submitted'
                              ? locale === 'fa' || locale === 'ar'
                                ? 'پاسخ دریافت شد'
                                : 'Response received'
                              : turn.status === 'provider-unavailable'
                                ? t.chat.statusProviderUnavailable
                                : turn.status === 'aborted'
                                  ? t.chat.statusAborted
                                  : t.chat.statusError
                          }
                        />
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleCopy(turn.id, turn.text)}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 text-xs text-[#9BA9C6] hover:bg-white/[0.05] hover:text-white cursor-pointer"
                  >
                    {copiedId === turn.id ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#2DD4BF]" aria-hidden="true" />
                        <span className="text-[#2DD4BF]">{t.chat.copied}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t.chat.copy}</span>
                      </>
                    )}
                  </button>
                </div>

                {turn.attachments && turn.attachments.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {turn.attachments.map((att) => (
                      <div
                        key={att.id}
                        className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-[#080E1B] p-1.5 pe-3"
                      >
                        <img
                          src={att.previewUrl}
                          alt={att.name}
                          className="h-9 w-9 rounded-lg object-cover"
                        />
                        <span className="text-xs text-[#CBD7EE]">{att.name}</span>
                      </div>
                    ))}
                  </div>
                )}

                <p className="whitespace-pre-wrap text-sm leading-7 text-[#F1F5FD]">{turn.text}</p>

                {!isUser &&
                  turn.status === 'submitted' &&
                  (turn.latencyMs !== undefined ||
                    turn.estimatedCostMinor !== undefined ||
                    turn.correlationId) && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/[0.06] pt-2.5 text-[11px] text-[#8A99BA] tabular-nums">
                      {turn.latencyMs !== undefined && (
                        <span>
                          {locale === 'fa' || locale === 'ar' ? 'زمان پاسخ: ' : 'Latency: '}
                          <BidiText className="text-[#C6D2EA]">{`${turn.latencyMs} ms`}</BidiText>
                        </span>
                      )}
                      {turn.estimatedCostMinor && (
                        <span>
                          {locale === 'fa' || locale === 'ar' ? 'هزینه: ' : 'Cost: '}
                          <BidiText className="text-[#2DD4BF]">
                            {formatBigIntMinor(turn.estimatedCostMinor, locale)}
                          </BidiText>{' '}
                          {t.currencyUnit}
                        </span>
                      )}
                      {turn.correlationId && (
                        <span>
                          {t.chat.correlationId}:{' '}
                          <BidiText className="text-[#7384A8]">{turn.correlationId}</BidiText>
                        </span>
                      )}
                    </div>
                  )}

                {!isUser && turn.status === 'provider-unavailable' && (
                  <NoticeBanner
                    title={t.providerNotConnectedTitle}
                    body={t.providerNotConnectedBody}
                    tone="caution"
                  />
                )}

                {!isUser && turn.preflight && (
                  <div className="rounded-xl border border-white/[0.07] bg-[#080D19] p-3.5 space-y-2 text-xs">
                    <p className="font-semibold text-[#CBD7EE]">{t.chat.preflightHeading}</p>
                    <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-[#8A99BA]">
                      {turn.preflight.resolvedModelCode && (
                        <span>
                          {t.chat.resolvedModel}:{' '}
                          <BidiText className="text-[#E6ECF8]">
                            {turn.preflight.resolvedModelCode}
                          </BidiText>
                        </span>
                      )}
                      {turn.preflight.estimatedWorstCaseMinor && (
                        <span>
                          {t.chat.estimatedCost}:{' '}
                          <BidiText className="text-[#2DD4BF]">
                            {formatBigIntMinor(turn.preflight.estimatedWorstCaseMinor, locale)}
                          </BidiText>{' '}
                          {t.currencyUnit}
                        </span>
                      )}
                      {turn.correlationId && (
                        <span>
                          {t.chat.correlationId}:{' '}
                          <BidiText className="text-[#9BA9C6]">{turn.correlationId}</BidiText>
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </Surface>
            );
          })
        )}
      </section>

      <PromptComposer
        prompt={prompt}
        onChangePrompt={onChangePrompt}
        profile={profile}
        onChangeProfile={onChangeProfile}
        models={models}
        selectedModelCode={selectedModelCode}
        onChangeModelCode={onChangeModelCode}
        maxOutputTokens={maxOutputTokens}
        attachments={attachments}
        onAddAttachment={onAddAttachment}
        onRemoveAttachment={onRemoveAttachment}
        onSubmit={onSubmitChat}
        onStop={onStopChat}
        isSubmitting={isSubmitting}
        locale={locale}
        t={t}
      />
    </div>
  );
};

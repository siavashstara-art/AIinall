import React, { useMemo, useState } from 'react';
import { Check, Cpu, Eye, FileText } from 'lucide-react';
import { formatBigIntMinor, formatInt, type CopyDictionary } from '../i18n/translations';
import type { BackendModelDto, Locale, RoutingProfile } from '../types/tavana';
import { BidiText } from '../components/design-system/BidiText';
import { Button } from '../components/design-system/Button';
import { SegmentedControl } from '../components/design-system/SegmentedControl';
import { Surface } from '../components/design-system/Surface';

interface ModelsScreenProps {
  locale: Locale;
  t: CopyDictionary;
  models: BackendModelDto[];
  selectedModelCode: string;
  onSelectModel: (model: BackendModelDto) => void;
  isLoading: boolean;
}

type ProfileFilter = 'ALL' | RoutingProfile;

export const ModelsScreen: React.FC<ModelsScreenProps> = ({
  locale,
  t,
  models,
  selectedModelCode,
  onSelectModel,
  isLoading,
}) => {
  const [filter, setFilter] = useState<ProfileFilter>('ALL');

  const filteredModels = useMemo(() => {
    if (filter === 'ALL') return models;
    return models.filter((m) => m.routingProfile === filter);
  }, [filter, models]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-bold text-[#F8FAFF]">{t.models.title}</h1>
          <p className="text-xs sm:text-sm text-[#8A99BA]">{t.models.subtitle}</p>
        </div>

        <SegmentedControl<ProfileFilter>
          ariaLabel="Filter models by routing profile"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'ALL', label: t.models.filterAll },
            { value: 'ECONOMY', label: t.profiles.ECONOMY.label },
            { value: 'BALANCED', label: t.profiles.BALANCED.label },
            { value: 'QUALITY', label: t.profiles.QUALITY.label },
          ]}
          className="w-full sm:w-auto"
        />
      </div>

      {isLoading && models.length === 0 ? (
        <Surface variant="subtle" className="p-8 text-center text-sm text-[#8A99BA]">
          {t.loading}
        </Surface>
      ) : filteredModels.length === 0 ? (
        <Surface variant="subtle" className="p-8 text-center space-y-2">
          <Cpu className="mx-auto h-6 w-6 text-[#7384A8]" aria-hidden="true" />
          <p className="text-sm text-[#8A99BA]">{t.models.emptyState}</p>
        </Surface>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredModels.map((model) => {
            const isActive = model.code === selectedModelCode;
            return (
              <Surface
                key={model.id}
                variant={isActive ? 'glass' : 'solid'}
                className={`p-5 flex flex-col justify-between gap-4 ${
                  isActive ? 'border-[#7C5CFF]/55' : ''
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="truncate text-base font-semibold text-[#F8FAFF]">
                        {model.displayName}
                      </h2>
                      <BidiText className="text-xs text-[#8A99BA]">{model.code}</BidiText>
                    </div>
                    <span className="text-xs font-medium text-[#2DD4BF] whitespace-nowrap">
                      {t.profiles[model.routingProfile].label}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#9BA9C6]">
                    <span>
                      {t.models.contextLabel}:{' '}
                      <BidiText className="text-[#E6ECF8]">
                        {formatInt(model.contextWindow, locale)}
                      </BidiText>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      {model.supportsVision ? (
                        <>
                          <Eye className="h-3.5 w-3.5 text-[#2DD4BF]" aria-hidden="true" />
                          <span>{t.models.visionSupported}</span>
                        </>
                      ) : (
                        <>
                          <FileText className="h-3.5 w-3.5 text-[#7384A8]" aria-hidden="true" />
                          <span>{t.models.textOnly}</span>
                        </>
                      )}
                    </span>
                  </div>

                  {model.pricing && (
                    <div className="border-t border-white/[0.07] pt-3 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-[#8A99BA]">{t.models.inputRate}</span>
                        <span className="text-[#E6ECF8]">
                          <BidiText>
                            {formatBigIntMinor(model.pricing.inputPricePer1MMinor, locale)}
                          </BidiText>{' '}
                          <span className="text-[#7D8EAE]">{t.models.per1M}</span>
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[#8A99BA]">{t.models.outputRate}</span>
                        <span className="text-[#E6ECF8]">
                          <BidiText>
                            {formatBigIntMinor(model.pricing.outputPricePer1MMinor, locale)}
                          </BidiText>{' '}
                          <span className="text-[#7D8EAE]">{t.models.per1M}</span>
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[#8A99BA]">{t.models.overheadRate}</span>
                        <span className="text-[#E6ECF8]">
                          <BidiText>
                            {formatBigIntMinor(model.pricing.overheadPerReqMinor, locale)}
                          </BidiText>{' '}
                          <span className="text-[#7D8EAE]">{t.currencyUnit}</span>
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                <Button
                  variant={isActive ? 'turquoise' : 'secondary'}
                  size="sm"
                  fullWidth
                  onClick={() => onSelectModel(model)}
                >
                  {isActive && <Check className="h-4 w-4" aria-hidden="true" />}
                  <span>{isActive ? t.models.selectedActive : t.models.selectActive}</span>
                </Button>
              </Surface>
            );
          })}
        </div>
      )}
    </div>
  );
};

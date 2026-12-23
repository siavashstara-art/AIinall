import crypto from 'node:crypto';
import type { AuditLogService } from '../audit-logs/service.js';
import { AppError } from '../configuration/errors.js';
import { loadUserCollection, saveUserCollection } from '../database/persistent-collection.js';
import type { DataStore, SubscriptionTierCode } from '../database/types.js';
import type { ProviderRegistry } from '../providers/contracts.js';

export type ProviderClassification =
  | 'ORIGINAL_DOMESTIC'
  | 'DOMESTIC_SERVICE_GATEWAY'
  | 'DOMESTIC_AGGREGATOR'
  | 'INTERNATIONAL_COMMERCIAL'
  | 'OPEN_SOURCE';

export type IntegrationStatus =
  | 'DISCOVERED'
  | 'UNDER_REVIEW'
  | 'DOCUMENTATION_VERIFIED'
  | 'INTEGRATION_IN_PROGRESS'
  | 'CONNECTED'
  | 'TESTED'
  | 'TEMPORARILY_UNAVAILABLE'
  | 'REJECTED';

export interface AiMarketplaceProviderSpec {
  id: string;
  providerName: string;
  modelName: string;
  originCountry: string;
  classification: ProviderClassification;
  officialWebsite: string;
  apiDocumentationUrl: string;
  architectureFamily: string;
  supportedCapabilities: string[];
  persianQualityRating: 'EXCELLENT' | 'GOOD' | 'MODERATE' | 'BASIC' | 'UNTESTED';
  supportedLanguages: string[];
  endpointUrl: string;
  authenticationType: string;
  rateLimitSummary: string;
  freeQuotaStatus: string;
  pricingSummary: string;
  commercialLicense: string;
  dataRetentionPolicy: string;
  hostingLocation: string;
  integrationStatus: IntegrationStatus;
  lastVerificationDate: string;
  testResultsSummary: string;
}

export const AI_MARKETPLACE_REGISTRY: readonly AiMarketplaceProviderSpec[] = [
  {
    id: 'prov-ibnsina-llm',
    providerName: 'IbnSina Research Initiative',
    modelName: 'IbnSina-Persian-LLM',
    originCountry: 'Iran',
    classification: 'ORIGINAL_DOMESTIC',
    officialWebsite: 'https://research.ibnsina.ai.ir',
    apiDocumentationUrl: 'https://research.ibnsina.ai.ir/docs',
    architectureFamily: 'Transformer Decoder (Persian-Optimized)',
    supportedCapabilities: ['text_generation', 'persian_nlp', 'translation', 'summarization'],
    persianQualityRating: 'GOOD',
    supportedLanguages: ['fa', 'en'],
    endpointUrl: 'https://api.ibnsina.ai.ir/v1/chat',
    authenticationType: 'Bearer API Key',
    rateLimitSummary: '60 req/min (Developer tier)',
    freeQuotaStatus: 'Free exploratory tier for verified researchers',
    pricingSummary: 'Subsidized domestic research pricing',
    commercialLicense: 'Research & Academic Commercial Use',
    dataRetentionPolicy: 'Strict zero-retention privacy policy for domestic academic nodes',
    hostingLocation: 'Tehran Data Center (Verified)',
    integrationStatus: 'UNDER_REVIEW',
    lastVerificationDate: '2026-12-21',
    testResultsSummary: 'Catalog entry only; runtime adapter not yet connected.',
  },
  {
    id: 'prov-kokabtak',
    providerName: 'KokabTak AI',
    modelName: 'KokabTak-Speech-Engine',
    originCountry: 'Iran',
    classification: 'ORIGINAL_DOMESTIC',
    officialWebsite: 'https://kokabtak.ir',
    apiDocumentationUrl: 'https://kokabtak.ir/api/docs',
    architectureFamily: 'Neural TTS & STT Conformer',
    supportedCapabilities: ['speech_to_text', 'text_to_speech', 'persian_voice_synthesis'],
    persianQualityRating: 'UNTESTED',
    supportedLanguages: ['fa'],
    endpointUrl: 'https://api.kokabtak.ir/v1/audio',
    authenticationType: 'API Key Header',
    rateLimitSummary: '100 requests/min',
    freeQuotaStatus: '1,000 free minutes per month (vendor stated)',
    pricingSummary: 'Affordable IRR billing with Toman volume discounts',
    commercialLicense: 'Commercial broadcasting rights included',
    dataRetentionPolicy: 'Audio retained 7 days for quality optimization unless opted out',
    hostingLocation: 'Isfahan Cloud Node',
    integrationStatus: 'INTEGRATION_IN_PROGRESS',
    lastVerificationDate: '2026-12-22',
    testResultsSummary: 'Pending live adapter & credentials in backend.',
  },
  {
    id: 'prov-gemini-flash',
    providerName: 'Google Gemini',
    modelName: 'gemini-3.5-flash-lite',
    originCountry: 'United States / Global',
    classification: 'INTERNATIONAL_COMMERCIAL',
    officialWebsite: 'https://ai.google.dev',
    apiDocumentationUrl: 'https://ai.google.dev/docs',
    architectureFamily: 'Google Gemini Multimodal Transformer',
    supportedCapabilities: ['text_generation', 'multimodal_vision', 'coding', 'reasoning', 'translation'],
    persianQualityRating: 'EXCELLENT',
    supportedLanguages: ['fa', 'en', 'ar', 'fr', 'es', 'de', 'ja', 'zh'],
    endpointUrl: 'https://generativelanguage.googleapis.com/v1beta',
    authenticationType: 'API Key',
    rateLimitSummary: 'Standard Google AI Studio rate limits',
    freeQuotaStatus: 'Generous free tier quota available in AI Studio',
    pricingSummary: 'Pay-as-you-go tiers with high cost-efficiency',
    commercialLicense: 'Google AI terms of service',
    dataRetentionPolicy: 'Standard Google API privacy safeguards',
    hostingLocation: 'Global Edge Cloud',
    integrationStatus: 'INTEGRATION_IN_PROGRESS',
    lastVerificationDate: '2026-12-22',
    testResultsSummary: 'Adapter implemented; status reflects live GEMINI_API_KEY configuration at runtime.',
  },
  {
    id: 'prov-openrouter',
    providerName: 'OpenRouter',
    modelName: 'Multi-Model Unified Router',
    originCountry: 'Global',
    classification: 'INTERNATIONAL_COMMERCIAL',
    officialWebsite: 'https://openrouter.ai',
    apiDocumentationUrl: 'https://openrouter.ai/docs',
    architectureFamily: 'Unified Aggregator Router',
    supportedCapabilities: ['text_generation', 'coding', 'agent_orchestration', 'embedding'],
    persianQualityRating: 'EXCELLENT',
    supportedLanguages: ['fa', 'en', 'all'],
    endpointUrl: 'https://openrouter.ai/api/v1',
    authenticationType: 'Bearer sk-or-v1 Key',
    rateLimitSummary: 'Configurable per provider endpoint',
    freeQuotaStatus: 'Free models catalog available',
    pricingSummary: 'Direct pass-through pricing with minimal markup',
    commercialLicense: 'Provider dependent',
    dataRetentionPolicy: 'Zero-data-retention options supported',
    hostingLocation: 'Distributed Cloud',
    integrationStatus: 'INTEGRATION_IN_PROGRESS',
    lastVerificationDate: '2026-12-22',
    testResultsSummary: 'Adapter implemented; status reflects live OPENROUTER_API_KEY configuration at runtime.',
  },
] as const;

export interface DeveloperSubmissionRecord {
  id: string;
  userId: string;
  providerName: string;
  modelName: string;
  website: string;
  capabilities: string[];
  description: string;
  status: 'PENDING_REVIEW' | 'APPROVED' | 'REQUIRES_CLARIFICATION';
  submittedAt: string;
}

const SUBMISSIONS_NS = 'ai_marketplace_submissions';

export class AiMarketplaceService {
  constructor(
    private readonly store: DataStore,
    private readonly providers: ProviderRegistry,
    private readonly audit: AuditLogService,
  ) {}

  private async readSubmissions(userId: string): Promise<DeveloperSubmissionRecord[]> {
    return loadUserCollection<DeveloperSubmissionRecord[]>(this.store, SUBMISSIONS_NS, userId, []);
  }

  private async writeSubmissions(userId: string, items: DeveloperSubmissionRecord[]): Promise<void> {
    await saveUserCollection(
      this.store,
      SUBMISSIONS_NS,
      userId,
      items,
      'AI Marketplace user-isolated developer model submissions',
    );
  }

  private resolveRuntimeProviders(): AiMarketplaceProviderSpec[] {
    const statuses = this.providers.getConfigStatuses();
    const readyCodes = new Set(statuses.filter((s) => s.ready).map((s) => s.providerCode));

    return AI_MARKETPLACE_REGISTRY.map((entry) => {
      if (entry.id === 'prov-gemini-flash') {
        return {
          ...entry,
          integrationStatus: readyCodes.has('google-gemini') ? 'CONNECTED' : 'TEMPORARILY_UNAVAILABLE',
          testResultsSummary: readyCodes.has('google-gemini')
            ? 'Configured server-side via GEMINI_API_KEY (runtime adapter ready).'
            : 'GEMINI_API_KEY is not configured or disabled in current runtime.',
        };
      }
      if (entry.id === 'prov-openrouter') {
        return {
          ...entry,
          integrationStatus: readyCodes.has('openrouter') ? 'CONNECTED' : 'TEMPORARILY_UNAVAILABLE',
          testResultsSummary: readyCodes.has('openrouter')
            ? 'Configured server-side via OPENROUTER_API_KEY (runtime adapter ready).'
            : 'OPENROUTER_API_KEY is not configured or disabled in current runtime.',
        };
      }
      return entry;
    });
  }

  public async getOverview(userId?: string | null) {
    const readyAdapters = this.providers.listReadyAdapters();
    const runtimeProviders = this.resolveRuntimeProviders();
    const liveConnectedCount = runtimeProviders.filter((p) => p.integrationStatus === 'CONNECTED').length;
    const userSubmissionsCount = userId ? (await this.readSubmissions(userId)).length : 0;

    return {
      titleFa: 'بازار و روتر هوشمند اکوسیستم AIinALL (ملی و بین‌المللی)',
      titleEn: 'AIinALL Domestic & Global AI Ecosystem Marketplace',
      activeProvidersCount: runtimeProviders.length,
      liveConnectedCount,
      connectedProviderCodes: readyAdapters.map((a) => a.providerCode),
      aiGatewayStatus: readyAdapters.length > 0 ? 'LIVE' : 'OFFLINE_READY',
      persistenceDriver: this.store.driverName,
      providers: runtimeProviders,
      classifications: [
        { code: 'ORIGINAL_DOMESTIC', labelFa: 'مدل‌های بومی اصلی ایران', labelEn: 'Original Domestic Iranian Models' },
        { code: 'DOMESTIC_SERVICE_GATEWAY', labelFa: 'دروازه‌های خدمات داخلی', labelEn: 'Domestic Service Gateways' },
        { code: 'INTERNATIONAL_COMMERCIAL', labelFa: 'ارائه‌دهندگان تجاری بین‌المللی', labelEn: 'International Commercial Providers' },
        { code: 'OPEN_SOURCE', labelFa: 'مدل‌های متن‌باز', labelEn: 'Open-Source Models' },
      ],
      userSubmissionsCount,
    };
  }

  public async submitDeveloperModel(
    userId: string,
    input: {
      providerName: string;
      modelName: string;
      website: string;
      capabilities: string[];
      description: string;
    },
    correlationId: string,
  ): Promise<DeveloperSubmissionRecord> {
    const nowIso = new Date().toISOString();
    const record: DeveloperSubmissionRecord = {
      id: `sub_${crypto.randomUUID()}`,
      userId,
      providerName: input.providerName.trim(),
      modelName: input.modelName.trim(),
      website: input.website.trim(),
      capabilities: input.capabilities,
      description: input.description.trim(),
      status: 'PENDING_REVIEW',
      submittedAt: nowIso,
    };

    const existing = await this.readSubmissions(userId);
    existing.unshift(record);
    await this.writeSubmissions(userId, existing);

    await this.audit.record({
      actorUserId: userId,
      action: 'ai_marketplace.developer_submission.created',
      resourceType: 'developer_submission',
      resourceId: record.id,
      correlationId,
      outcome: 'SUCCESS',
      metadata: {
        providerName: record.providerName,
        modelName: record.modelName,
        persistenceDriver: this.store.driverName,
      },
    });

    return record;
  }

  public async listSubmissions(userId: string): Promise<DeveloperSubmissionRecord[]> {
    const items = await this.readSubmissions(userId);
    return items.filter((s) => s.userId === userId);
  }

  public routeTask(input: { capability: string; preferredOrigin?: 'DOMESTIC' | 'GLOBAL' | 'ANY' }) {
    const runtimeProviders = this.resolveRuntimeProviders();
    const eligible = runtimeProviders.filter((p) => {
      if (input.capability && !p.supportedCapabilities.includes(input.capability)) {
        return false;
      }
      if (input.preferredOrigin === 'DOMESTIC' && p.originCountry !== 'Iran') {
        return false;
      }
      return true;
    });

    const selected = eligible[0] ?? runtimeProviders[0]!;
    return {
      capability: input.capability,
      selectedProvider: selected.providerName,
      modelName: selected.modelName,
      origin: selected.originCountry,
      classification: selected.classification,
      integrationStatus: selected.integrationStatus,
      isRuntimeConnected: selected.integrationStatus === 'CONNECTED',
      freeQuotaStatus: selected.freeQuotaStatus,
      isDomestic: selected.originCountry === 'Iran',
    };
  }
}

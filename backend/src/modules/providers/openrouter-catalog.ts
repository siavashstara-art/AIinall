import type { DataStore, ModelHubCategory, RoutingProfile } from '../database/types.js';
import {
  OPENROUTER_AUTO_MODEL_SLUGS,
  OPENROUTER_PROVIDER_CODE,
  type OpenRouterProviderAdapter,
  type OpenRouterRawModelRecord,
} from './openrouter-adapter.js';

export type OpenRouterModelCapability =
  | 'general_conversation'
  | 'advanced_reasoning'
  | 'coding'
  | 'translation'
  | 'persian_language_unverified'
  | 'image_understanding'
  | 'document_understanding'
  | 'image_generation';

export type OpenRouterPricingStatus = 'VERIFIED' | 'UNVERIFIED' | 'DYNAMIC_AUTO';

export interface OpenRouterCatalogModel {
  id: string;
  name: string;
  providerSlug: string;
  description: string;
  contextLength: number;
  maxCompletionTokens: number | null;
  modality: string;
  inputModalities: string[];
  outputModalities: string[];
  supportedParameters: string[];
  tokenizer: string | null;
  instructType: string | null;
  pricingStatus: OpenRouterPricingStatus;
  /** Exact upstream decimal strings (never floating-point money math). */
  pricingRaw: {
    promptUsdPerToken: string | null;
    completionUsdPerToken: string | null;
    imageUsdPerUnit: string | null;
    requestUsd: string | null;
  };
  /** Exact integer micro-USD (1 USD = 1_000_000 micro-USD) per 1M tokens. Null when unverified/dynamic. */
  promptMicroUsdPer1M: string | null;
  completionMicroUsdPer1M: string | null;
  pricingVerifiedAt: string;
  availability: 'AVAILABLE' | 'UNAVAILABLE';
  isAutoRouter: boolean;
  isFreeModel: boolean;
  hubCategory: ModelHubCategory;
  routingProfile: RoutingProfile;
  capabilities: OpenRouterModelCapability[];
  /** Persian quality MUST NOT be claimed verified without benchmark/evidence. */
  persianPerformanceStatus: 'UNVERIFIED';
}

export interface OpenRouterCatalogSnapshot {
  source: 'LIVE_API' | 'INJECTED' | 'EMPTY';
  fetchedAt: string | null;
  expiresAt: string | null;
  modelCount: number;
  models: OpenRouterCatalogModel[];
}

export interface OpenRouterCatalogSyncSummary {
  syncedAt: string;
  discoveredCount: number;
  autoApprovedCount: number;
  pendingApprovalCount: number;
  historicalUsageModified: false;
}

/**
 * Parses an exact decimal USD-per-token string into BigInt micro-USD per 1M tokens.
 * Notice: (USD / token) * 1_000_000 tokens * 1_000_000 micro-USD = USD_per_token * 10^12.
 * Returns null for missing, malformed, or dynamic sentinel values (e.g. "-1" for openrouter/auto).
 * NEVER coerces unknown prices to 0!
 */
export function parseUsdPerTokenToMicroUsdPer1M(raw: string | undefined | null): bigint | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // Reject sentinel negative values (e.g. OpenRouter uses "-1" for variable/auto pricing)
  if (trimmed.startsWith('-')) return null;

  // Support standard decimal and scientific notation (e.g. "0.00000015" or "1.5e-7")
  const match = /^(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(trimmed);
  if (!match) return null;

  const intPart = match[1]!;
  const fracPart = match[2] ?? '';
  const exp = match[3] ? Number.parseInt(match[3], 10) : 0;
  if (!Number.isFinite(exp) || Math.abs(exp) > 30) return null;

  const digits = `${intPart}${fracPart}`;
  const scaleShift = 12 + exp - fracPart.length;

  let value = BigInt(digits);
  if (scaleShift >= 0) {
    value *= 10n ** BigInt(scaleShift);
  } else {
    const divisor = 10n ** BigInt(-scaleShift);
    // Ceiling rounding for conservative cost estimation
    value = (value + divisor - 1n) / divisor;
  }
  return value;
}

function classifyModelCapabilities(raw: OpenRouterRawModelRecord): {
  capabilities: OpenRouterModelCapability[];
  hubCategory: ModelHubCategory;
  routingProfile: RoutingProfile;
} {
  const idLower = raw.id.toLowerCase();
  const descLower = (raw.description ?? '').toLowerCase();
  const params = new Set((raw.supported_parameters ?? []).map((p) => p.toLowerCase()));
  const inputMods = new Set((raw.architecture?.input_modalities ?? []).map((m) => m.toLowerCase()));
  const outputMods = new Set((raw.architecture?.output_modalities ?? []).map((m) => m.toLowerCase()));
  const capabilities = new Set<OpenRouterModelCapability>();

  if (outputMods.has('image')) {
    capabilities.add('image_generation');
  }
  if (outputMods.has('text') || outputMods.size === 0) {
    capabilities.add('general_conversation');
  }
  if (inputMods.has('image') || raw.architecture?.modality?.includes('image')) {
    capabilities.add('image_understanding');
  }
  if (inputMods.has('file') || inputMods.has('pdf') || (raw.context_length ?? 0) >= 100_000) {
    capabilities.add('document_understanding');
  }
  if (
    params.has('reasoning') ||
    params.has('include_reasoning') ||
    /\b(reason|thinking|o1|o3|o4|r1|deepseek-r1)\b/.test(`${idLower} ${descLower}`)
  ) {
    capabilities.add('advanced_reasoning');
  }
  if (/\b(code|coder|codex|coding|software|program)\b/.test(`${idLower} ${descLower}`)) {
    capabilities.add('coding');
  }
  if (/\b(translat|multilingual|persian|farsi)\b/.test(`${idLower} ${descLower}`)) {
    capabilities.add('translation');
  }
  // Never assert verified Persian quality from marketing descriptions alone
  if (/\b(multilingual|persian|farsi)\b/.test(`${idLower} ${descLower}`)) {
    capabilities.add('persian_language_unverified');
  }

  let hubCategory: ModelHubCategory = 'CHAT_REASONING';
  if (outputMods.has('image') && !outputMods.has('text')) {
    hubCategory = 'IMAGE_GENERATION';
  } else if (capabilities.has('coding') && !capabilities.has('image_generation')) {
    hubCategory = 'CODE_STUDIO';
  }

  const promptMicro = parseUsdPerTokenToMicroUsdPer1M(raw.pricing?.prompt);
  let routingProfile: RoutingProfile = 'BALANCED';
  if (capabilities.has('advanced_reasoning')) {
    routingProfile = 'QUALITY';
  } else if (promptMicro !== null && promptMicro <= 500_000n) {
    routingProfile = 'ECONOMY';
  } else if (promptMicro !== null && promptMicro >= 5_000_000n) {
    routingProfile = 'QUALITY';
  }

  return {
    capabilities: [...capabilities],
    hubCategory,
    routingProfile,
  };
}

export function normalizeOpenRouterModel(
  raw: OpenRouterRawModelRecord,
  verifiedAt: Date = new Date(),
): OpenRouterCatalogModel {
  const isAutoRouter = OPENROUTER_AUTO_MODEL_SLUGS.has(raw.id);
  const promptRaw = raw.pricing?.prompt?.trim() || null;
  const completionRaw = raw.pricing?.completion?.trim() || null;
  const imageRaw = raw.pricing?.image?.trim() || null;
  const requestRaw = raw.pricing?.request?.trim() || null;

  const promptMicro = isAutoRouter ? null : parseUsdPerTokenToMicroUsdPer1M(promptRaw);
  const completionMicro = isAutoRouter ? null : parseUsdPerTokenToMicroUsdPer1M(completionRaw);

  let pricingStatus: OpenRouterPricingStatus = 'UNVERIFIED';
  if (isAutoRouter || promptRaw === '-1' || completionRaw === '-1') {
    pricingStatus = 'DYNAMIC_AUTO';
  } else if (promptMicro !== null && completionMicro !== null) {
    pricingStatus = 'VERIFIED';
  }

  const isFreeModel =
    pricingStatus === 'VERIFIED' &&
    promptMicro === 0n &&
    completionMicro === 0n &&
    raw.id.endsWith(':free');

  const inputModalities = raw.architecture?.input_modalities ?? ['text'];
  const outputModalities = raw.architecture?.output_modalities ?? ['text'];
  const providerSlug = raw.id.includes('/') ? raw.id.split('/')[0]! : 'openrouter';
  const { capabilities, hubCategory, routingProfile } = classifyModelCapabilities(raw);

  return {
    id: raw.id,
    name: raw.name?.trim() || raw.id,
    providerSlug,
    description: raw.description?.trim() || '',
    contextLength: typeof raw.context_length === 'number' && raw.context_length > 0 ? raw.context_length : 0,
    maxCompletionTokens: raw.top_provider?.max_completion_tokens ?? null,
    modality: raw.architecture?.modality || `${inputModalities.join('+')}->${outputModalities.join('+')}`,
    inputModalities,
    outputModalities,
    supportedParameters: raw.supported_parameters ?? [],
    tokenizer: raw.architecture?.tokenizer ?? null,
    instructType: raw.architecture?.instruct_type ?? null,
    pricingStatus,
    pricingRaw: {
      promptUsdPerToken: promptRaw,
      completionUsdPerToken: completionRaw,
      imageUsdPerUnit: imageRaw,
      requestUsd: requestRaw,
    },
    promptMicroUsdPer1M: promptMicro !== null ? promptMicro.toString() : null,
    completionMicroUsdPer1M: completionMicro !== null ? completionMicro.toString() : null,
    pricingVerifiedAt: verifiedAt.toISOString(),
    availability: 'AVAILABLE',
    isAutoRouter,
    isFreeModel,
    hubCategory,
    routingProfile,
    capabilities,
    persianPerformanceStatus: 'UNVERIFIED',
  };
}

/**
 * Dynamic OpenRouter model discovery, caching, classification, and catalog sync service.
 * Strictly fail-closed: synced routes are written with executable=false and commerciallyApprovedAt=null
 * until explicitly approved by an authorized operator. Never overwrites historical usage records.
 */
export class OpenRouterCatalogService {
  private cachedModels: OpenRouterCatalogModel[] = [];
  private source: OpenRouterCatalogSnapshot['source'] = 'EMPTY';
  private fetchedAt: Date | null = null;
  private readonly cacheTtlMs: number;
  private readonly nowProvider: () => Date;

  constructor(options?: { cacheTtlMs?: number; nowProvider?: () => Date }) {
    this.cacheTtlMs = Math.max(1_000, options?.cacheTtlMs ?? 3_600_000);
    this.nowProvider = options?.nowProvider ?? (() => new Date());
  }

  public isCacheStale(): boolean {
    if (!this.fetchedAt) return true;
    return this.nowProvider().getTime() - this.fetchedAt.getTime() >= this.cacheTtlMs;
  }

  public loadSnapshot(rawModels: OpenRouterRawModelRecord[], source: 'LIVE_API' | 'INJECTED' = 'INJECTED'): OpenRouterCatalogSnapshot {
    const now = this.nowProvider();
    this.cachedModels = rawModels.map((m) => normalizeOpenRouterModel(m, now));
    this.source = source;
    this.fetchedAt = now;
    return this.getSnapshot();
  }

  public async refreshFromAdapter(
    adapter: OpenRouterProviderAdapter,
    options?: { force?: boolean; outputModalities?: string; supportedParameters?: string },
  ): Promise<OpenRouterCatalogSnapshot> {
    if (!options?.force && !this.isCacheStale() && this.cachedModels.length > 0) {
      return this.getSnapshot();
    }
    const rawModels = await adapter.discoverModels({
      outputModalities: options?.outputModalities,
      supportedParameters: options?.supportedParameters,
    });
    const snapshot = this.loadSnapshot(rawModels, 'LIVE_API');
    adapter.updateDiscoveredModels(snapshot.models.map((m) => m.id));
    return snapshot;
  }

  public getSnapshot(): OpenRouterCatalogSnapshot {
    return {
      source: this.source,
      fetchedAt: this.fetchedAt ? this.fetchedAt.toISOString() : null,
      expiresAt: this.fetchedAt
        ? new Date(this.fetchedAt.getTime() + this.cacheTtlMs).toISOString()
        : null,
      modelCount: this.cachedModels.length,
      models: [...this.cachedModels],
    };
  }

  public listModels(filter?: {
    capability?: OpenRouterModelCapability;
    outputModality?: string;
    inputModality?: string;
    pricingStatus?: OpenRouterPricingStatus;
    includeAutoRouter?: boolean;
    query?: string;
  }): OpenRouterCatalogModel[] {
    const q = filter?.query?.trim().toLowerCase();
    return this.cachedModels.filter((m) => {
      if (filter?.includeAutoRouter === false && m.isAutoRouter) return false;
      if (filter?.capability && !m.capabilities.includes(filter.capability)) return false;
      if (
        filter?.outputModality &&
        !m.outputModalities.some((mod) => mod.toLowerCase() === filter.outputModality!.toLowerCase())
      ) {
        return false;
      }
      if (
        filter?.inputModality &&
        !m.inputModalities.some((mod) => mod.toLowerCase() === filter.inputModality!.toLowerCase())
      ) {
        return false;
      }
      if (filter?.pricingStatus && m.pricingStatus !== filter.pricingStatus) return false;
      if (q && !m.id.toLowerCase().includes(q) && !m.name.toLowerCase().includes(q) && !m.description.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }

  /**
   * Syncs discovered OpenRouter model routes into AIinALL's existing model_routes table.
   *
   * Rules enforced:
   * - Fail-closed: never auto-approves commercial dispatch (executable=false, commerciallyApprovedAt=null).
   * - Records pricing verification timestamp (lastVerifiedAt).
   * - Unknown / dynamic costs remain null (never coerced to 0).
   * - Never touches historical usage_records or pricing_versions.
   */
  public async syncRoutesToStore(
    store: DataStore,
    options?: { modelIds?: readonly string[] },
  ): Promise<OpenRouterCatalogSyncSummary> {
    const syncedAt = this.nowProvider();
    const filterSet = options?.modelIds ? new Set(options.modelIds) : null;
    const candidates = filterSet
      ? this.cachedModels.filter((m) => filterSet.has(m.id))
      : this.cachedModels;

    const existingModels = await store.listActiveModels();
    const byCode = new Map(existingModels.map((item) => [item.model.code, item.model]));
    const existingRoutes = await store.listModelRoutes({ providerCode: OPENROUTER_PROVIDER_CODE });
    const routeByKey = new Map(
      existingRoutes.map((r) => [`${r.modelId}:${r.upstreamModelId}`, r]),
    );

    let pendingApprovalCount = 0;
    let discoveredCount = 0;

    for (const model of candidates) {
      const matchedModel = byCode.get(model.id);
      if (!matchedModel) {
        // Store only routes mapped to registered catalog models so existing PricingVersion contracts stay intact.
        pendingApprovalCount += 1;
        continue;
      }

      const routeKey = `${matchedModel.id}:${model.id}`;
      const existingRoute = routeByKey.get(routeKey);
      const hasVerifiedCost =
        model.pricingStatus === 'VERIFIED' &&
        model.promptMicroUsdPer1M !== null &&
        model.completionMicroUsdPer1M !== null;

      await store.upsertModelRoute({
        modelId: matchedModel.id,
        providerCode: OPENROUTER_PROVIDER_CODE,
        upstreamModelId: model.id,
        priority: existingRoute?.priority ?? 50,
        enabled: existingRoute?.enabled ?? true,
        providerInputCost: hasVerifiedCost ? BigInt(model.promptMicroUsdPer1M!) : null,
        providerOutputCost: hasVerifiedCost ? BigInt(model.completionMicroUsdPer1M!) : null,
        providerCostCurrency: hasVerifiedCost ? 'USD_MICRO' : null,
        lastVerifiedAt: hasVerifiedCost ? syncedAt : null,
        lastVerifiedStatus: model.pricingStatus,
        visibleToCustomers: existingRoute?.visibleToCustomers ?? false,
        // STRICT FAIL-CLOSED: preserve prior approval, never auto-approve newly discovered routes
        executable: existingRoute?.executable ?? false,
        commerciallyApprovedAt: existingRoute?.commerciallyApprovedAt ?? null,
      });
      discoveredCount += 1;
      if (!existingRoute?.commerciallyApprovedAt) {
        pendingApprovalCount += 1;
      }
    }

    return {
      syncedAt: syncedAt.toISOString(),
      discoveredCount,
      autoApprovedCount: 0,
      pendingApprovalCount,
      historicalUsageModified: false,
    };
  }
}

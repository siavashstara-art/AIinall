import type { FastifyInstance } from 'fastify';
import { AppError } from '../configuration/errors.js';
import type { DataStore, ModelEntity, PricingVersionEntity, RoutingProfile } from '../database/types.js';
import { computeTokenCostMinor } from '../ledger/money.js';

import { adapterSupportsModel, type ProviderRegistry } from '../providers/contracts.js';

export class ModelsService {
  constructor(
    private readonly store: DataStore,
    private readonly providers?: ProviderRegistry,
  ) {}

  public async listModels() {
    const [items, allRoutes] = await Promise.all([
      this.store.listActiveModels(),
      this.store.listModelRoutes(),
    ]);
    const routesByModelId = new Map<string, typeof allRoutes>();
    for (const route of allRoutes) {
      const bucket = routesByModelId.get(route.modelId) ?? [];
      bucket.push(route);
      routesByModelId.set(route.modelId, bucket);
    }

    return items.map(({ model, activePricing }) => {
      const modelRoutes = routesByModelId.get(model.id) ?? [];
      const hasRoutesTableEntries = modelRoutes.length > 0;
      const visibleToCustomers = hasRoutesTableEntries
        ? modelRoutes.some((r) => r.visibleToCustomers)
        : model.isActive;
      const commerciallyApproved = modelRoutes.some((r) => r.commerciallyApprovedAt !== null);

      const isMediaCategory =
        model.hubCategory === 'IMAGE_GENERATION' ||
        model.hubCategory === 'VIDEO_GENERATION' ||
        model.hubCategory === 'MUSIC_AUDIO';

      let executable = false;
      let supportsStreamingActual = false;

      if (this.providers) {
        if (isMediaCategory) {
          const mediaType = model.hubCategory === 'IMAGE_GENERATION' ? 'IMAGE' : model.hubCategory === 'VIDEO_GENERATION' ? 'VIDEO' : null;
          executable = mediaType ? Boolean(this.providers.findVerifiedMediaAdapter(mediaType, model.code)) : false;
        } else if (hasRoutesTableEntries) {
          const readyRoutes = modelRoutes.filter((r) => {
            if (!r.enabled) return false;
            const adapter = this.providers!.getReadyAdapter(r.providerCode);
            return Boolean(adapter && adapterSupportsModel(adapter, r.upstreamModelId));
          });
          executable = readyRoutes.length > 0 && Boolean(activePricing);
          supportsStreamingActual = readyRoutes.some((r) => {
            const adapter = this.providers!.getReadyAdapter(r.providerCode);
            return Boolean(adapter?.supportsStreaming);
          });
        } else {
          const matchingAdapters = this.providers
            .listReadyAdapters()
            .filter((adapter) => adapterSupportsModel(adapter, model.code));
          executable = matchingAdapters.length > 0 && Boolean(activePricing);
          supportsStreamingActual = matchingAdapters.some((a) => a.supportsStreaming);
        }
      }

      return {
        id: model.id,
        code: model.code,
        displayName: model.displayName,
        routingProfile: model.routingProfile,
        contextWindow: model.contextWindow,
        supportsVision: model.supportsVision,
        supportsStreaming: executable ? supportsStreamingActual : false,
        visibleToCustomers,
        executable,
        commerciallyApproved,
        pricing: activePricing
          ? {
              pricingVersionId: activePricing.id,
              version: activePricing.version,
              currency: activePricing.currency,
              inputPricePer1MMinor: activePricing.inputPricePer1MMinor.toString(),
              outputPricePer1MMinor: activePricing.outputPricePer1MMinor.toString(),
              overheadPerReqMinor: activePricing.overheadPerReqMinor.toString(),
              effectiveFrom: activePricing.effectiveFrom.toISOString(),
            }
          : null,
      };
    });
  }

  public async resolveModelAndPricing(params: {
    modelCode?: string;
    profile?: RoutingProfile;
    requiresVision?: boolean;
  }): Promise<{ model: ModelEntity; pricing: PricingVersionEntity }> {
    const catalog = await this.store.listActiveModels();
    let chosen: { model: ModelEntity; activePricing: PricingVersionEntity | null } | undefined;

    if (params.modelCode) {
      chosen = catalog.find((item) => item.model.code === params.modelCode);
      if (!chosen) {
        throw new AppError(404, 'NOT_FOUND', `Model "${params.modelCode}" is not available.`);
      }
      if (params.requiresVision && !chosen.model.supportsVision) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          `Model "${params.modelCode}" does not support image inputs.`,
        );
      }
    } else {
      const targetProfile: RoutingProfile = params.profile ?? 'BALANCED';
      chosen =
        catalog.find(
          (item) =>
            item.model.routingProfile === targetProfile &&
            (!params.requiresVision || item.model.supportsVision),
        ) ?? catalog.find((item) => !params.requiresVision || item.model.supportsVision);
    }

    if (!chosen || !chosen.activePricing) {
      throw new AppError(404, 'NOT_FOUND', 'No active model with valid pricing version was found.');
    }

    return { model: chosen.model, pricing: chosen.activePricing };
  }

  public estimateWorstCaseCostMinor(params: {
    inputTokens: number;
    maxOutputTokens: number;
    pricing: PricingVersionEntity;
  }): bigint {
    return computeTokenCostMinor({
      inputTokens: params.inputTokens,
      outputTokens: params.maxOutputTokens,
      inputPricePer1MMinor: params.pricing.inputPricePer1MMinor,
      outputPricePer1MMinor: params.pricing.outputPricePer1MMinor,
      overheadPerReqMinor: params.pricing.overheadPerReqMinor,
    });
  }
}

export function registerModelsRoutes(
  app: FastifyInstance,
  modelsService: ModelsService,
): void {
  app.get('/api/v1/models', async () => {
    const models = await modelsService.listModels();
    return { models };
  });
}

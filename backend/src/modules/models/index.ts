import type { FastifyInstance } from 'fastify';
import { AppError } from '../configuration/errors.js';
import type { DataStore, ModelEntity, PricingVersionEntity, RoutingProfile } from '../database/types.js';
import { computeTokenCostMinor } from '../ledger/money.js';

export class ModelsService {
  constructor(private readonly store: DataStore) {}

  public async listModels() {
    const items = await this.store.listActiveModels();
    return items.map(({ model, activePricing }) => ({
      id: model.id,
      code: model.code,
      displayName: model.displayName,
      routingProfile: model.routingProfile,
      contextWindow: model.contextWindow,
      supportsVision: model.supportsVision,
      supportsStreaming: model.supportsStreaming,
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
    }));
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

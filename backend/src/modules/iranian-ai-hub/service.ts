import {
  FREE_OPEN_AI_MODELS,
  IRANIAN_AI_MODELS,
  IRANIAN_AI_PROVIDERS,
  type FreeOpenModelEntry,
  type IranianConnectionMethod,
  type IranianModelEntry,
  type IranianModelModality,
  type IranianProviderEntry,
  type IranianVerificationStatus,
  type OpenModelAccessCategory,
} from './contracts.js';
import type { AuditLogService } from '../audit-logs/service.js';
import type { DataStore } from '../database/types.js';
import type { ProviderRegistry } from '../providers/contracts.js';
import {
  buildNetworkProfiles,
  filterNetworkProfiles,
  NetworkRequestRepository,
  SOLIDARITY_MANIFESTO,
  summarizeNetworkProfiles,
  type CreateNetworkRequestInput,
  type IranianNetworkProfile,
  type NetworkCollaborationRequest,
  type NetworkFilterQuery,
  type NetworkModerationStatus,
  type SolidarityManifesto,
} from './network.js';

export interface ProviderFilterQuery {
  search?: string;
  modality?: IranianModelModality;
  connectionMethod?: IranianConnectionMethod;
  verificationStatus?: IranianVerificationStatus;
  persianSupportLevel?: IranianProviderEntry['persianSupportLevel'];
  pricingModel?: IranianProviderEntry['pricingModel'];
  directApiOnly?: boolean;
}

export interface OpenModelFilterQuery {
  search?: string;
  accessCategory?: OpenModelAccessCategory;
  origin?: FreeOpenModelEntry['origin'];
  productionOnly?: boolean;
  commercialAllowedOnly?: boolean;
}

export interface ProviderComparisonItem {
  provider: IranianProviderEntry;
  modelsCount: number;
  openWeightSupport: boolean;
  directApiAvailable: boolean;
  eligibleForLiveRouting: boolean;
  persianRating: number; // 1 to 5 scale
  commercialReadiness: boolean;
  tomanPaymentDirect: boolean;
}

export interface LiveRoutingEligibilityResult {
  providerCode: string;
  eligible: boolean;
  reasons: string[];
}

export class IranianAiHubService {
  private readonly providers: IranianProviderEntry[] = [...IRANIAN_AI_PROVIDERS];
  private readonly models: IranianModelEntry[] = [...IRANIAN_AI_MODELS];
  private readonly openModels: FreeOpenModelEntry[] = [...FREE_OPEN_AI_MODELS];
  private readonly registry?: ProviderRegistry | null;
  private readonly networkRequests: NetworkRequestRepository;

  constructor(deps?: {
    store?: DataStore | null;
    providerRegistry?: ProviderRegistry | null;
    audit?: AuditLogService | null;
  }) {
    this.registry = deps?.providerRegistry ?? null;
    this.networkRequests = new NetworkRequestRepository(deps?.store ?? null, deps?.audit ?? null);
  }

  public getManifesto(): SolidarityManifesto {
    return SOLIDARITY_MANIFESTO;
  }

  public listNetworkProfiles(filters?: NetworkFilterQuery): {
    profiles: IranianNetworkProfile[];
    summary: ReturnType<typeof summarizeNetworkProfiles>;
  } {
    const all = buildNetworkProfiles(this.registry);
    const filtered = filterNetworkProfiles(all, filters);
    return {
      profiles: filtered,
      summary: summarizeNetworkProfiles(all),
    };
  }

  public getNetworkProfile(idOrSlug: string): IranianNetworkProfile | null {
    const all = buildNetworkProfiles(this.registry);
    return all.find((p) => p.id === idOrSlug || p.slug === idOrSlug) ?? null;
  }

  public createNetworkRequest(
    userId: string,
    input: CreateNetworkRequestInput,
    correlationId: string,
  ): Promise<NetworkCollaborationRequest> {
    return this.networkRequests.createRequest(userId, input, correlationId);
  }

  public listMyNetworkRequests(userId: string): Promise<NetworkCollaborationRequest[]> {
    return this.networkRequests.listMine(userId);
  }

  public listAdminNetworkRequests(status?: NetworkModerationStatus): Promise<NetworkCollaborationRequest[]> {
    return this.networkRequests.listForAdmin(status);
  }

  public reviewNetworkRequest(
    requestId: string,
    adminUserId: string,
    patch: { moderationStatus: NetworkModerationStatus; adminReviewNote?: string | null },
    correlationId: string,
  ): Promise<NetworkCollaborationRequest> {
    return this.networkRequests.reviewRequest(requestId, adminUserId, patch, correlationId);
  }

  public listProviders(filters?: ProviderFilterQuery): IranianProviderEntry[] {
    let result = this.providers;

    if (filters?.search) {
      const q = filters.search.toLowerCase().trim();
      result = result.filter(
        (p) =>
          p.nameFa.toLowerCase().includes(q) ||
          p.nameEn.toLowerCase().includes(q) ||
          p.code.toLowerCase().includes(q) ||
          p.descriptionFa.toLowerCase().includes(q) ||
          p.descriptionEn.toLowerCase().includes(q),
      );
    }

    if (filters?.modality) {
      result = result.filter((p) => p.modalities.includes(filters.modality!));
    }

    if (filters?.connectionMethod) {
      result = result.filter((p) => p.connectionMethod === filters.connectionMethod);
    }

    if (filters?.verificationStatus) {
      result = result.filter((p) => p.verificationStatus === filters.verificationStatus);
    }

    if (filters?.persianSupportLevel) {
      result = result.filter((p) => p.persianSupportLevel === filters.persianSupportLevel);
    }

    if (filters?.pricingModel) {
      result = result.filter((p) => p.pricingModel === filters.pricingModel);
    }

    if (filters?.directApiOnly) {
      result = result.filter((p) => p.connectionMethod === 'DIRECT_API');
    }

    return result;
  }

  public getProviderByCode(code: string): IranianProviderEntry | null {
    return this.providers.find((p) => p.code === code) ?? null;
  }

  public listModels(providerCode?: string): IranianModelEntry[] {
    if (providerCode) {
      return this.models.filter((m) => m.providerCode === providerCode);
    }
    return this.models;
  }

  public listOpenModels(filters?: OpenModelFilterQuery): FreeOpenModelEntry[] {
    let result = this.openModels;

    if (filters?.search) {
      const q = filters.search.toLowerCase().trim();
      result = result.filter(
        (m) =>
          m.nameFa.toLowerCase().includes(q) ||
          m.nameEn.toLowerCase().includes(q) ||
          m.modelId.toLowerCase().includes(q) ||
          m.hostingProvider.toLowerCase().includes(q),
      );
    }
    if (filters?.accessCategory) {
      result = result.filter((m) => m.accessCategory === filters.accessCategory);
    }
    if (filters?.origin) {
      result = result.filter((m) => m.origin === filters.origin);
    }
    if (filters?.productionOnly) {
      result = result.filter((m) => m.productionDependencyAllowed && !m.experimentalOnly);
    }
    if (filters?.commercialAllowedOnly) {
      result = result.filter((m) => m.commercialUsePermitted === true);
    }

    return result;
  }

  /**
   * Fail-closed gate ensuring unverified or web-only Iranian services never enter live Smart Router traffic.
   */
  public checkLiveRoutingEligibility(code: string): LiveRoutingEligibilityResult {
    const provider = this.getProviderByCode(code);
    if (!provider) {
      return { providerCode: code, eligible: false, reasons: ['PROVIDER_NOT_FOUND'] };
    }
    const reasons: string[] = [];
    if (provider.connectionMethod !== 'DIRECT_API') {
      reasons.push(`CONNECTION_METHOD_${provider.connectionMethod}_NOT_API`);
    }
    if (provider.verificationStatus !== 'LIVE_API_VERIFIED') {
      reasons.push(`STATUS_${provider.verificationStatus}_NOT_LIVE_VERIFIED`);
    }
    if (provider.commercialUsePermitted !== true) {
      reasons.push('COMMERCIAL_USE_UNVERIFIED_OR_DISALLOWED');
    }
    if (!provider.activeInLiveRouting) {
      reasons.push('NOT_ACTIVATED_FOR_LIVE_ROUTING');
    }
    return {
      providerCode: provider.code,
      eligible: reasons.length === 0,
      reasons,
    };
  }

  public getComparisonMatrix(): {
    providers: ProviderComparisonItem[];
    summary: {
      totalProviders: number;
      directApiCount: number;
      liveVerifiedCount: number;
      openSourceCount: number;
      officialWebCount: number;
      freeOpenModelsCount: number;
    };
  } {
    const items: ProviderComparisonItem[] = this.providers.map((p) => {
      const pModels = this.models.filter((m) => m.providerCode === p.code);
      let persianRating = 3;
      if (p.persianSupportLevel === 'NATIVE') persianRating = 5;
      else if (p.persianSupportLevel === 'STRONG') persianRating = 4;
      else if (p.persianSupportLevel === 'MODERATE') persianRating = 3;
      else persianRating = 2;

      return {
        provider: p,
        modelsCount: pModels.length,
        openWeightSupport: p.providerType === 'OPEN_WEIGHT_HOST' || p.connectionMethod === 'OPEN_WEIGHT_DOWNLOAD',
        directApiAvailable: p.connectionMethod === 'DIRECT_API',
        eligibleForLiveRouting: this.checkLiveRoutingEligibility(p.code).eligible,
        persianRating,
        commercialReadiness: p.commercialUsePermitted === true,
        tomanPaymentDirect: p.pricingModel === 'PAID_TOMAN',
      };
    });

    return {
      providers: items,
      summary: {
        totalProviders: this.providers.length,
        directApiCount: this.providers.filter((p) => p.connectionMethod === 'DIRECT_API').length,
        liveVerifiedCount: this.providers.filter((p) => p.verificationStatus === 'LIVE_API_VERIFIED').length,
        openSourceCount: this.providers.filter((p) => p.verificationStatus === 'OPEN_SOURCE_MODEL').length,
        officialWebCount: this.providers.filter((p) => p.connectionMethod === 'OFFICIAL_WEB_ACCESS').length,
        freeOpenModelsCount: this.openModels.length,
      },
    };
  }
}

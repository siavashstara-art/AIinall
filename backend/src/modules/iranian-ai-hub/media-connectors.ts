import crypto from 'node:crypto';
import net from 'node:net';
import type { AuditLogService } from '../audit-logs/service.js';
import { AppError } from '../configuration/errors.js';
import {
  DEFAULT_FREE_MEDIA_EDIT_ENGINES,
  IRANIAN_AI_PROVIDERS,
  type FreeMediaEditEngineEntry,
  type MediaConnectorKind,
  type MediaEditOperation,
} from './contracts.js';

export interface RegisteredMediaConnectorPublicDto {
  id: string;
  code: string;
  displayName: string;
  kind: MediaConnectorKind;
  baseUrl: string;
  authMode: 'NONE' | 'BEARER' | 'X_API_KEY';
  hasApiKey: boolean;
  supportedOperations: MediaEditOperation[];
  freeTierNote: string | null;
  lastHealthStatus: 'UNTESTED' | 'HEALTHY' | 'UNREACHABLE' | 'ERROR';
  lastHealthCheckAt: string | null;
  lastLatencyMs: number | null;
  lastError: string | null;
  createdAt: string;
}

interface InternalMediaConnector extends RegisteredMediaConnectorPublicDto {
  apiKey: string | null;
}

export interface RegisterMediaConnectorInput {
  code: string;
  displayName: string;
  kind: MediaConnectorKind;
  baseUrl: string;
  authMode: 'NONE' | 'BEARER' | 'X_API_KEY';
  apiKey?: string | null;
  supportedOperations: MediaEditOperation[];
  freeTierNote?: string | null;
}

export interface MediaEditExecutionInput {
  userId: string;
  operation: MediaEditOperation;
  connectorId?: string;
  prompt?: string;
  sourceAssetUrl?: string;
  sourceBase64?: string;
  mimeType?: string;
  correlationId: string;
}

function isPrivateOrBlockedHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().trim();
  if (
    lower === 'localhost' ||
    lower === 'metadata.google.internal' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }

  const ipVersion = net.isIP(lower);
  if (ipVersion === 4) {
    const [a = -1, b = -1] = lower.split('.').map((n) => Number(n));
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
  } else if (ipVersion === 6) {
    if (lower === '::1' || lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) {
      return true;
    }
  }
  return false;
}

export function validateConnectorBaseUrl(rawUrl: string, requireHttps: boolean): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new AppError(400, 'VALIDATION_ERROR', 'Connector baseUrl must be a valid absolute URL.');
  }

  if (parsed.username || parsed.password) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Connector baseUrl must not embed credentials.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new AppError(400, 'VALIDATION_ERROR', 'Only http:// or https:// connector URLs are allowed.');
  }
  if (requireHttps && parsed.protocol !== 'https:') {
    throw new AppError(400, 'VALIDATION_ERROR', 'HTTPS is required for media connectors in production.');
  }
  if (requireHttps && isPrivateOrBlockedHost(parsed.hostname)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Private, loopback, or metadata hosts are blocked for connectors.');
  }
  return parsed.toString().replace(/\/+$/, '');
}

function toPublicDto(item: InternalMediaConnector): RegisteredMediaConnectorPublicDto {
  const { apiKey: _secret, ...pub } = item;
  return pub;
}

export class IranianMediaConnectorService {
  private readonly connectors = new Map<string, InternalMediaConnector>();
  private readonly requireHttps: boolean;
  private readonly fetchImpl: typeof fetch;

  constructor(
    private readonly audit: AuditLogService,
    options?: {
      requireHttps?: boolean;
      defaultBaseUrl?: string;
      defaultApiKey?: string;
      fetchImpl?: typeof fetch;
    },
  ) {
    this.requireHttps = options?.requireHttps ?? false;
    this.fetchImpl = options?.fetchImpl ?? fetch;

    const envBase = options?.defaultBaseUrl?.trim() ?? '';
    if (envBase) {
      try {
        const safeUrl = validateConnectorBaseUrl(envBase, this.requireHttps);
        const key = options?.defaultApiKey?.trim() || null;
        this.connectors.set('conn-env-default', {
          id: 'conn-env-default',
          code: 'iranian-media-env',
          displayName: 'Configured Iranian Media Connector (ENV)',
          kind: key ? 'IRANIAN_FREE_API' : 'OPEN_WEIGHT_SELF_HOSTED',
          baseUrl: safeUrl,
          authMode: key ? 'BEARER' : 'NONE',
          hasApiKey: Boolean(key),
          apiKey: key,
          supportedOperations: [
            'REMOVE_BG',
            'INPAINT',
            'UPSCALE',
            'FACE_RESTORE',
            'PROMPT_EDIT',
            'IMAGE_TO_VIDEO',
            'VIDEO_EDIT',
            'VIDEO_SUBTITLE_DUB',
          ],
          freeTierNote: 'Configured via server environment (IRANIAN_MEDIA_API_BASE_URL).',
          lastHealthStatus: 'UNTESTED',
          lastHealthCheckAt: null,
          lastLatencyMs: null,
          lastError: null,
          createdAt: new Date().toISOString(),
        });
      } catch {
        // Ignore invalid optional env URL safely instead of crashing startup
      }
    }
  }

  public listFreeOpenEngines(operation?: MediaEditOperation): FreeMediaEditEngineEntry[] {
    if (!operation) return [...DEFAULT_FREE_MEDIA_EDIT_ENGINES];
    return DEFAULT_FREE_MEDIA_EDIT_ENGINES.filter((e) => e.operations.includes(operation));
  }

  public listConnectors(): RegisteredMediaConnectorPublicDto[] {
    return Array.from(this.connectors.values()).map(toPublicDto);
  }

  public getUnifiedCatalog(operation?: MediaEditOperation) {
    const freeEngines = this.listFreeOpenEngines(operation);
    const iranianMediaProviders = IRANIAN_AI_PROVIDERS.filter(
      (p) =>
        p.modalities.includes('IMAGE_GEN') ||
        p.modalities.includes('IMAGE_EDIT') ||
        p.modalities.includes('VIDEO_GEN') ||
        p.modalities.includes('VIDEO_EDIT'),
    ).map((p) => ({
      code: p.code,
      nameFa: p.nameFa,
      nameEn: p.nameEn,
      connectionMethod: p.connectionMethod,
      verificationStatus: p.verificationStatus,
      pricingModel: p.pricingModel,
      modalities: p.modalities,
      officialWebsite: p.officialWebsite,
      officialDocsUrl: p.officialDocsUrl,
      verifiedQuotaDescription: p.verifiedQuotaDescription,
      activeInLiveRouting: p.activeInLiveRouting,
      routingWarningFa: p.routingWarningFa ?? null,
      routingWarningEn: p.routingWarningEn ?? null,
    }));
    const registeredConnectors = this.listConnectors().filter(
      (c) => !operation || c.supportedOperations.includes(operation),
    );

    return {
      freeOpenEngines: freeEngines,
      iranianMediaProviders,
      registeredConnectors,
      summary: {
        freeOpenEnginesCount: freeEngines.length,
        iranianMediaProvidersCount: iranianMediaProviders.length,
        registeredConnectorsCount: registeredConnectors.length,
        healthyConnectorsCount: registeredConnectors.filter((c) => c.lastHealthStatus === 'HEALTHY').length,
      },
    };
  }

  public async registerConnector(
    input: RegisterMediaConnectorInput,
    actorUserId: string,
    correlationId: string,
  ): Promise<RegisteredMediaConnectorPublicDto> {
    const safeUrl = validateConnectorBaseUrl(input.baseUrl, this.requireHttps);
    const normalizedCode = input.code.trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9_-]{1,47}$/.test(normalizedCode)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Connector code must be 2-48 lowercase alphanumeric/hyphen characters.');
    }

    const trimmedKey = input.apiKey?.trim() || null;
    if (input.authMode !== 'NONE' && !trimmedKey) {
      throw new AppError(400, 'VALIDATION_ERROR', 'An API key is required when authMode is BEARER or X_API_KEY.');
    }

    const id = `conn_${crypto.randomUUID()}`;
    const record: InternalMediaConnector = {
      id,
      code: normalizedCode,
      displayName: input.displayName.trim(),
      kind: input.kind,
      baseUrl: safeUrl,
      authMode: input.authMode,
      hasApiKey: Boolean(trimmedKey),
      apiKey: trimmedKey,
      supportedOperations: Array.from(new Set(input.supportedOperations)),
      freeTierNote: input.freeTierNote?.trim() || null,
      lastHealthStatus: 'UNTESTED',
      lastHealthCheckAt: null,
      lastLatencyMs: null,
      lastError: null,
      createdAt: new Date().toISOString(),
    };

    this.connectors.set(id, record);

    await this.audit.record({
      actorUserId,
      action: 'iranian_hub.media_connector_registered',
      resourceType: 'media_connector',
      resourceId: id,
      correlationId,
      outcome: 'SUCCESS',
      metadata: {
        code: record.code,
        kind: record.kind,
        baseUrl: record.baseUrl,
        supportedOperations: record.supportedOperations,
        hasApiKey: record.hasApiKey,
      },
    });

    return toPublicDto(record);
  }

  public async removeConnector(id: string, actorUserId: string, correlationId: string): Promise<boolean> {
    const existed = this.connectors.delete(id);
    if (!existed) {
      throw new AppError(404, 'NOT_FOUND', `Media connector '${id}' not found.`);
    }
    await this.audit.record({
      actorUserId,
      action: 'iranian_hub.media_connector_removed',
      resourceType: 'media_connector',
      resourceId: id,
      correlationId,
      outcome: 'SUCCESS',
    });
    return true;
  }

  private buildAuthHeaders(connector: InternalMediaConnector): Record<string, string> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (connector.apiKey) {
      if (connector.authMode === 'BEARER') {
        headers.Authorization = `Bearer ${connector.apiKey}`;
      } else if (connector.authMode === 'X_API_KEY') {
        headers['X-API-Key'] = connector.apiKey;
      }
    }
    return headers;
  }

  public async testConnectorHealth(id: string): Promise<RegisteredMediaConnectorPublicDto> {
    const connector = this.connectors.get(id);
    if (!connector) {
      throw new AppError(404, 'NOT_FOUND', `Media connector '${id}' not found.`);
    }

    const startedAt = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);

    try {
      const res = await this.fetchImpl(`${connector.baseUrl}/health`, {
        method: 'GET',
        headers: this.buildAuthHeaders(connector),
        redirect: 'error',
        signal: controller.signal,
      });
      connector.lastLatencyMs = Date.now() - startedAt;
      connector.lastHealthCheckAt = new Date().toISOString();
      if (res.ok) {
        connector.lastHealthStatus = 'HEALTHY';
        connector.lastError = null;
      } else {
        connector.lastHealthStatus = 'ERROR';
        connector.lastError = `Upstream returned HTTP ${res.status}`;
      }
    } catch (err) {
      connector.lastLatencyMs = Date.now() - startedAt;
      connector.lastHealthCheckAt = new Date().toISOString();
      connector.lastHealthStatus = 'UNREACHABLE';
      connector.lastError = err instanceof Error ? err.message.slice(0, 160) : 'Connection failed.';
    } finally {
      clearTimeout(timer);
    }

    return toPublicDto(connector);
  }

  public async executeEdit(input: MediaEditExecutionInput) {
    const candidate = input.connectorId
      ? this.connectors.get(input.connectorId)
      : Array.from(this.connectors.values()).find((c) => c.supportedOperations.includes(input.operation));

    if (!candidate) {
      return {
        executed: false as const,
        statusCode: 501,
        code: 'MEDIA_CONNECTOR_NOT_CONFIGURED',
        message:
          'No live Iranian or self-hosted media editing connector is registered for this operation yet. No funds were charged. Connect a free open-weight engine or verified Iranian API below.',
        freeAlternatives: this.listFreeOpenEngines(input.operation),
      };
    }

    if (!candidate.supportedOperations.includes(input.operation)) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        `Connector '${candidate.code}' does not declare support for '${input.operation}'.`,
      );
    }

    if (input.sourceAssetUrl) {
      validateConnectorBaseUrl(input.sourceAssetUrl, this.requireHttps);
    }

    const startedAt = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30_000);

    try {
      const res = await this.fetchImpl(`${candidate.baseUrl}/edit`, {
        method: 'POST',
        headers: {
          ...this.buildAuthHeaders(candidate),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          operation: input.operation,
          prompt: input.prompt ?? null,
          sourceAssetUrl: input.sourceAssetUrl ?? null,
          sourceBase64: input.sourceBase64 ?? null,
          mimeType: input.mimeType ?? null,
        }),
        redirect: 'error',
        signal: controller.signal,
      });

      const latencyMs = Date.now() - startedAt;
      if (!res.ok) {
        await this.audit.record({
          actorUserId: input.userId,
          action: 'iranian_hub.media_edit_failed',
          resourceType: 'media_connector',
          resourceId: candidate.id,
          correlationId: input.correlationId,
          outcome: 'FAILURE',
          metadata: { operation: input.operation, statusCode: res.status },
        });
        throw new AppError(502, 'UPSTREAM_SERVER_ERROR', `Media connector '${candidate.code}' returned HTTP ${res.status}.`);
      }

      const data = (await res.json()) as Record<string, unknown>;
      await this.audit.record({
        actorUserId: input.userId,
        action: 'iranian_hub.media_edit_executed',
        resourceType: 'media_connector',
        resourceId: candidate.id,
        correlationId: input.correlationId,
        outcome: 'SUCCESS',
        metadata: { operation: input.operation, latencyMs },
      });

      return {
        executed: true as const,
        statusCode: 200,
        connectorCode: candidate.code,
        operation: input.operation,
        costStatus: candidate.kind === 'OPEN_WEIGHT_SELF_HOSTED' || candidate.kind === 'IRANIAN_FREE_API'
          ? 'FREE_TIER_CONNECTOR'
          : 'UNKNOWN',
        latencyMs,
        result: {
          outputUrl: typeof data.outputUrl === 'string' ? data.outputUrl : null,
          outputBase64: typeof data.outputBase64 === 'string' ? data.outputBase64 : null,
          mimeType: typeof data.mimeType === 'string' ? data.mimeType : null,
        },
      };
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError(
        502,
        'UPSTREAM_NETWORK_ERROR',
        err instanceof Error ? `Failed to contact media connector: ${err.message}` : 'Failed to contact media connector.',
      );
    } finally {
      clearTimeout(timer);
    }
  }
}

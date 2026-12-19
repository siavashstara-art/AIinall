import type { FastifyReply, FastifyRequest } from 'fastify';
import type { AuditLogService } from '../audit-logs/service.js';
import type { AppConfig } from '../configuration/env.js';
import { AppError } from '../configuration/errors.js';
import { ROLE_CODES } from '../database/seeds.js';
import { ApiKeyRateLimiter } from '../api-keys/index.js';
import type { DataStore, UserEntity } from '../database/types.js';
import { generateOpaqueToken, hashPassword, hashSecretToken, verifyPassword } from './crypto.js';

export interface PublicUserView {
  id: string;
  email: string;
  displayName: string;
  locale: string;
  isActive: boolean;
  roles: string[];
  createdAt: string;
}

export interface AuthResult {
  user: PublicUserView;
  sessionToken: string;
  expiresAt: string;
}

export interface RequestMeta {
  correlationId: string;
  ipAddress: string | null;
  userAgent: string | null;
}

export class AuthenticationService {
  private readonly apiKeyLimiter: ApiKeyRateLimiter;

  constructor(
    private readonly store: DataStore,
    private readonly audit: AuditLogService,
    private readonly config: AppConfig,
    apiKeyLimiter?: ApiKeyRateLimiter,
  ) {
    this.apiKeyLimiter = apiKeyLimiter ?? new ApiKeyRateLimiter();
  }

  public async register(
    input: { email: string; password: string; displayName: string; locale?: 'fa' | 'ar' | 'en' | 'es' | 'fr' },
    meta: RequestMeta,
  ): Promise<AuthResult> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const existing = await this.store.findUserByEmail(normalizedEmail);
    if (existing) {
      await this.audit.record({
        actorUserId: null,
        action: 'auth.register',
        resourceType: 'user',
        correlationId: meta.correlationId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        outcome: 'DENIED',
        metadata: { reason: 'email_exists' },
      });
      throw new AppError(409, 'CONFLICT', 'An account with this email already exists.');
    }

    const passwordHash = await hashPassword(input.password);
    const rawToken = generateOpaqueToken('tvns_');
    const tokenHash = hashSecretToken(rawToken, this.config.sessionSecret);
    const expiresAt = new Date(Date.now() + this.config.sessionTtlMs);

    const { user, roles } = await this.store.runTransaction(async (tx) => {
      const createdUser = await tx.createUser({
        email: normalizedEmail,
        passwordHash,
        displayName: input.displayName.trim(),
        locale: input.locale ?? 'fa',
        isActive: true,
        emailVerifiedAt: null,
      });
      await tx.assignRoleToUser(createdUser.id, ROLE_CODES.USER);
      await tx.assignRoleToUser(createdUser.id, ROLE_CODES.DEVELOPER);
      await tx.createWalletWithAccounts(createdUser.id, 'IRR_TOMAN');
      const now = new Date();
      await tx.upsertUserSubscription({
        userId: createdUser.id,
        tierCode: 'FREE',
        effectiveFrom: now,
        updatedByUserId: createdUser.id,
      });
      const voicePolicy = await tx.findVoiceTierPolicy('FREE');
      const mediaPolicy = await tx.findMediaTierPolicy('FREE');
      if (voicePolicy && mediaPolicy) {
        await tx.createSubscriptionEntitlementSnapshot({
          userId: createdUser.id,
          previousTierCode: null,
          tierCode: 'FREE',
          reason: 'Initial account registration',
          purchaseAmountMinor: 0n,
          currency: 'IRR_TOMAN',
          ledgerTransactionId: null,
          voiceIncludedSeconds: voicePolicy.includedSeconds,
          voiceRollingWindowHours: voicePolicy.rollingWindowHours,
          imageEnabled: mediaPolicy.imageEnabled,
          imageQuotaLimit: mediaPolicy.imageQuotaLimit,
          imageResetPeriodHours: mediaPolicy.imageResetPeriodHours,
          videoEnabled: mediaPolicy.videoEnabled,
          videoQuotaLimit: mediaPolicy.videoQuotaLimit,
          videoResetPeriodHours: mediaPolicy.videoResetPeriodHours,
          policySnapshotJson: {
            voice: {
              includedSeconds: voicePolicy.includedSeconds,
              rollingWindowHours: voicePolicy.rollingWindowHours,
              maxSessionSeconds: voicePolicy.maxSessionSeconds,
              overagePricePerMinuteMinor: voicePolicy.overagePricePerMinuteMinor.toString(),
              allowedVoiceModelCodes: voicePolicy.allowedVoiceModelCodes,
            },
            media: {
              imageEnabled: mediaPolicy.imageEnabled,
              imageQuotaLimit: mediaPolicy.imageQuotaLimit,
              imageResetPeriodHours: mediaPolicy.imageResetPeriodHours,
              imageOveragePriceMinor: mediaPolicy.imageOveragePriceMinor.toString(),
              videoEnabled: mediaPolicy.videoEnabled,
              videoQuotaLimit: mediaPolicy.videoQuotaLimit,
              videoResetPeriodHours: mediaPolicy.videoResetPeriodHours,
              videoOveragePriceMinor: mediaPolicy.videoOveragePriceMinor.toString(),
            },
          },
          actorUserId: createdUser.id,
          effectiveFrom: now,
        });
      }
      await tx.createSession({
        userId: createdUser.id,
        tokenHash,
        userAgent: meta.userAgent,
        ipAddress: meta.ipAddress,
        expiresAt,
        revokedAt: null,
      });
      const assignedRoles = await tx.getUserRoleCodes(createdUser.id);
      await this.audit.record(
        {
          actorUserId: createdUser.id,
          action: 'auth.register',
          resourceType: 'user',
          resourceId: createdUser.id,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          outcome: 'SUCCESS',
        },
        tx,
      );
      return { user: createdUser, roles: assignedRoles };
    });

    return {
      user: this.toPublicUser(user, roles),
      sessionToken: rawToken,
      expiresAt: expiresAt.toISOString(),
    };
  }

  public async login(
    input: { email: string; password: string },
    meta: RequestMeta,
  ): Promise<AuthResult> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const user = await this.store.findUserByEmail(normalizedEmail);
    if (!user || !user.isActive) {
      await this.audit.record({
        actorUserId: user?.id ?? null,
        action: 'auth.login',
        resourceType: 'session',
        correlationId: meta.correlationId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        outcome: 'DENIED',
        metadata: { reason: 'invalid_credentials_or_inactive' },
      });
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid email or password.');
    }

    const valid = await verifyPassword(input.password, user.passwordHash);
    if (!valid) {
      await this.audit.record({
        actorUserId: user.id,
        action: 'auth.login',
        resourceType: 'session',
        resourceId: user.id,
        correlationId: meta.correlationId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        outcome: 'DENIED',
        metadata: { reason: 'invalid_password' },
      });
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid email or password.');
    }

    const rawToken = generateOpaqueToken('tvns_');
    const tokenHash = hashSecretToken(rawToken, this.config.sessionSecret);
    const expiresAt = new Date(Date.now() + this.config.sessionTtlMs);

    const roles = await this.store.runTransaction(async (tx) => {
      await tx.createSession({
        userId: user.id,
        tokenHash,
        userAgent: meta.userAgent,
        ipAddress: meta.ipAddress,
        expiresAt,
        revokedAt: null,
      });
      await this.audit.record(
        {
          actorUserId: user.id,
          action: 'auth.login',
          resourceType: 'session',
          resourceId: user.id,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          outcome: 'SUCCESS',
        },
        tx,
      );
      return tx.getUserRoleCodes(user.id);
    });

    return {
      user: this.toPublicUser(user, roles),
      sessionToken: rawToken,
      expiresAt: expiresAt.toISOString(),
    };
  }

  public async logout(sessionId: string, userId: string, meta: RequestMeta): Promise<void> {
    await this.store.runTransaction(async (tx) => {
      await tx.revokeSession(sessionId, new Date());
      await this.audit.record(
        {
          actorUserId: userId,
          action: 'auth.logout',
          resourceType: 'session',
          resourceId: sessionId,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          outcome: 'SUCCESS',
        },
        tx,
      );
    });
  }

  public authenticate = async (req: FastifyRequest, _reply: FastifyReply): Promise<void> => {
    const authHeader = req.headers.authorization;
    const xApiKeyHeader = req.headers['x-api-key'];
    const xApiKey = typeof xApiKeyHeader === 'string' ? xApiKeyHeader.trim() : '';

    let rawToken = '';
    if (authHeader && authHeader.startsWith('Bearer ')) {
      rawToken = authHeader.slice('Bearer '.length).trim();
    } else if (xApiKey) {
      rawToken = xApiKey;
    } else {
      throw new AppError(401, 'UNAUTHORIZED', 'Missing Bearer session token or API key.');
    }

    if (!rawToken) {
      throw new AppError(401, 'UNAUTHORIZED', 'Empty authentication token.');
    }

    // Developer API key authentication path (tvn_live_...)
    if (rawToken.startsWith('tvn_live_')) {
      const keyHash = hashSecretToken(rawToken, this.config.sessionSecret);
      const apiKey = await this.store.findApiKeyByHash(keyHash);
      if (!apiKey) {
        throw new AppError(401, 'UNAUTHORIZED', 'API key is invalid.');
      }
      if (apiKey.status !== 'ACTIVE' || apiKey.revokedAt !== null) {
        throw new AppError(401, 'UNAUTHORIZED', `API key is ${apiKey.status.toLowerCase()} or revoked.`);
      }
      if (apiKey.expiresAt !== null && apiKey.expiresAt.getTime() <= Date.now()) {
        throw new AppError(401, 'UNAUTHORIZED', 'API key has expired.');
      }

      const user = await this.store.findUserById(apiKey.userId);
      if (!user || !user.isActive) {
        throw new AppError(401, 'UNAUTHORIZED', 'API key owner account is inactive or unavailable.');
      }

      const rateCheck = this.apiKeyLimiter.checkAndConsume(apiKey.id, apiKey.rateLimitRpm);
      if (!rateCheck.allowed) {
        throw new AppError(
          429,
          'RATE_LIMITED',
          `API key rate limit exceeded (${apiKey.rateLimitRpm} requests/min).`,
          { retryAfterMs: rateCheck.retryAfterMs, apiKeyId: apiKey.id },
        );
      }

      const [roles, permissions] = await Promise.all([
        this.store.getUserRoleCodes(user.id),
        this.store.getUserPermissionCodes(user.id),
      ]);

      req.auth = {
        userId: user.id,
        email: user.email,
        sessionId: `api_key:${apiKey.id}`,
        authType: 'api_key',
        apiKeyId: apiKey.id,
        roles,
        permissions,
      };
      return;
    }

    // Reject x-api-key header if it does not carry a valid tvn_live_ prefix
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid API key format.');
    }

    const tokenHash = hashSecretToken(rawToken, this.config.sessionSecret);
    const session = await this.store.findSessionByTokenHash(tokenHash);
    if (!session || session.revokedAt !== null || session.expiresAt.getTime() <= Date.now()) {
      throw new AppError(401, 'UNAUTHORIZED', 'Session is invalid, expired, or revoked.');
    }

    const user = await this.store.findUserById(session.userId);
    if (!user || !user.isActive) {
      throw new AppError(401, 'UNAUTHORIZED', 'Account is inactive or unavailable.');
    }

    const [roles, permissions] = await Promise.all([
      this.store.getUserRoleCodes(user.id),
      this.store.getUserPermissionCodes(user.id),
    ]);

    req.auth = {
      userId: user.id,
      email: user.email,
      sessionId: session.id,
      authType: 'session',
      apiKeyId: null,
      roles,
      permissions,
    };
  };

  private toPublicUser(user: UserEntity, roles: string[]): PublicUserView {
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      locale: user.locale,
      isActive: user.isActive,
      roles,
      createdAt: user.createdAt.toISOString(),
    };
  }
}

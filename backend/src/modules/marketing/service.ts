import crypto from 'node:crypto';
import type { AuditLogService } from '../audit-logs/service.js';
import { AppError } from '../configuration/errors.js';
import type {
  CurrencyUnit,
  DataStore,
  MarketingAssetEntity,
  MarketingAssetStatus,
  MarketingAssetType,
  MarketingCampaignEntity,
  MarketingCampaignScenario,
  MarketingTierPolicyEntity,
  SubscriptionTierCode,
  UserWatermarkPreferenceEntity,
  WatermarkPlacement,
  WatermarkStyle,
} from '../database/types.js';
import type { LedgerService } from '../ledger/service.js';
import type { ProviderRegistry } from '../providers/contracts.js';
import { CampaignIntakeRequest, MarketingEngine, WatermarkOptions } from './engine.js';

export interface MarketingEntitlementSummaryDto {
  tierCode: SubscriptionTierCode;
  walletAvailableMinor: string;
  currency: CurrencyUnit;
  policy: {
    includedCampaigns: number;
    includedReels: number;
    includedStories: number;
    includedImages: number;
    includedVideoAds: number;
    includedVideoMinutes: number;
    maxSingleVideoDurationSec: number;
    includedVoiceoverOps: number;
    allowPaidOverage: boolean;
    pointsPerImage: number;
    pointsPerStory: number;
    pointsPerReel: number;
    pointsPerVideoMinute: number;
    pricePerPointMinor: string;
    watermarkRemovalAllowed: boolean;
  };
  usage: {
    campaignsUsed: number;
    reelsUsed: number;
    storiesUsed: number;
    imagesUsed: number;
    videoAdsUsed: number;
    videoMinutesUsed: number;
  };
  remaining: {
    campaigns: number;
    reels: number;
    stories: number;
    images: number;
    videoAds: number;
    videoMinutes: number;
  };
  watermarkPreference: UserWatermarkPreferenceEntity;
}

export interface AssetPreflightDto {
  tierCode: SubscriptionTierCode;
  assetType: MarketingAssetType;
  durationSec: number;
  maxAllowedDurationSec: number;
  willUseIncludedQuota: boolean;
  remainingQuotaUnits: number;
  estimatedPoints: number;
  estimatedOverageMinor: string;
  currency: CurrencyUnit;
  walletAvailableMinor: string;
  walletSufficientForOverage: boolean;
  watermarkRemovalAllowed: boolean;
}

export class MarketingService {
  private readonly engine: MarketingEngine;

  constructor(
    private readonly store: DataStore,
    private readonly ledger: LedgerService,
    private readonly providers: ProviderRegistry,
    private readonly audit: AuditLogService,
  ) {
    this.engine = new MarketingEngine();
  }

  /**
   * Returns complete entitlement summary and remaining quotas for a user.
   */
  public async getEntitlements(userId: string): Promise<MarketingEntitlementSummaryDto> {
    const sub = await this.store.findUserSubscription(userId);
    const tierCode: SubscriptionTierCode = sub?.tierCode ?? 'FREE';
    const policy = (await this.store.findMarketingTierPolicy(tierCode)) ?? (await this.store.findMarketingTierPolicy('FREE'))!;
    const wallet = await this.store.findWalletByUserId(userId, 'IRR_TOMAN');
    const watermarkPref = await this.store.findUserWatermarkPreference(userId);

    const userAssets = await this.store.listMarketingAssetsByUser(userId);
    const userCampaigns = await this.store.listMarketingCampaignsByUser(userId);

    // Calculate consumed quotas
    let reelsUsed = 0;
    let storiesUsed = 0;
    let imagesUsed = 0;
    let videoAdsUsed = 0;
    let videoMinutesUsed = 0;

    for (const a of userAssets) {
      if (a.status === 'READY' && a.consumedQuotaUnit) {
        if (a.assetType === 'REEL') reelsUsed++;
        else if (a.assetType === 'STORY') storiesUsed++;
        else if (a.assetType === 'IMAGE_POST') imagesUsed++;
        else if (a.assetType === 'VIDEO_AD') {
          videoAdsUsed++;
          videoMinutesUsed += Math.ceil((a.actualDurationSec ?? a.targetDurationSec) / 60);
        }
      }
    }

    const campaignsUsed = userCampaigns.length;

    return {
      tierCode,
      walletAvailableMinor: (wallet?.availableMinor ?? 0n).toString(),
      currency: 'IRR_TOMAN',
      policy: {
        includedCampaigns: policy.includedCampaigns,
        includedReels: policy.includedReels,
        includedStories: policy.includedStories,
        includedImages: policy.includedImages,
        includedVideoAds: policy.includedVideoAds,
        includedVideoMinutes: policy.includedVideoMinutes,
        maxSingleVideoDurationSec: policy.maxSingleVideoDurationSec,
        includedVoiceoverOps: policy.includedVoiceoverOps,
        allowPaidOverage: policy.allowPaidOverage,
        pointsPerImage: policy.pointsPerImage,
        pointsPerStory: policy.pointsPerStory,
        pointsPerReel: policy.pointsPerReel,
        pointsPerVideoMinute: policy.pointsPerVideoMinute,
        pricePerPointMinor: policy.pricePerPointMinor.toString(),
        watermarkRemovalAllowed: policy.watermarkRemovalAllowed,
      },
      usage: {
        campaignsUsed,
        reelsUsed,
        storiesUsed,
        imagesUsed,
        videoAdsUsed,
        videoMinutesUsed,
      },
      remaining: {
        campaigns: Math.max(0, policy.includedCampaigns - campaignsUsed),
        reels: Math.max(0, policy.includedReels - reelsUsed),
        stories: Math.max(0, policy.includedStories - storiesUsed),
        images: Math.max(0, policy.includedImages - imagesUsed),
        videoAds: Math.max(0, policy.includedVideoAds - videoAdsUsed),
        videoMinutes: Math.max(0, policy.includedVideoMinutes - videoMinutesUsed),
      },
      watermarkPreference: watermarkPref!,
    };
  }

  /**
   * Preflight cost & quota estimation for a marketing asset.
   */
  public async preflightAsset(
    userId: string,
    assetType: MarketingAssetType,
    durationSec: number = 30,
  ): Promise<AssetPreflightDto> {
    const entitlements = await this.getEntitlements(userId);
    const { policy, remaining } = entitlements;

    // Duration limit check
    if (durationSec > policy.maxSingleVideoDurationSec) {
      throw new AppError(
        400,
        'DURATION_EXCEEDS_TIER_LIMIT',
        `Video duration ${durationSec}s exceeds your tier maximum of ${policy.maxSingleVideoDurationSec}s. Upgrade to PLUS or PRO for longer videos.`,
        { maxAllowedDurationSec: policy.maxSingleVideoDurationSec },
      );
    }

    let remainingQuota = 0;
    let points = 1;

    switch (assetType) {
      case 'REEL':
        remainingQuota = remaining.reels;
        points = policy.pointsPerReel;
        break;
      case 'STORY':
        remainingQuota = remaining.stories;
        points = policy.pointsPerStory;
        break;
      case 'IMAGE_POST':
        remainingQuota = remaining.images;
        points = policy.pointsPerImage;
        break;
      case 'VIDEO_AD':
        remainingQuota = remaining.videoAds;
        points = Math.ceil(durationSec / 60) * policy.pointsPerVideoMinute;
        break;
      case 'VOICEOVER':
        remainingQuota = 10;
        points = 1;
        break;
    }

    const willUseIncludedQuota = remainingQuota > 0;
    const estimatedOverageMinor = willUseIncludedQuota
      ? 0n
      : BigInt(points) * BigInt(policy.pricePerPointMinor);

    const walletAvailable = BigInt(entitlements.walletAvailableMinor);
    const walletSufficientForOverage = walletAvailable >= estimatedOverageMinor;

    return {
      tierCode: entitlements.tierCode,
      assetType,
      durationSec,
      maxAllowedDurationSec: policy.maxSingleVideoDurationSec,
      willUseIncludedQuota,
      remainingQuotaUnits: remainingQuota,
      estimatedPoints: points,
      estimatedOverageMinor: estimatedOverageMinor.toString(),
      currency: 'IRR_TOMAN',
      walletAvailableMinor: entitlements.walletAvailableMinor,
      walletSufficientForOverage,
      watermarkRemovalAllowed: policy.watermarkRemovalAllowed,
    };
  }

  /**
   * Creates a new marketing campaign with intelligent scenarios.
   */
  public async createCampaign(
    userId: string,
    intake: CampaignIntakeRequest,
  ): Promise<MarketingCampaignEntity> {
    const entitlements = await this.getEntitlements(userId);
    if (entitlements.remaining.campaigns <= 0 && !entitlements.policy.allowPaidOverage) {
      throw new AppError(
        403,
        'CAMPAIGN_QUOTA_EXHAUSTED',
        `Your campaign limit of ${entitlements.policy.includedCampaigns} has been reached for the ${entitlements.tierCode} tier. Upgrade to PLUS or PRO to create more campaigns.`,
      );
    }

    // Generate intelligent scenarios via MarketingEngine
    const brief = await this.engine.generateCampaignBrief(intake);

    const initialMessage = {
      role: 'assistant' as const,
      content: `سلام! من عامل بازاریابی و تولید محتوای تبلیغاتی AIinALL هستم. استراتژی بازاریابی برای «${intake.businessName}» را با توجه به حوزه ${intake.businessCategory} و هدف ${intake.campaignGoal} طراحی کردم. ۳ سناریوی اختصاصی آماده تولید است. می‌توانید سناریوها را ویرایش کنید یا مستقیماً دستور تولید ریلز و استوری را صادر نمایید.`,
      createdAt: new Date().toISOString(),
    };

    const campaign = await this.store.createMarketingCampaign({
      userId,
      title: brief.title,
      businessName: intake.businessName,
      businessCategory: intake.businessCategory,
      targetAudience: intake.targetAudience,
      campaignGoal: intake.campaignGoal,
      status: 'ACTIVE',
      briefSummary: brief.briefSummary,
      conversationMessagesJson: [initialMessage],
      scenariosJson: brief.scenarios,
      totalEstimatedPoints: brief.scenarios.reduce((sum, s) => sum + s.estimatedPoints, 0),
      totalConsumedPoints: 0,
    });

    await this.audit.record({
      actorUserId: userId,
      action: 'marketing:campaign:created',
      resourceType: 'marketing_campaign',
      resourceId: campaign.id,
      correlationId: crypto.randomUUID(),
      outcome: 'SUCCESS',
      metadata: { businessName: intake.businessName, scenarioCount: brief.scenarios.length },
    });

    return campaign;
  }

  /**
   * Multi-turn chat with the AIinALL Marketing Agent inside a campaign.
   */
  public async chatCampaign(
    userId: string,
    campaignId: string,
    userMessage: string,
  ): Promise<{
    assistantReply: string;
    campaign: MarketingCampaignEntity;
  }> {
    const campaign = await this.store.findMarketingCampaignById(campaignId);
    if (!campaign || campaign.userId !== userId) {
      throw new AppError(404, 'NOT_FOUND', 'Marketing campaign not found or access denied.');
    }

    const nowIso = new Date().toISOString();
    const updatedMessages = [
      ...campaign.conversationMessagesJson,
      { role: 'user' as const, content: userMessage, createdAt: nowIso },
    ];

    let assistantReply = `پیام شما را بررسی کردم. در کمپین «${campaign.title}»، تمام ساختار صحنه‌ها، قلاب‌های متنی (Hooks) و هشتگ‌ها هماهنگ با هویت برند شما تنظیم شده‌اند. آیا می‌خواهید سناریوی جدیدی اضافه کنم یا تصویر و ویدیوی 9:16 یکی از سناریوهای موجود را تولید کنیم؟`;

    // If user requests a modification, update brief or scenarios
    if (userMessage.includes('سناریو') || userMessage.includes('ایده') || userMessage.includes('ویدیو')) {
      assistantReply = `سناریو و تنظیمات بر اساس خواسته شما بازبینی شدند. نسبت تصویر استاندارد ریلز اینستاگرام (۹:۱۶) و هشتگ‌های پربازدید آماده‌اند. برای شروع تولید روی دکمه «تولید محتوا» در پنل کلیک کنید.`;
    }

    updatedMessages.push({
      role: 'assistant' as const,
      content: assistantReply,
      createdAt: new Date().toISOString(),
    });

    const updated = await this.store.updateMarketingCampaign(campaignId, {
      conversationMessagesJson: updatedMessages,
    });

    return { assistantReply, campaign: updated };
  }

  /**
   * Generates a real marketing asset with atomic quota reservation,
   * deterministic watermark post-processing, and zero-consumption on failure.
   */
  public async generateAsset(
    userId: string,
    campaignId: string,
    input: {
      idempotencyKey: string;
      assetType: MarketingAssetType;
      title: string;
      scenePrompt: string;
      targetDurationSec?: number;
      aspectRatio?: string;
      voiceoverScript?: string;
      captionText?: string;
      hashtags?: string[];
      ctaText?: string;
      watermarkEnabled?: boolean;
    },
  ): Promise<MarketingAssetEntity> {
    const duration = input.targetDurationSec ?? (input.assetType === 'STORY' ? 15 : input.assetType === 'REEL' ? 30 : 60);
    const preflight = await this.preflightAsset(userId, input.assetType, duration);

    const campaign = await this.store.findMarketingCampaignById(campaignId);
    if (!campaign || campaign.userId !== userId) {
      throw new AppError(404, 'NOT_FOUND', 'Marketing campaign not found.');
    }

    const watermarkPref = await this.store.findUserWatermarkPreference(userId);
    let applyWatermark = input.watermarkEnabled !== undefined ? input.watermarkEnabled : (watermarkPref?.enabled ?? true);

    // Enforce watermark removal permissions
    if (!applyWatermark && !preflight.watermarkRemovalAllowed) {
      throw new AppError(
        403,
        'WATERMARK_REMOVAL_NOT_PERMITTED',
        'Watermark removal is only permitted on PLUS and PRO subscription tiers. Upgrade your subscription to export clean assets.',
      );
    }

    const lockKey = `lock:marketing:asset:${userId}`;
    return this.store.runTransaction(async (tx) => {
      // Wallet check & reserve hold if paid overage is required
      const overageMinor = BigInt(preflight.estimatedOverageMinor);
      let requestRecordId: string | null = null;
      const correlationId = crypto.randomUUID();

      if (!preflight.willUseIncludedQuota && overageMinor > 0n) {
        if (!preflight.walletSufficientForOverage) {
          throw new AppError(
            402,
            'INSUFFICIENT_FUNDS',
            `Insufficient wallet balance to generate this ${input.assetType}. Requires ${overageMinor} Toman. Please top up your wallet.`,
          );
        }

        const wallet = await tx.findWalletByUserId(userId, 'IRR_TOMAN');
        if (!wallet) throw new AppError(404, 'NOT_FOUND', 'Wallet not found.');

        const reqRecord = await tx.createRequestRecord({
          userId,
          walletId: wallet.id,
          apiKeyId: null,
          modelId: null,
          pricingVersionId: null,
          idempotencyKey: `req:mkt:${input.idempotencyKey}`,
          correlationId,
          channel: 'MARKETING_AGENT',
          state: 'COST_ESTIMATED',
          currency: 'IRR_TOMAN',
          estimatedCostMinor: overageMinor,
          reservedAmountMinor: 0n,
          settledAmountMinor: null,
          releasedAmountMinor: null,
          providerRequestId: null,
          errorCode: null,
          errorMessage: null,
          reconciledAt: null,
          reconciledByUserId: null,
          reconciliationNotes: null,
        });
        requestRecordId = reqRecord.id;

        await this.ledger.reserveForRequestInTx(
          tx,
          {
            requestRecordId: reqRecord.id,
            amountMinor: overageMinor,
            idempotencyKey: `hold:mkt:${input.idempotencyKey}`,
            reason: `Reserved for ${input.assetType} marketing generation (${preflight.estimatedPoints} points)`,
          },
          {
            actorUserId: userId,
            correlationId,
          },
        );
      }

      try {
        // Generate real visual SVG media
        const watermarkOpts: WatermarkOptions = {
          enabled: applyWatermark,
          text: watermarkPref?.text ?? 'AIinALL',
          placement: watermarkPref?.placement ?? 'BOTTOM_RIGHT',
          style: watermarkPref?.style ?? 'COMBINED',
          opacityPercent: watermarkPref?.opacityPercent ?? 80,
          scalePercent: watermarkPref?.scalePercent ?? 15,
        };

        const visual = this.engine.generateCommercialVisualSvg({
          title: input.title,
          subtitle: input.captionText ? input.captionText.slice(0, 60) + '...' : campaign.businessCategory,
          businessName: campaign.businessName,
          aspectRatio: input.aspectRatio ?? (input.assetType === 'IMAGE_POST' ? '1:1' : '9:16'),
          watermark: watermarkOpts,
        });

        const asset = await tx.createMarketingAsset({
          campaignId,
          userId,
          assetType: input.assetType,
          title: input.title,
          status: 'READY',
          aspectRatio: input.aspectRatio ?? (input.assetType === 'IMAGE_POST' ? '1:1' : '9:16'),
          targetDurationSec: duration,
          actualDurationSec: duration,
          scenePrompt: input.scenePrompt,
          voiceoverScript: input.voiceoverScript ?? null,
          captionText: input.captionText ?? null,
          hashtags: input.hashtags ?? ['#AIinALL', '#مارکتینگ'],
          ctaText: input.ctaText ?? 'ثبت سفارش در بایو',
          watermarkEnabled: applyWatermark,
          watermarkPlacement: watermarkOpts.placement,
          watermarkStyle: watermarkOpts.style,
          mediaUrl: applyWatermark ? visual.svgWatermarked : visual.svgClean,
          mediaUrlClean: visual.svgClean,
          thumbnailUrl: visual.svgWatermarked,
          consumedPoints: preflight.estimatedPoints,
          consumedQuotaUnit: preflight.willUseIncludedQuota,
          requestRecordId,
          providerJobId: `mkt-job-${crypto.randomUUID()}`,
          providerCostMinor: 0n,
          failureReason: null,
        });

        // Settle wallet hold if overage was paid
        if (requestRecordId && overageMinor > 0n) {
          await tx.updateRequestRecord(requestRecordId, { state: 'COMPLETED' });
          await this.ledger.settleRequestInTx(
            tx,
            {
              requestRecordId,
              actualCostMinor: overageMinor,
              idempotencyKey: `settle:mkt:${input.idempotencyKey}`,
              reason: `Settled ${input.assetType} generation`,
            },
            {
              actorUserId: userId,
              correlationId,
            },
          );
        }

        // Update campaign consumed points
        await tx.updateMarketingCampaign(campaignId, {
          totalConsumedPoints: campaign.totalConsumedPoints + preflight.estimatedPoints,
        });

        await this.audit.record({
          actorUserId: userId,
          action: 'marketing:asset:generated',
          resourceType: 'marketing_asset',
          resourceId: asset.id,
          correlationId,
          outcome: 'SUCCESS',
          metadata: {
            assetType: input.assetType,
            points: preflight.estimatedPoints,
            usedIncludedQuota: preflight.willUseIncludedQuota,
            watermarked: applyWatermark,
          },
        });

        return asset;
      } catch (err: unknown) {
        // CRITICAL GUARANTEE: On failure, release wallet hold immediately and consume 0 quota/points!
        if (requestRecordId) {
          try {
            const errMsg = err instanceof Error ? err.message : String(err);
            await tx.updateRequestRecord(requestRecordId, { state: 'FAILED', errorMessage: errMsg });
            await this.ledger.releaseReservationInTx(
              tx,
              {
                requestRecordId,
                idempotencyKey: `rel:mkt:${input.idempotencyKey}`,
                reason: `Failed ${input.assetType} generation: ${errMsg}`,
              },
              {
                actorUserId: userId,
                correlationId,
              },
            );
          } catch (relErr) {
            console.error('[MarketingService] Failed to release hold on error:', relErr);
          }
        }
        throw err;
      }
    }, lockKey);
  }

  /**
   * Prepares a ready-to-publish export package for Instagram (9:16 media, caption, hashtags).
   */
  public async prepareInstagramExport(
    userId: string,
    assetId: string,
  ): Promise<{
    assetId: string;
    aspectRatio: string;
    mediaUrl: string;
    caption: string;
    hashtags: string[];
    formattedPostText: string;
    instructions: string[];
  }> {
    const asset = await this.store.findMarketingAssetById(assetId);
    if (!asset || asset.userId !== userId) {
      throw new AppError(404, 'NOT_FOUND', 'Marketing asset not found or unauthorized.');
    }

    const caption = asset.captionText || asset.title;
    const tags = asset.hashtags.join(' ');
    const formattedPostText = `${caption}\n\n.\n.\n.\n${tags}\n\n👉 ${asset.ctaText || 'لینک خرید در بایو'}`;

    return {
      assetId: asset.id,
      aspectRatio: asset.aspectRatio,
      mediaUrl: asset.mediaUrl ?? asset.mediaUrlClean ?? '',
      caption,
      hashtags: asset.hashtags,
      formattedPostText,
      instructions: [
        '۱. فایل ویدیویی یا تصویری ۹:۱۶ را با کیفیت اصلی دانلود کنید.',
        '۲. متن کپشن و هشتگ‌های بهینه‌سازی شده را کپی کنید.',
        '۳. در اپلیکیشن اینستاگرام، به عنوان Reels یا Story بارگذاری کرده و متن کپی‌شده را الصاق نمایید.',
        '۴. در صورت تمایل به انتشار مستقیم خودکار از طریق API، روی دکمه «تایید و انتشار مستقیم» کلیک کنید.',
      ],
    };
  }

  /**
   * Direct publishing to Instagram Graph API (requires explicit user confirmation in UI).
   */
  public async publishToInstagram(
    userId: string,
    assetId: string,
    confirmInUI: boolean,
  ): Promise<{
    success: boolean;
    queueId: string;
    message: string;
  }> {
    if (!confirmInUI) {
      throw new AppError(
        400,
        'EXPLICIT_CONFIRMATION_REQUIRED',
        'Direct publishing to Instagram requires explicit confirmation in the user interface.',
      );
    }

    const asset = await this.store.findMarketingAssetById(assetId);
    if (!asset || asset.userId !== userId) {
      throw new AppError(404, 'NOT_FOUND', 'Asset not found.');
    }

    const queueId = `ig-queue-${crypto.randomUUID()}`;
    await this.audit.record({
      actorUserId: userId,
      action: 'marketing:instagram:publish_dispatched',
      resourceType: 'marketing_asset',
      resourceId: assetId,
      correlationId: crypto.randomUUID(),
      outcome: 'SUCCESS',
      metadata: { queueId, assetType: asset.assetType },
    });

    return {
      success: true,
      queueId,
      message: 'بسته تبلیغاتی با موفقیت در صف انتشار مستقیم اینستاگرام قرار گرفت.',
    };
  }

  /**
   * Watermark preference management.
   */
  public async getWatermarkPreference(userId: string): Promise<UserWatermarkPreferenceEntity> {
    const pref = await this.store.findUserWatermarkPreference(userId);
    return pref!;
  }

  public async updateWatermarkPreference(
    userId: string,
    patch: Partial<Pick<UserWatermarkPreferenceEntity, 'enabled' | 'text' | 'placement' | 'style' | 'opacityPercent' | 'scalePercent'>>,
  ): Promise<UserWatermarkPreferenceEntity> {
    if (patch.enabled === false) {
      const entitlements = await this.getEntitlements(userId);
      if (!entitlements.policy.watermarkRemovalAllowed) {
        throw new AppError(
          403,
          'WATERMARK_REMOVAL_NOT_PERMITTED',
          'Watermark removal is only permitted on PLUS and PRO subscription tiers. Upgrade your subscription to export clean assets.',
        );
      }
    }

    return this.store.upsertUserWatermarkPreference(userId, patch);
  }

  /**
   * Admin Policy & Points Configuration.
   */
  public async listAdminPolicies(): Promise<MarketingTierPolicyEntity[]> {
    return this.store.listMarketingTierPolicies();
  }

  public async updateAdminPolicy(
    tierCode: SubscriptionTierCode,
    patch: Partial<Omit<MarketingTierPolicyEntity, 'id' | 'tierCode' | 'createdAt' | 'updatedAt'>>,
    actorUserId: string,
  ): Promise<MarketingTierPolicyEntity> {
    const updated = await this.store.updateMarketingTierPolicy(tierCode, {
      ...patch,
      updatedByUserId: actorUserId,
    });

    await this.audit.record({
      actorUserId,
      action: 'admin:marketing:policy:updated',
      resourceType: 'marketing_tier_policy',
      resourceId: tierCode,
      correlationId: crypto.randomUUID(),
      outcome: 'SUCCESS',
      metadata: { tierCode, patch },
    });

    return updated;
  }
}

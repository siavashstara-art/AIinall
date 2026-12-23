import { randomUUID } from 'node:crypto';
import type { DataStore } from '../database/types.js';
import type { AuditLogService } from '../audit-logs/service.js';
import { AppError } from '../configuration/errors.js';

export type SponsorshipTier = 'PLATINUM_HERO' | 'GOLD_FEATURED' | 'SILVER_VENDOR';

export interface SponsoredAdBanner {
  id: string;
  sponsorNameFa: string;
  sponsorNameEn: string;
  category: 'GPU_HARDWARE' | 'CLOUD_DATACENTER' | 'AI_STARTUP' | 'DEVELOPER_TOOLS';
  headlineFa: string;
  headlineEn: string;
  descriptionFa: string;
  descriptionEn: string;
  badgeLabelFa: string;
  badgeLabelEn: string;
  tier: SponsorshipTier;
  ctaTextFa: string;
  ctaTextEn: string;
  targetUrl: string;
  bannerGradient: string;
  verifiedSponsor: boolean;
  clicksCount: number;
  impressionsCount: number;
}

export interface AdCampaignRequest {
  id: string;
  userId: string | null;
  companyName: string;
  contactPerson: string;
  contactEmailOrPhone: string;
  websiteUrl: string;
  requestedTier: SponsorshipTier;
  category: 'GPU_HARDWARE' | 'CLOUD_DATACENTER' | 'AI_STARTUP' | 'DEVELOPER_TOOLS';
  proposedHeadline: string;
  proposedDescription: string;
  targetUrl: string;
  budgetMonths: number;
  status: 'PENDING_REVIEW' | 'APPROVED' | 'ACTIVE' | 'REJECTED';
  adminNotes?: string | null;
  createdAt: string;
}

const DEFAULT_SPONSORS: SponsoredAdBanner[] = [
  {
    id: 'sponsor-tehran-gpu-hub',
    sponsorNameFa: 'ابر پردازش گرافیکی پارسیان (Tehran GPU Cloud)',
    sponsorNameEn: 'Tehran GPU Cloud Hub',
    category: 'GPU_HARDWARE',
    headlineFa: 'تأمین سرورهای ابری RTX 4090 و H100 با پینگ زیر ۴ میلی‌ثانیه برای استودیوهای هوش مصنوعی',
    headlineEn: 'High-speed RTX 4090 & H100 Cloud Instances for Generative AI Studios',
    descriptionFa: 'زیرساخت اختصاصی بهینه‌شده برای اجرای بدون وقفه ComfyUI، استیبل دیفیوژن و رندرینگ انیمیشن‌های سنگین هوش مصنوعی.',
    descriptionEn: 'Dedicated bare-metal GPU clusters optimized for low-latency ComfyUI & image/video rendering.',
    badgeLabelFa: 'اسپانسر پلاتینیوم سخت‌افزار',
    badgeLabelEn: 'Platinum Hardware Sponsor',
    tier: 'PLATINUM_HERO',
    ctaTextFa: 'دریافت مشاوره و تست رایگان ۲۴ ساعته',
    ctaTextEn: 'Free 24h Trial & Consultation',
    targetUrl: 'https://tehran-gpu.example.ir',
    bannerGradient: 'from-amber-600/30 via-orange-950/40 to-slate-900',
    verifiedSponsor: true,
    clicksCount: 1420,
    impressionsCount: 8850,
  },
  {
    id: 'sponsor-iran-ai-accelerator',
    sponsorNameFa: 'شتاب‌دهنده هوش مصنوعی و داده‌کاوی سینا',
    sponsorNameEn: 'Sina AI Startup Accelerator',
    category: 'AI_STARTUP',
    headlineFa: 'حمایت مالی و اعطای سهمیه GPU و API به استارتاپ‌های نوآور هوش مصنوعی ایران',
    headlineEn: 'Seed Funding, Free GPU Quota & API Access for AI Innovators',
    descriptionFa: 'پذیرش تیم‌های فعال در توسعه مدل‌های زبانی فارسی، پردازش تصویر و سیستم‌های خودکارسازی کسب‌وکار.',
    descriptionEn: 'Accepting applications for pre-seed funding, mentor networks, and compute grants.',
    badgeLabelFa: 'اسپانسر طلایی سرمایه‌گذاری',
    badgeLabelEn: 'Gold Investment Sponsor',
    tier: 'GOLD_FEATURED',
    ctaTextFa: 'ارسال طرح و ثبت‌نام در دوره شتاب‌دهی',
    ctaTextEn: 'Apply for Accelerator Program',
    targetUrl: 'https://sina-accelerator.example.ir',
    bannerGradient: 'from-purple-600/30 via-indigo-950/40 to-slate-900',
    verifiedSponsor: true,
    clicksCount: 960,
    impressionsCount: 5410,
  },
  {
    id: 'sponsor-fast-inference-datacenter',
    sponsorNameFa: 'مرکز داده و هاستینگ هوش مصنوعی ابری البرز',
    sponsorNameEn: 'Alborz High-Speed AI Datacenter',
    category: 'CLOUD_DATACENTER',
    headlineFa: 'استقرار مستقیم مدل‌های اوپن‌سورس (Llama 3, DeepSeek, Dorna) بر روی نودهای پرسرعت داخلی',
    headlineEn: 'Deploy Open-Weight Models Locally on High-Bandwidth National Network',
    descriptionFa: 'بدون قطعی اینترنت بین‌الملل، ترافیک نیم‌بها و امنیت بالای داده‌های سازمانی.',
    descriptionEn: 'Zero-downtime domestic hosting with compliant security SLAs and dedicated support.',
    badgeLabelFa: 'اسپانسر طلایی دیتاسنتر',
    badgeLabelEn: 'Gold Datacenter Sponsor',
    tier: 'GOLD_FEATURED',
    ctaTextFa: 'مشاهده مشخصات سرورها و پلن‌ها',
    ctaTextEn: 'View Server Plans & Pricing',
    targetUrl: 'https://alborz-datacenter.example.ir',
    bannerGradient: 'from-emerald-600/30 via-teal-950/40 to-slate-900',
    verifiedSponsor: true,
    clicksCount: 780,
    impressionsCount: 4200,
  },
];

const ADS_STORAGE_KEY = 'lab_store.iranian_ai_hub.sponsored_ads.v1';
const AD_CAMPAIGNS_STORAGE_KEY = 'lab_store.iranian_ai_hub.ad_campaign_requests.v1';

export class SponsoredAdsService {
  constructor(
    private store: DataStore | null,
    private audit: AuditLogService | null,
    private memoryBanners: SponsoredAdBanner[] = [...DEFAULT_SPONSORS],
    private memoryRequests: AdCampaignRequest[] = []
  ) {}

  private async loadBanners(): Promise<SponsoredAdBanner[]> {
    if (!this.store) return this.memoryBanners;
    const cfg = await this.store.findSystemConfig(ADS_STORAGE_KEY);
    if (!cfg || !Array.isArray(cfg.valueJson) || cfg.valueJson.length === 0) {
      return this.memoryBanners;
    }
    return cfg.valueJson as SponsoredAdBanner[];
  }

  private async saveBanners(items: SponsoredAdBanner[]): Promise<void> {
    if (!this.store) {
      this.memoryBanners.length = 0;
      this.memoryBanners.push(...items);
      return;
    }
    await this.store.upsertSystemConfig({
      key: ADS_STORAGE_KEY,
      category: 'OPERATIONS',
      valueJson: items,
      description: 'Active Sponsored Ads and Banners',
      isSensitive: false,
      updatedByUserId: null,
    });
  }

  private async loadRequests(): Promise<AdCampaignRequest[]> {
    if (!this.store) return this.memoryRequests;
    const cfg = await this.store.findSystemConfig(AD_CAMPAIGNS_STORAGE_KEY);
    if (!cfg || !Array.isArray(cfg.valueJson)) return [];
    return cfg.valueJson as AdCampaignRequest[];
  }

  private async saveRequests(items: AdCampaignRequest[]): Promise<void> {
    if (!this.store) {
      this.memoryRequests.length = 0;
      this.memoryRequests.push(...items);
      return;
    }
    await this.store.upsertSystemConfig({
      key: AD_CAMPAIGNS_STORAGE_KEY,
      category: 'OPERATIONS',
      valueJson: items,
      description: 'Ad Campaign submission and moderation requests',
      isSensitive: false,
      updatedByUserId: null,
    });
  }

  public async listBanners(): Promise<SponsoredAdBanner[]> {
    return await this.loadBanners();
  }

  public async trackClick(bannerId: string): Promise<void> {
    const banners = await this.loadBanners();
    const b = banners.find((x) => x.id === bannerId);
    if (b) {
      b.clicksCount = (b.clicksCount || 0) + 1;
      await this.saveBanners(banners);
    }
  }

  public async submitCampaignRequest(
    userId: string | null,
    correlationId: string,
    body: {
      companyName: string;
      contactPerson: string;
      contactEmailOrPhone: string;
      websiteUrl: string;
      requestedTier: SponsorshipTier;
      category: 'GPU_HARDWARE' | 'CLOUD_DATACENTER' | 'AI_STARTUP' | 'DEVELOPER_TOOLS';
      proposedHeadline: string;
      proposedDescription: string;
      targetUrl: string;
      budgetMonths: number;
    }
  ): Promise<AdCampaignRequest> {
    const record: AdCampaignRequest = {
      id: `ad_camp_${randomUUID()}`,
      userId,
      companyName: body.companyName.trim(),
      contactPerson: body.contactPerson.trim(),
      contactEmailOrPhone: body.contactEmailOrPhone.trim(),
      websiteUrl: body.websiteUrl.trim(),
      requestedTier: body.requestedTier,
      category: body.category,
      proposedHeadline: body.proposedHeadline.trim(),
      proposedDescription: body.proposedDescription.trim(),
      targetUrl: body.targetUrl.trim(),
      budgetMonths: Math.max(1, body.budgetMonths || 1),
      status: 'PENDING_REVIEW',
      adminNotes: 'درخواست تبلیغ و کمپین اسپانسرینگ شما دریافت شد و تیم مارکتینگ AIinALL در حال بررسی تأیید و آماده‌سازی بنر است.',
      createdAt: new Date().toISOString(),
    };

    const requests = await this.loadRequests();
    requests.unshift(record);
    await this.saveRequests(requests.slice(0, 300));

    if (this.audit) {
      await this.audit.record({
        actorUserId: userId || 'system',
        action: 'SPONSORED_AD_CAMPAIGN_SUBMITTED',
        resourceType: 'AD_CAMPAIGN',
        resourceId: record.id,
        correlationId,
        outcome: 'SUCCESS',
        metadata: {
          company: record.companyName,
          tier: record.requestedTier,
          category: record.category,
        },
      });
    }

    return record;
  }

  public async listUserCampaignRequests(userId: string): Promise<AdCampaignRequest[]> {
    const requests = await this.loadRequests();
    return requests.filter((r) => r.userId === userId);
  }

  public async listAllCampaignRequests(): Promise<AdCampaignRequest[]> {
    return await this.loadRequests();
  }
}

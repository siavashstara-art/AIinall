import crypto from 'node:crypto';
import type { AuditLogService } from '../audit-logs/service.js';
import { AppError } from '../configuration/errors.js';
import { loadUserCollection, saveUserCollection } from '../database/persistent-collection.js';
import type { DataStore, SubscriptionTierCode } from '../database/types.js';
import type { ProviderRegistry } from '../providers/contracts.js';

export interface MusicProviderRegistryEntry {
  providerName: string;
  officialDocumentationUrl: string;
  apiAvailability: 'OFFICIAL_API_AVAILABLE' | 'OPEN_SOURCE_SELF_HOST' | 'IRANIAN_AUDIO_PROVIDER' | 'COMMERCIAL_PAID_ONLY';
  pricingAndFreeQuotaFa: string;
  pricingAndFreeQuotaEn: string;
  commercialLicenseTermsFa: string;
  commercialLicenseTermsEn: string;
  lastVerificationDate: string;
}

export const MUSIC_PROVIDER_REGISTRY: readonly MusicProviderRegistryEntry[] = [
  {
    providerName: 'Suno AI Official Platform & API Strategy',
    officialDocumentationUrl: 'https://suno.com/api',
    apiAvailability: 'COMMERCIAL_PAID_ONLY',
    pricingAndFreeQuotaFa: 'نیازمند اشتراک حرفه‌ای پولی؛ فاقد سهمیه رایگان عمومی دائمی برای تولید نامحدود.',
    pricingAndFreeQuotaEn: 'Requires paid Pro subscription tier; no permanent free public API quota.',
    commercialLicenseTermsFa: 'تولیدات طرح حرفه‌ای دارای حقوق تجاری است، در حالی که طرح رایگان محدود به استفاده غیرتجاری است.',
    commercialLicenseTermsEn: 'Pro plan outputs grant commercial usage rights; free tier restricted to non-commercial use.',
    lastVerificationDate: '2026-12-22',
  },
  {
    providerName: 'Open-Source MusicGen (Meta AudioCraft)',
    officialDocumentationUrl: 'https://github.com/facebookresearch/audiocraft',
    apiAvailability: 'OPEN_SOURCE_SELF_HOST',
    pricingAndFreeQuotaFa: 'رایگان و متن‌باز (Self-Hosted)، نیازمند زیرساخت پردازشی GPU مناسب.',
    pricingAndFreeQuotaEn: 'Free and open-source (Self-Hosted), requires compatible GPU compute infrastructure.',
    commercialLicenseTermsFa: 'تحت مجوز MIT، مناسب برای توسعه شخصی و تجاری با رعایت شرایط مدل.',
    commercialLicenseTermsEn: 'Under MIT license, suitable for personal and commercial development.',
    lastVerificationDate: '2026-12-22',
  },
  {
    providerName: 'Iranian Audio & Neural Voice/Music Connectors',
    officialDocumentationUrl: 'https://internal.tavanacity.ir/docs/audio',
    apiAvailability: 'IRANIAN_AUDIO_PROVIDER',
    pricingAndFreeQuotaFa: 'در انتظار پیکربندی درگاه صوتی بومی و کلید API.',
    pricingAndFreeQuotaEn: 'Awaiting domestic audio provider endpoint and API key configuration.',
    commercialLicenseTermsFa: 'مجوز تجاری داخلی برای پروژه‌های ثبت‌شده در آفرینا پس از اتصال رسمی.',
    commercialLicenseTermsEn: 'Domestic commercial license for registered Afrina projects upon formal connection.',
    lastVerificationDate: '2026-12-22',
  },
] as const;

export interface MusicJobRecord {
  id: string;
  userId: string;
  projectTitle: string;
  genre: string;
  mood: string;
  tempoBpm: number;
  lyrics: string;
  status: 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
  providerAvailable: boolean;
  audioUrl: string | null;
  errorReason: string | null;
  licensingSummary: {
    userLyricsOwnership: boolean;
    aiMusicLicense: string;
    commercialExportAllowed: boolean;
  };
  createdAt: string;
  completedAt: string | null;
}

export interface VocalSeparationRecord {
  id: string;
  userId: string;
  audioTitle: string;
  separationMode: 'VOCAL_REMOVAL' | 'INSTRUMENTAL_EXTRACTION';
  status: 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
  providerAvailable: boolean;
  extractedStemUrl: string | null;
  errorReason: string | null;
  createdAt: string;
}

const MUSIC_JOBS_NS = 'music_studio_jobs';
const VOCAL_SEPS_NS = 'music_studio_separations';

function tierSatisfies(userTier: SubscriptionTierCode, minTier: 'PLUS' | 'PRO'): boolean {
  if (minTier === 'PLUS') return userTier === 'PLUS' || userTier === 'PRO';
  return userTier === 'PRO';
}

function requireTier(userTier: SubscriptionTierCode, minTier: 'PLUS' | 'PRO', featureName: string) {
  if (!tierSatisfies(userTier, minTier)) {
    throw new AppError(403, 'FORBIDDEN', `${featureName} requires an active ${minTier} subscription in AIinALL Music Studio.`, {
      requiredTier: minTier,
      currentTier: userTier,
    });
  }
}

export class ProMusicStudioService {
  constructor(
    private readonly store: DataStore,
    private readonly providers: ProviderRegistry,
    private readonly audit: AuditLogService,
  ) {}

  private async getUserTier(userId?: string | null): Promise<SubscriptionTierCode> {
    if (!userId) return 'FREE';
    const sub = await this.store.findUserSubscription(userId);
    return sub?.tierCode ?? 'FREE';
  }

  private async readJobs(userId: string): Promise<MusicJobRecord[]> {
    return loadUserCollection<MusicJobRecord[]>(this.store, MUSIC_JOBS_NS, userId, []);
  }

  private async writeJobs(userId: string, jobs: MusicJobRecord[]): Promise<void> {
    await saveUserCollection(
      this.store,
      MUSIC_JOBS_NS,
      userId,
      jobs,
      'Music Studio user-isolated generation jobs',
    );
  }

  private async readSeparations(userId: string): Promise<VocalSeparationRecord[]> {
    return loadUserCollection<VocalSeparationRecord[]>(this.store, VOCAL_SEPS_NS, userId, []);
  }

  private async writeSeparations(userId: string, items: VocalSeparationRecord[]): Promise<void> {
    await saveUserCollection(
      this.store,
      VOCAL_SEPS_NS,
      userId,
      items,
      'Music Studio user-isolated vocal separation requests',
    );
  }

  public async getOverview(userId?: string | null) {
    const userTier = await this.getUserTier(userId);
    const readyAdapters = this.providers.listReadyAdapters();
    const jobsCount = userId ? (await this.readJobs(userId)).length : 0;

    return {
      studioTitleFa: 'استودیوی حرفه‌ای خلق موسیقی AIinALL (قابلیت آینده)',
      studioTitleEn: 'AIinALL Pro Music Creation Studio (Future Lab)',
      userTier,
      aiGatewayStatus: readyAdapters.length > 0 ? 'LIVE' : 'OFFLINE_READY',
      audioEngineConnected: false,
      requiredEnvVars: ['IRANIAN_MEDIA_API_BASE_URL', 'IRANIAN_MEDIA_API_KEY'],
      persistenceDriver: this.store.driverName,
      providerRegistry: MUSIC_PROVIDER_REGISTRY,
      genres: [
        { code: 'CINEMATIC', titleFa: 'سینمایی و ارکسترال', titleEn: 'Cinematic & Orchestral' },
        { code: 'HIPHOP_BEAT', titleFa: 'بیت هیپ‌پپ و ریتمیک', titleEn: 'Hip-Hop / Trap Beat' },
        { code: 'ELECTRONIC', titleFa: 'الکترونیک و امبینت', titleEn: 'Electronic & Ambient' },
        { code: 'POP_VOCAL', titleFa: 'پاپ و ترانه‌سرایی', titleEn: 'Pop & Songwriting' },
        { code: 'TRADITIONAL_IRANIAN', titleFa: 'تلفیقی و سنتی ایرانی', titleEn: 'Fusion / Persian Traditional' },
      ],
      entitlements: {
        plusTools: ['Vocal Removal', 'Instrumental Extraction', 'Basic Audio Separation'],
        proStudio: 'Advanced Pro Music Creation Studio (Beats, Melodies, Instrumentation, Lyrics, Rendering)',
      },
      jobsCount,
    };
  }

  public async createMusicJob(
    userId: string,
    input: {
      projectTitle: string;
      genre: string;
      mood: string;
      tempoBpm?: number;
      lyrics?: string;
    },
    correlationId: string,
  ): Promise<MusicJobRecord> {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PRO', 'Pro Music Creation Studio');

    const nowIso = new Date().toISOString();
    const jobId = `mus_${crypto.randomUUID()}`;

    // No live audio generation engine is connected yet: never fabricate COMPLETED status or fake CDN audio URLs.
    const record: MusicJobRecord = {
      id: jobId,
      userId,
      projectTitle: input.projectTitle.trim(),
      genre: input.genre.trim(),
      mood: input.mood.trim(),
      tempoBpm: input.tempoBpm ?? 120,
      lyrics: input.lyrics?.trim() ?? '',
      status: 'QUEUED',
      providerAvailable: false,
      audioUrl: null,
      errorReason:
        'Live audio generation provider is not connected. Configure a real GPU audio engine (MusicGen / licensed API) before audio rendering can complete.',
      licensingSummary: {
        userLyricsOwnership: Boolean(input.lyrics && input.lyrics.length > 0),
        aiMusicLicense: 'Commercial license applies once a verified licensed audio provider renders the track',
        commercialExportAllowed: false,
      },
      createdAt: nowIso,
      completedAt: null,
    };

    const existing = await this.readJobs(userId);
    existing.unshift(record);
    await this.writeJobs(userId, existing);

    await this.audit.record({
      actorUserId: userId,
      action: 'music_studio.job.queued',
      resourceType: 'music_job',
      resourceId: jobId,
      correlationId,
      outcome: 'SUCCESS',
      metadata: {
        projectTitle: record.projectTitle,
        genre: record.genre,
        providerAvailable: false,
        persistenceDriver: this.store.driverName,
      },
    });

    return record;
  }

  public async listJobs(userId: string): Promise<MusicJobRecord[]> {
    const items = await this.readJobs(userId);
    return [...items]
      .filter((j) => j.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  public async getJob(userId: string, jobId: string): Promise<MusicJobRecord> {
    const items = await this.readJobs(userId);
    const job = items.find((j) => j.id === jobId && j.userId === userId);
    if (!job) {
      throw new AppError(404, 'NOT_FOUND', 'Music production job not found.');
    }
    return job;
  }

  // PLUS feature: Vocal removal / separation (honestly queued until real stem engine is wired)
  public async processVocalSeparation(
    userId: string,
    input: { audioTitle: string; separationMode: 'VOCAL_REMOVAL' | 'INSTRUMENTAL_EXTRACTION' },
    correlationId: string,
  ): Promise<VocalSeparationRecord> {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PLUS', 'Audio Vocal Separation');

    const nowIso = new Date().toISOString();
    const sepId = `sep_${crypto.randomUUID()}`;
    const result: VocalSeparationRecord = {
      id: sepId,
      userId,
      audioTitle: input.audioTitle.trim(),
      separationMode: input.separationMode,
      status: 'QUEUED',
      providerAvailable: false,
      extractedStemUrl: null,
      errorReason:
        'Audio stem separation engine (e.g. Demucs / GPU worker) is not connected yet. Request is saved in queue without generating a fake file URL.',
      createdAt: nowIso,
    };

    const existing = await this.readSeparations(userId);
    existing.unshift(result);
    await this.writeSeparations(userId, existing);

    await this.audit.record({
      actorUserId: userId,
      action: 'music_studio.separation.queued',
      resourceType: 'vocal_separation',
      resourceId: sepId,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { mode: input.separationMode, providerAvailable: false },
    });

    return result;
  }

  public async listSeparations(userId: string): Promise<VocalSeparationRecord[]> {
    const items = await this.readSeparations(userId);
    return items.filter((s) => s.userId === userId);
  }
}

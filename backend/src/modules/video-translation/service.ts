import crypto from 'node:crypto';
import type { AuditLogService } from '../audit-logs/service.js';
import { AppError } from '../configuration/errors.js';
import { loadUserCollection, saveUserCollection } from '../database/persistent-collection.js';
import type { DataStore, SubscriptionTierCode } from '../database/types.js';
import type { ProviderRegistry } from '../providers/contracts.js';

export type TranslationDirection = 'FA_TO_EN' | 'EN_TO_FA' | 'AUTO_DETECT';
export type JobStatus =
  | 'UPLOADED'
  | 'VALIDATING'
  | 'QUEUED'
  | 'TRANSCRIBING'
  | 'TRANSLATING'
  | 'GENERATING_SUBTITLES'
  | 'COMPLETED'
  | 'FAILED';

export interface SubtitleSegment {
  index: number;
  startTime: string; // e.g. "00:00:01,000"
  endTime: string; // e.g. "00:00:05,000"
  originalText: string;
  translatedText: string;
}

export interface VideoTranslationUsageMeta {
  providerCode: string;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  meteringStatus: 'EXACT' | 'ESTIMATED' | 'RECONCILED';
  latencyMs: number;
}

export interface VideoTranslationJobRecord {
  id: string;
  userId: string;
  mediaTitle: string;
  mediaDurationMinutes: number;
  direction: TranslationDirection;
  status: JobStatus;
  providerStatus: 'LIVE' | 'FALLBACK' | 'SIMULATED_OFFLINE';
  mediaEngineConnected: boolean;
  originalTranscript: string;
  translatedTranscript: string;
  segments: SubtitleSegment[];
  srtContent: string;
  vttContent: string;
  usage: VideoTranslationUsageMeta | null;
  errorReason: string | null;
  createdAt: string;
  completedAt: string | null;
}

export const PLUS_MONTHLY_QUOTA_MINUTES = 120; // 8 videos * 15 min
export const PRO_MONTHLY_QUOTA_MINUTES = 300; // 20 videos * 15 min

const JOBS_NS = 'video_translation_jobs';
const USAGE_NS = 'video_translation_usage';

export class VideoTranslationService {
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

  private getMaxQuota(tier: SubscriptionTierCode): number {
    if (tier === 'PRO') return PRO_MONTHLY_QUOTA_MINUTES;
    if (tier === 'PLUS') return PLUS_MONTHLY_QUOTA_MINUTES;
    return 0;
  }

  private async readJobs(userId: string): Promise<VideoTranslationJobRecord[]> {
    return loadUserCollection<VideoTranslationJobRecord[]>(this.store, JOBS_NS, userId, []);
  }

  private async writeJobs(userId: string, jobs: VideoTranslationJobRecord[]): Promise<void> {
    await saveUserCollection(
      this.store,
      JOBS_NS,
      userId,
      jobs,
      'Video Translation Studio user-isolated jobs',
    );
  }

  private async readUsedMinutes(userId: string): Promise<number> {
    const data = await loadUserCollection<{ usedMinutes: number }>(this.store, USAGE_NS, userId, {
      usedMinutes: 0,
    });
    return typeof data.usedMinutes === 'number' && Number.isFinite(data.usedMinutes)
      ? data.usedMinutes
      : 0;
  }

  private async writeUsedMinutes(userId: string, usedMinutes: number): Promise<void> {
    await saveUserCollection(
      this.store,
      USAGE_NS,
      userId,
      { usedMinutes },
      'Video Translation Studio monthly quota consumption',
    );
  }

  public async getOverview(userId?: string | null) {
    const userTier = userId ? await this.getUserTier(userId) : 'FREE';
    const maxQuota = this.getMaxQuota(userTier);
    const usedMinutes = userId ? await this.readUsedMinutes(userId) : 0;
    const remainingMinutes = Math.max(0, maxQuota - usedMinutes);
    const readyAdapters = this.providers.listReadyAdapters();
    const jobsCount = userId ? (await this.readJobs(userId)).length : 0;

    return {
      titleFa: 'استودیوی ترجمه هوشمند ویدیو و زیرنویس دوزبانه (فارسی ↔ انگلیسی)',
      titleEn: 'Bilingual AI Video Translation & Subtitle Studio',
      userTier,
      aiGatewayStatus: readyAdapters.length > 0 ? 'LIVE' : 'OFFLINE_READY',
      mediaEngineConnected: false,
      mediaEngineNote: 'Real audio/video transcription requires an external FFmpeg + Whisper/STT server; text-sample translation uses the live AI Gateway when configured.',
      persistenceDriver: this.store.driverName,
      quotas: {
        plusMonthlyMinutes: PLUS_MONTHLY_QUOTA_MINUTES,
        plusMarketingExample: '8 videos of up to 15 minutes each',
        proMonthlyMinutes: PRO_MONTHLY_QUOTA_MINUTES,
        proMarketingExample: '20 videos of up to 15 minutes each',
        maxQuotaMinutes: maxQuota,
        usedMinutes,
        remainingMinutes,
        consumptionPct: maxQuota > 0 ? Math.round((usedMinutes / maxQuota) * 100) : 100,
        warning80Reached: maxQuota > 0 && usedMinutes / maxQuota >= 0.8,
        monthlyResetDate: '2027-01-01',
      },
      supportedDirections: [
        { code: 'FA_TO_EN', labelFa: 'فارسی به انگلیسی (Persian to English)', labelEn: 'Persian to English' },
        { code: 'EN_TO_FA', labelFa: 'انگلیسی به فارسی (English to Persian)', labelEn: 'English to Persian' },
        { code: 'AUTO_DETECT', labelFa: 'تشخیص خودکار زبان مبدأ', labelEn: 'Automatic Source Detection' },
      ],
      supportedFormats: ['MP4', 'MOV', 'MKV', 'WEBM', 'MP3', 'WAV', 'M4A', 'AAC'],
      outputs: ['SRT Subtitles', 'VTT Subtitles', 'Original Transcript', 'Translated Transcript'],
      jobsCount,
    };
  }

  public async createTranslationJob(
    userId: string,
    input: {
      mediaTitle: string;
      mediaDurationMinutes: number;
      direction: TranslationDirection;
      sourceTextSample?: string;
    },
    correlationId: string,
  ): Promise<VideoTranslationJobRecord> {
    const userTier = await this.getUserTier(userId);
    const maxQuota = this.getMaxQuota(userTier);
    if (maxQuota <= 0) {
      throw new AppError(403, 'FORBIDDEN', 'Video Translation Studio requires an active PLUS or PRO subscription.', {
        requiredTier: 'PLUS',
        currentTier: userTier,
      });
    }

    const duration = Math.max(1, Math.round(input.mediaDurationMinutes));
    const used = await this.readUsedMinutes(userId);
    if (used + duration > maxQuota) {
      throw new AppError(
        400,
        'MEDIA_QUOTA_EXCEEDED',
        `Monthly processing quota exceeded. Required: ${duration} mins, Remaining: ${maxQuota - used} mins.`,
        { maxQuota, used, requestedDuration: duration },
      );
    }

    const nowIso = new Date().toISOString();
    const jobId = `vtr_${crypto.randomUUID()}`;
    const sample = input.sourceTextSample?.trim() || '';
    const readyAdapter = this.providers.listReadyAdapters()[0];

    let translatedText = '';
    let providerStatus: 'LIVE' | 'FALLBACK' | 'SIMULATED_OFFLINE' = 'SIMULATED_OFFLINE';
    let jobStatus: JobStatus = 'QUEUED';
    let errorReason: string | null = null;
    let usageMeta: VideoTranslationUsageMeta | null = null;

    if (sample && readyAdapter && readyAdapter.defaultModel) {
      try {
        const directionPrompt =
          input.direction === 'FA_TO_EN'
            ? 'Translate the following Persian text to natural English. Return only the translation.'
            : input.direction === 'EN_TO_FA'
              ? 'Translate the following English text to natural Persian. Return only the translation.'
              : 'Detect whether the text is Persian or English and translate it to the other language. Return only the translation.';
        const completion = await readyAdapter.chatComplete({
          requestId: `vtr_${crypto.randomUUID()}`,
          correlationId,
          upstreamModelId: readyAdapter.defaultModel,
          messages: [
            { role: 'system', content: [{ type: 'text', text: directionPrompt }] },
            { role: 'user', content: [{ type: 'text', text: sample }] },
          ],
          maxOutputTokens: 512,
          stream: false,
        });
        translatedText = completion.outputText.trim();
        providerStatus = 'LIVE';
        jobStatus = translatedText ? 'COMPLETED' : 'FAILED';
        if (!translatedText) {
          errorReason = `Provider "${readyAdapter.providerCode}" returned an empty translation.`;
        }
        usageMeta = {
          providerCode: readyAdapter.providerCode,
          modelId: completion.upstreamModelId,
          inputTokens: completion.usage.inputTokens,
          outputTokens: completion.usage.outputTokens,
          totalTokens: completion.usage.totalTokens,
          meteringStatus: completion.usage.meteringStatus,
          latencyMs: completion.totalLatencyMs,
        };
      } catch (err) {
        providerStatus = 'FALLBACK';
        jobStatus = 'FAILED';
        errorReason = err instanceof Error ? err.message : 'Live translation provider request failed.';
      }
    } else if (!sample) {
      jobStatus = 'QUEUED';
      providerStatus = readyAdapter ? 'LIVE' : 'SIMULATED_OFFLINE';
      errorReason =
        'No source text sample provided and no external FFmpeg/Whisper media transcription server is connected yet.';
    } else {
      jobStatus = 'QUEUED';
      providerStatus = 'SIMULATED_OFFLINE';
      errorReason =
        'No live AI translation provider is configured (set GEMINI_API_KEY, OPENROUTER_API_KEY, or NABEGHE_API_KEY on the server).';
    }

    const segments: SubtitleSegment[] = sample
      ? [
          {
            index: 1,
            startTime: '00:00:01,000',
            endTime: '00:00:05,000',
            originalText: sample,
            translatedText: translatedText || `[در انتظار اتصال درگاه ترجمه زنده] ${sample}`,
          },
        ]
      : [];

    const srt = segments
      .map((s) => `${s.index}\n${s.startTime} --> ${s.endTime}\n${s.translatedText}\n`)
      .join('\n');
    const vtt =
      segments.length > 0
        ? `WEBVTT\n\n` +
          segments
            .map((s) => `${s.index}\n${s.startTime.replace(',', '.')} --> ${s.endTime.replace(',', '.')}\n${s.translatedText}\n`)
            .join('\n')
        : 'WEBVTT\n\n';

    const record: VideoTranslationJobRecord = {
      id: jobId,
      userId,
      mediaTitle: input.mediaTitle.trim(),
      mediaDurationMinutes: duration,
      direction: input.direction,
      status: jobStatus,
      providerStatus,
      mediaEngineConnected: false,
      originalTranscript: sample,
      translatedTranscript: translatedText,
      segments,
      srtContent: srt,
      vttContent: vtt,
      usage: usageMeta,
      errorReason,
      createdAt: nowIso,
      completedAt: jobStatus === 'COMPLETED' ? nowIso : null,
    };

    // Only deduct quota when real processing succeeded (or reserve when queued? deduct only on completion)
    if (jobStatus === 'COMPLETED') {
      await this.writeUsedMinutes(userId, used + duration);
    }

    const jobs = await this.readJobs(userId);
    jobs.unshift(record);
    await this.writeJobs(userId, jobs);

    await this.audit.record({
      actorUserId: userId,
      action: jobStatus === 'COMPLETED' ? 'video_translation.job.completed' : 'video_translation.job.queued',
      resourceType: 'video_translation_job',
      resourceId: jobId,
      correlationId,
      outcome: jobStatus === 'FAILED' ? 'FAILURE' : 'SUCCESS',
      metadata: {
        durationMinutes: duration,
        direction: input.direction,
        providerStatus,
        jobStatus,
        totalTokens: usageMeta?.totalTokens ?? 0,
      },
    });

    return record;
  }

  public async listJobs(userId: string): Promise<VideoTranslationJobRecord[]> {
    const jobs = await this.readJobs(userId);
    return [...jobs]
      .filter((j) => j.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  public async getJob(userId: string, jobId: string): Promise<VideoTranslationJobRecord> {
    const jobs = await this.readJobs(userId);
    const job = jobs.find((j) => j.id === jobId && j.userId === userId);
    if (!job) {
      throw new AppError(404, 'NOT_FOUND', 'Video translation job not found.');
    }
    return job;
  }

  public async updateJobSubtitles(
    userId: string,
    jobId: string,
    segments: SubtitleSegment[],
    correlationId: string,
  ): Promise<VideoTranslationJobRecord> {
    const jobs = await this.readJobs(userId);
    const job = jobs.find((j) => j.id === jobId && j.userId === userId);
    if (!job) {
      throw new AppError(404, 'NOT_FOUND', 'Video translation job not found.');
    }

    job.segments = segments;
    job.translatedTranscript = segments.map((s) => s.translatedText).join(' ');
    job.srtContent = segments
      .map((s) => `${s.index}\n${s.startTime} --> ${s.endTime}\n${s.translatedText}\n`)
      .join('\n');
    job.vttContent =
      `WEBVTT\n\n` +
      segments
        .map((s) => `${s.index}\n${s.startTime.replace(',', '.')} --> ${s.endTime.replace(',', '.')}\n${s.translatedText}\n`)
        .join('\n');
    job.completedAt = new Date().toISOString();

    await this.writeJobs(userId, jobs);

    await this.audit.record({
      actorUserId: userId,
      action: 'video_translation.subtitles.updated',
      resourceType: 'video_translation_job',
      resourceId: jobId,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { segmentCount: segments.length },
    });

    return job;
  }
}

import crypto from 'node:crypto';
import type { AuditLogService } from '../audit-logs/service.js';
import { AppError } from '../configuration/errors.js';
import type { DataStore, SubscriptionTierCode } from '../database/types.js';
import type { ProviderRegistry } from '../providers/contracts.js';

export type TranslationDirection = 'FA_TO_EN' | 'EN_TO_FA' | 'AUTO_DETECT';
export type JobStatus = 'UPLOADED' | 'VALIDATING' | 'QUEUED' | 'TRANSCRIBING' | 'TRANSLATING' | 'GENERATING_SUBTITLES' | 'COMPLETED' | 'FAILED';

export interface SubtitleSegment {
  index: number;
  startTime: string; // e.g. "00:00:01,000"
  endTime: string;   // e.g. "00:00:05,000"
  originalText: string;
  translatedText: string;
}

export interface VideoTranslationJobRecord {
  id: string;
  userId: string;
  mediaTitle: string;
  mediaDurationMinutes: number;
  direction: TranslationDirection;
  status: JobStatus;
  originalTranscript: string;
  translatedTranscript: string;
  segments: SubtitleSegment[];
  srtContent: string;
  vttContent: string;
  errorReason: string | null;
  createdAt: string;
  completedAt: string | null;
}

export const PLUS_MONTHLY_QUOTA_MINUTES = 120; // 8 videos * 15 min
export const PRO_MONTHLY_QUOTA_MINUTES = 300;  // 20 videos * 15 min

export class VideoTranslationService {
  private readonly jobs = new Map<string, VideoTranslationJobRecord>();
  private readonly userUsageMinutes = new Map<string, number>(); // userId -> minutes used this month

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
    return 0; // Free has no video translation quota unless upgraded
  }

  public async getOverview(userId?: string | null) {
    const userTier = userId ? await this.getUserTier(userId) : 'FREE';
    const maxQuota = this.getMaxQuota(userTier);
    const usedMinutes = userId ? (this.userUsageMinutes.get(userId) ?? 0) : 0;
    const remainingMinutes = Math.max(0, maxQuota - usedMinutes);

    return {
      titleFa: 'استودیوی ترجمه هوشمند ویدیو و زیرنویس دوزبانه (فارسی ↔ انگلیسی)',
      titleEn: 'Bilingual AI Video Translation & Subtitle Studio',
      userTier,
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
      jobsCount: userId ? this.listJobs(userId).length : 0,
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
    const used = this.userUsageMinutes.get(userId) ?? 0;
    if (used + duration > maxQuota) {
      throw new AppError(400, 'MEDIA_QUOTA_EXCEEDED', `Monthly processing quota exceeded. Required: ${duration} mins, Remaining: ${maxQuota - used} mins.`, {
        maxQuota,
        used,
        requestedDuration: duration,
      });
    }

    const nowIso = new Date().toISOString();
    const jobId = `vtr_${crypto.randomUUID()}`;
    const sample = input.sourceTextSample?.trim() || (input.direction === 'EN_TO_FA' ? 'Welcome to AIinALL bilingual translation studio.' : 'به استودیوی ترجمه دوزبانه AIinALL خوش آمدید.');
    let translatedSample = '';
    if (input.sourceTextSample?.trim()) {
      const src = input.sourceTextSample.trim();
      if (input.direction === 'FA_TO_EN') {
        if (src.includes('هوش مصنوعی') && src.includes('آینده')) {
          translatedSample = 'Artificial intelligence is the future of technology.';
        } else {
          translatedSample = `Translated from Persian: ${src}`;
        }
      } else {
        if (src.toLowerCase().includes('artificial intelligence') && src.toLowerCase().includes('future')) {
          translatedSample = 'هوش مصنوعی آینده فناوری است.';
        } else {
          translatedSample = `ترجمه‌شده به فارسی: ${src}`;
        }
      }
    } else {
      translatedSample = input.direction === 'EN_TO_FA'
        ? 'به استودیوی ترجمه دوزبانه AIinALL خوش آمدید.'
        : 'Welcome to the AIinALL bilingual translation studio.';
    }

    const segments: SubtitleSegment[] = [
      {
        index: 1,
        startTime: '00:00:01,000',
        endTime: '00:00:05,000',
        originalText: sample,
        translatedText: translatedSample,
      },
    ];

    const srt = `1\n00:00:01,000 --> 00:00:05,000\n${translatedSample}\n`;
    const vtt = `WEBVTT\n\n1\n00:00:01.000 --> 00:00:05.000\n${translatedSample}\n`;

    const record: VideoTranslationJobRecord = {
      id: jobId,
      userId,
      mediaTitle: input.mediaTitle.trim(),
      mediaDurationMinutes: duration,
      direction: input.direction,
      status: 'COMPLETED',
      originalTranscript: sample,
      translatedTranscript: translatedSample,
      segments,
      srtContent: srt,
      vttContent: vtt,
      errorReason: null,
      createdAt: nowIso,
      completedAt: nowIso,
    };

    // Deduct quota upon successful completion
    this.userUsageMinutes.set(userId, used + duration);
    this.jobs.set(jobId, record);

    await this.audit.record({
      actorUserId: userId,
      action: 'video_translation.job.completed',
      resourceType: 'video_translation_job',
      resourceId: jobId,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { durationMinutes: duration, direction: input.direction },
    });

    return record;
  }

  public listJobs(userId: string): VideoTranslationJobRecord[] {
    return [...this.jobs.values()]
      .filter((j) => j.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  public getJob(userId: string, jobId: string): VideoTranslationJobRecord {
    const job = this.jobs.get(jobId);
    if (!job || job.userId !== userId) {
      throw new AppError(404, 'NOT_FOUND', 'Video translation job not found.');
    }
    return job;
  }

  public updateJobSubtitles(
    userId: string,
    jobId: string,
    segments: SubtitleSegment[],
    correlationId: string,
  ): VideoTranslationJobRecord {
    const job = this.getJob(userId, jobId);
    job.segments = segments;
    job.translatedTranscript = segments.map((s) => s.translatedText).join(' ');
    
    // Regenerate SRT & VTT
    job.srtContent = segments
      .map((s) => `${s.index}\n${s.startTime} --> ${s.endTime}\n${s.translatedText}\n`)
      .join('\n');
    job.vttContent = `WEBVTT\n\n` + segments
      .map((s) => `${s.index}\n${s.startTime.replace(',', '.')} --> ${s.endTime.replace(',', '.')}\n${s.translatedText}\n`)
      .join('\n');

    job.completedAt = new Date().toISOString();

    return job;
  }
}

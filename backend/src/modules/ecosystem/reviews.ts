import crypto from 'node:crypto';
import type { AuditLogService } from '../audit-logs/service.js';
import { AppError } from '../configuration/errors.js';

export const REVIEW_PUBLICATION_WINDOW_MS = 12 * 24 * 60 * 60 * 1000; // Exactly 12 complete days
export const MIN_REPRESENTATIVE_SAMPLE_SIZE = 10;

export interface ConsultationReviewRevision {
  revisionNumber: number;
  rating: number;
  title: string;
  body: string;
  authorizedByUserId: string;
  reason: string;
  createdAt: string;
}

export interface ModerationDecisionRecord {
  id: string;
  actorUserId: string;
  decision:
    | 'APPROVED'
    | 'REJECTED_ABUSE'
    | 'REJECTED_DOXXING'
    | 'REJECTED_THREAT'
    | 'REMOVED_POLICY_VIOLATION'
    | 'REPUTATION_REMOVAL_DENIED'
    | 'APPEAL_SUBMITTED'
    | 'APPEAL_UPHELD_PUBLISHED'
    | 'APPEAL_DENIED';
  reason: string;
  createdAt: string;
}

export interface ModerationAppealRecord {
  id: string;
  reviewId: string;
  appellantUserId: string;
  statement: string;
  status: 'PENDING' | 'UPHELD_PUBLISHED' | 'DENIED';
  resolutionReason: string | null;
  resolvedByUserId: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface ConsultationReviewRecord {
  id: string;
  departmentCode: string;
  consultationId: string;
  reviewerUserId: string;
  displayIdentity: string;
  rating: number; // 1..5 inclusive — lowest rating strictly permitted
  title: string;
  body: string;
  status: 'PUBLISHED' | 'REJECTED' | 'REMOVED_POLICY_VIOLATION';
  publishedAt: string | null;
  expiresAt: string | null; // server-side immutable publishedAt + 12 full days
  createdAt: string;
  revisions: ConsultationReviewRevision[];
  moderationLog: ModerationDecisionRecord[];
  appeals: ModerationAppealRecord[];
}

export interface PublicReviewView {
  id: string;
  departmentCode: string;
  displayIdentity: string;
  rating: number;
  sentiment: 'POSITIVE' | 'NEUTRAL' | 'NEGATIVE';
  title: string;
  body: string;
  publishedAt: string;
  expiresAt: string;
  remainingSeconds: number;
  remainingDays: number;
  revised: boolean;
  verifiedConsultation: true;
}

export interface DepartmentReviewStats {
  departmentCode: string;
  publicationWindowDays: 12;
  reportingPeriod: {
    activeWindowDays: 12;
    historicalFrom: string | null;
    asOf: string;
  };
  currentlyVisible: {
    count: number;
    positiveCount: number;
    neutralCount: number;
    negativeCount: number;
    averageRating: number | null;
  };
  historicalAggregates: {
    totalVerifiedPublished: number;
    expiredHiddenCount: number;
    removedPolicyViolationCount: number;
    positiveCount: number;
    neutralCount: number;
    negativeCount: number;
    averageRating: number | null;
    ratingDistribution: Record<string, number>;
    sampleSizeSufficient: boolean;
    sampleNoticeFa: string;
    sampleNoticeEn: string;
  };
}

const DOXXING_EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const DOXXING_PHONE_RE = /(?:\+98|0098|0)?9\d{9}\b|\b\d{3}[-.\s]\d{3}[-.\s]\d{4}\b/;
const THREAT_RE = /می‌کشمت|بهت آسیب می‌زنم|تهدید به قتل|i will kill you|i'll hurt you|bomb threat/i;
// Deliberately narrow list: personal slurs/threats only. Strong criticism, anger, and poor ratings are ALLOWED.
const SEVERE_PERSONAL_SLUR_RE = /\b(motherfucker|fucking idiot|bastard piece of shit)\b|حرامزاده|مادرجنده/i;

export function classifySentiment(rating: number): 'POSITIVE' | 'NEUTRAL' | 'NEGATIVE' {
  if (rating >= 4) return 'POSITIVE';
  if (rating === 3) return 'NEUTRAL';
  return 'NEGATIVE';
}

export function buildPrivacySafeDisplayIdentity(
  rawDisplayName: string,
  chosenPublicName?: string | null,
): string {
  const candidate = (chosenPublicName ?? '').trim();
  if (candidate.length >= 2 && candidate.length <= 40 && !DOXXING_EMAIL_RE.test(candidate) && !DOXXING_PHONE_RE.test(candidate)) {
    return candidate;
  }
  const cleaned = rawDisplayName.trim().replace(DOXXING_EMAIL_RE, '').replace(DOXXING_PHONE_RE, '').trim();
  if (!cleaned) return 'کاربر تاییدشده';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    const word = parts[0]!;
    return word.length <= 2 ? `${word[0]}***` : `${word.slice(0, 2)}***`;
  }
  const first = parts[0]!;
  const lastInitial = parts[parts.length - 1]![0] ?? '';
  return `${first} ${lastInitial}.`;
}

export function moderateReviewContent(title: string, body: string): {
  allowed: boolean;
  code: 'APPROVED' | 'REJECTED_ABUSE' | 'REJECTED_DOXXING' | 'REJECTED_THREAT';
  reason: string;
} {
  const combined = `${title}\n${body}`;
  if (DOXXING_EMAIL_RE.test(combined) || DOXXING_PHONE_RE.test(combined)) {
    return {
      allowed: false,
      code: 'REJECTED_DOXXING',
      reason: 'Review contains private personal contact details (email or phone number). Remove private info before publishing.',
    };
  }
  if (THREAT_RE.test(combined)) {
    return {
      allowed: false,
      code: 'REJECTED_THREAT',
      reason: 'Review contains violent threats, which are not permitted under safety policy.',
    };
  }
  if (SEVERE_PERSONAL_SLUR_RE.test(combined)) {
    return {
      allowed: false,
      code: 'REJECTED_ABUSE',
      reason: 'Review contains abusive personal slurs. Honest harsh criticism, anger, and negative ratings are fully allowed without slurs.',
    };
  }
  return {
    allowed: true,
    code: 'APPROVED',
    reason: 'Approved under transparent review policy (harsh criticism and lowest ratings permitted).',
  };
}

export class TransparentReviewStore {
  private readonly reviews = new Map<string, ConsultationReviewRecord>();
  private readonly publishedByConsultation = new Set<string>();

  constructor(private readonly audit: AuditLogService) {}

  public async submitReview(input: {
    departmentCode: string;
    consultationId: string;
    reviewerUserId: string;
    reviewerDisplayName: string;
    chosenPublicName?: string | null;
    rating: number;
    title: string;
    body: string;
    now?: Date;
    correlationId: string;
  }): Promise<ConsultationReviewRecord> {
    if (this.publishedByConsultation.has(input.consultationId)) {
      throw new AppError(
        409,
        'CONFLICT',
        'A verified public review has already been published for this consultation record.',
      );
    }

    const now = input.now ?? new Date();
    const moderation = moderateReviewContent(input.title, input.body);
    const id = `rev_${crypto.randomUUID()}`;
    const createdAt = now.toISOString();
    const publishedAt = moderation.allowed ? createdAt : null;
    const expiresAt = moderation.allowed
      ? new Date(now.getTime() + REVIEW_PUBLICATION_WINDOW_MS).toISOString()
      : null;

    const record: ConsultationReviewRecord = {
      id,
      departmentCode: input.departmentCode,
      consultationId: input.consultationId,
      reviewerUserId: input.reviewerUserId,
      displayIdentity: buildPrivacySafeDisplayIdentity(input.reviewerDisplayName, input.chosenPublicName),
      rating: input.rating,
      title: input.title.trim(),
      body: input.body.trim(),
      status: moderation.allowed ? 'PUBLISHED' : 'REJECTED',
      publishedAt,
      expiresAt,
      createdAt,
      revisions: [],
      appeals: [],
      moderationLog: [
        {
          id: `mod_${crypto.randomUUID()}`,
          actorUserId: 'system_moderator',
          decision: moderation.code,
          reason: moderation.reason,
          createdAt,
        },
      ],
    };

    this.reviews.set(id, record);

    if (!moderation.allowed) {
      await this.audit.record({
        actorUserId: input.reviewerUserId,
        action: 'ecosystem.review.moderated_rejected',
        resourceType: 'consultation_review',
        resourceId: id,
        correlationId: input.correlationId,
        outcome: 'DENIED',
        metadata: {
          departmentCode: input.departmentCode,
          decision: moderation.code,
          reason: moderation.reason,
        },
      });
      throw new AppError(400, 'VALIDATION_ERROR', moderation.reason, {
        reviewId: id,
        moderationCode: moderation.code,
        appealAllowed: true,
      });
    }

    this.publishedByConsultation.add(input.consultationId);

    await this.audit.record({
      actorUserId: input.reviewerUserId,
      action: 'ecosystem.review.published',
      resourceType: 'consultation_review',
      resourceId: id,
      correlationId: input.correlationId,
      outcome: 'SUCCESS',
      metadata: {
        departmentCode: input.departmentCode,
        rating: record.rating,
        publishedAt,
        expiresAt,
        windowDays: 12,
      },
    });
    return record;
  }

  public getPublicReviews(departmentCode: string, now: Date = new Date()): {
    departmentCode: string;
    publicationWindowDays: 12;
    activeCount: number;
    expiredHiddenCount: number;
    historicalTotalPublished: number;
    averageRating: number | null;
    ratingDistribution: Record<string, number>;
    stats: DepartmentReviewStats;
    reviews: PublicReviewView[];
  } {
    const nowMs = now.getTime();
    const deptReviews = [...this.reviews.values()].filter((r) => r.departmentCode === departmentCode);
    const publishedHistorical = deptReviews.filter((r) => r.status === 'PUBLISHED' && r.publishedAt && r.expiresAt);
    const removedPolicyCount = deptReviews.filter((r) => r.status === 'REMOVED_POLICY_VIOLATION').length;

    const active: PublicReviewView[] = [];
    let expiredHiddenCount = 0;

    let histRatingSum = 0;
    let histPositive = 0;
    let histNeutral = 0;
    let histNegative = 0;
    const dist: Record<string, number> = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
    let earliestPublishedAt: string | null = null;

    let activeRatingSum = 0;
    let activePositive = 0;
    let activeNeutral = 0;
    let activeNegative = 0;

    for (const r of publishedHistorical) {
      const pubAt = r.publishedAt!;
      const expAt = r.expiresAt!;
      if (!earliestPublishedAt || pubAt < earliestPublishedAt) earliestPublishedAt = pubAt;

      dist[String(r.rating)] = (dist[String(r.rating)] ?? 0) + 1;
      histRatingSum += r.rating;
      const sentiment = classifySentiment(r.rating);
      if (sentiment === 'POSITIVE') histPositive += 1;
      else if (sentiment === 'NEUTRAL') histNeutral += 1;
      else histNegative += 1;

      const expiresMs = new Date(expAt).getTime();
      if (nowMs >= expiresMs) {
        expiredHiddenCount += 1;
        continue;
      }

      activeRatingSum += r.rating;
      if (sentiment === 'POSITIVE') activePositive += 1;
      else if (sentiment === 'NEUTRAL') activeNeutral += 1;
      else activeNegative += 1;

      const remainingSeconds = Math.max(0, Math.floor((expiresMs - nowMs) / 1000));
      active.push({
        id: r.id,
        departmentCode: r.departmentCode,
        displayIdentity: r.displayIdentity,
        rating: r.rating,
        sentiment,
        title: r.title,
        body: r.body,
        publishedAt: pubAt,
        expiresAt: expAt,
        remainingSeconds,
        remainingDays: Math.ceil(remainingSeconds / 86_400),
        revised: r.revisions.length > 0,
        verifiedConsultation: true,
      });
    }

    active.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());

    const histTotal = publishedHistorical.length;
    const sampleSizeSufficient = histTotal >= MIN_REPRESENTATIVE_SAMPLE_SIZE;
    const histAvg = histTotal > 0 ? Number((histRatingSum / histTotal).toFixed(2)) : null;
    const activeAvg = active.length > 0 ? Number((activeRatingSum / active.length).toFixed(2)) : null;

    const stats: DepartmentReviewStats = {
      departmentCode,
      publicationWindowDays: 12,
      reportingPeriod: {
        activeWindowDays: 12,
        historicalFrom: earliestPublishedAt,
        asOf: now.toISOString(),
      },
      currentlyVisible: {
        count: active.length,
        positiveCount: activePositive,
        neutralCount: activeNeutral,
        negativeCount: activeNegative,
        averageRating: activeAvg,
      },
      historicalAggregates: {
        totalVerifiedPublished: histTotal,
        expiredHiddenCount,
        removedPolicyViolationCount: removedPolicyCount,
        positiveCount: histPositive,
        neutralCount: histNeutral,
        negativeCount: histNegative,
        averageRating: histAvg,
        ratingDistribution: dist,
        sampleSizeSufficient,
        sampleNoticeFa:
          histTotal === 0
            ? 'هنوز نظر تاییدشده‌ای برای این دپارتمان ثبت نشده است.'
            : sampleSizeSufficient
              ? `مبتنی بر ${histTotal} نظر تاییدشده در دوره گزارش‌دهی.`
              : `تعداد نمونه کوچک است (${histTotal} از حداقل ${MIN_REPRESENTATIVE_SAMPLE_SIZE}) و نباید به‌عنوان نماینده همه مشتریان تلقی شود.`,
        sampleNoticeEn:
          histTotal === 0
            ? 'No verified reviews have been published for this department yet.'
            : sampleSizeSufficient
              ? `Based on ${histTotal} verified reviews in the reporting period.`
              : `Small sample size (${histTotal} < ${MIN_REPRESENTATIVE_SAMPLE_SIZE}) — not representative of all customers.`,
      },
    };

    return {
      departmentCode,
      publicationWindowDays: 12,
      activeCount: active.length,
      expiredHiddenCount,
      historicalTotalPublished: histTotal,
      averageRating: histAvg,
      ratingDistribution: dist,
      stats,
      reviews: active,
    };
  }

  /**
   * Published content cannot be silently edited. Corrections require the original reviewer's
   * explicit authorization and preserve an immutable revision audit trail.
   */
  public async reviseReviewByOwner(input: {
    reviewId: string;
    actorUserId: string;
    rating: number;
    title: string;
    body: string;
    reason: string;
    correlationId: string;
  }): Promise<ConsultationReviewRecord> {
    const record = this.reviews.get(input.reviewId);
    if (!record || record.status !== 'PUBLISHED') {
      throw new AppError(404, 'NOT_FOUND', 'Published review not found.');
    }
    if (record.reviewerUserId !== input.actorUserId) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Published reviews cannot be edited silently. Only the original reviewer may authorize a correction.',
      );
    }
    const mod = moderateReviewContent(input.title, input.body);
    if (!mod.allowed) {
      throw new AppError(400, 'VALIDATION_ERROR', mod.reason, { moderationCode: mod.code });
    }
    record.revisions.push({
      revisionNumber: record.revisions.length + 1,
      rating: record.rating,
      title: record.title,
      body: record.body,
      authorizedByUserId: input.actorUserId,
      reason: input.reason.trim(),
      createdAt: new Date().toISOString(),
    });
    record.rating = input.rating;
    record.title = input.title.trim();
    record.body = input.body.trim();

    await this.audit.record({
      actorUserId: input.actorUserId,
      action: 'ecosystem.review.revised_by_owner',
      resourceType: 'consultation_review',
      resourceId: record.id,
      correlationId: input.correlationId,
      outcome: 'SUCCESS',
      metadata: {
        revisionCount: record.revisions.length,
        reason: input.reason.trim(),
      },
    });
    return record;
  }

  /**
   * Appeal mechanism for disputed moderation rejections.
   */
  public async submitAppeal(input: {
    reviewId: string;
    appellantUserId: string;
    statement: string;
    correlationId: string;
  }): Promise<ModerationAppealRecord> {
    const record = this.reviews.get(input.reviewId);
    if (!record) {
      throw new AppError(404, 'NOT_FOUND', 'Review not found.');
    }
    if (record.reviewerUserId !== input.appellantUserId) {
      throw new AppError(403, 'FORBIDDEN', 'Only the original reviewer may appeal a moderation decision.');
    }
    if (record.status === 'PUBLISHED') {
      throw new AppError(409, 'CONFLICT', 'This review is already published.');
    }
    const nowIso = new Date().toISOString();
    const appeal: ModerationAppealRecord = {
      id: `apl_${crypto.randomUUID()}`,
      reviewId: record.id,
      appellantUserId: input.appellantUserId,
      statement: input.statement.trim(),
      status: 'PENDING',
      resolutionReason: null,
      resolvedByUserId: null,
      createdAt: nowIso,
      resolvedAt: null,
    };
    record.appeals.push(appeal);
    record.moderationLog.push({
      id: `mod_${crypto.randomUUID()}`,
      actorUserId: input.appellantUserId,
      decision: 'APPEAL_SUBMITTED',
      reason: appeal.statement,
      createdAt: nowIso,
    });
    await this.audit.record({
      actorUserId: input.appellantUserId,
      action: 'ecosystem.review.appeal_submitted',
      resourceType: 'consultation_review',
      resourceId: record.id,
      correlationId: input.correlationId,
      outcome: 'SUCCESS',
      metadata: { appealId: appeal.id },
    });
    return appeal;
  }

  public async resolveAppeal(input: {
    reviewId: string;
    appealId: string;
    adminUserId: string;
    outcome: 'UPHELD_PUBLISHED' | 'DENIED';
    reason: string;
    now?: Date;
    correlationId: string;
  }): Promise<ModerationAppealRecord> {
    const record = this.reviews.get(input.reviewId);
    if (!record) {
      throw new AppError(404, 'NOT_FOUND', 'Review not found.');
    }
    const appeal = record.appeals.find((a) => a.id === input.appealId);
    if (!appeal) {
      throw new AppError(404, 'NOT_FOUND', 'Appeal not found.');
    }
    if (appeal.status !== 'PENDING') {
      throw new AppError(409, 'CONFLICT', 'Appeal has already been resolved.');
    }
    const now = input.now ?? new Date();
    const nowIso = now.toISOString();
    appeal.status = input.outcome;
    appeal.resolutionReason = input.reason.trim();
    appeal.resolvedByUserId = input.adminUserId;
    appeal.resolvedAt = nowIso;

    if (input.outcome === 'UPHELD_PUBLISHED') {
      record.status = 'PUBLISHED';
      record.publishedAt = nowIso;
      record.expiresAt = new Date(now.getTime() + REVIEW_PUBLICATION_WINDOW_MS).toISOString();
      this.publishedByConsultation.add(record.consultationId);
    }

    record.moderationLog.push({
      id: `mod_${crypto.randomUUID()}`,
      actorUserId: input.adminUserId,
      decision: input.outcome === 'UPHELD_PUBLISHED' ? 'APPEAL_UPHELD_PUBLISHED' : 'APPEAL_DENIED',
      reason: input.reason.trim(),
      createdAt: nowIso,
    });
    await this.audit.record({
      actorUserId: input.adminUserId,
      action: 'ecosystem.review.appeal_resolved',
      resourceType: 'consultation_review',
      resourceId: record.id,
      correlationId: input.correlationId,
      outcome: 'SUCCESS',
      metadata: { appealId: appeal.id, outcome: input.outcome, reason: input.reason.trim() },
    });
    return appeal;
  }

  /**
   * Strictly prevents administrators/department managers from removing negative reviews
   * for reputation management or shortening the immutable 12-day publication rule.
   * Only documented content-policy violations may justify removal.
   */
  public async attemptAdminModeration(input: {
    reviewId: string;
    actorUserId: string;
    action: 'REMOVE_FOR_REPUTATION' | 'SHORTEN_WINDOW' | 'REMOVE_POLICY_VIOLATION';
    reason: string;
    policyViolationCode?: 'DOXXING' | 'THREAT' | 'ABUSE_SLUR' | 'ILLEGAL_CONTENT';
    correlationId: string;
  }): Promise<{ permitted: boolean; status: string; message: string }> {
    const record = this.reviews.get(input.reviewId);
    if (!record) {
      throw new AppError(404, 'NOT_FOUND', 'Review not found.');
    }

    if (input.action === 'REMOVE_FOR_REPUTATION' || input.action === 'SHORTEN_WINDOW') {
      const msg =
        input.action === 'SHORTEN_WINDOW'
          ? 'The 12-day public review publication window is immutable and cannot be shortened.'
          : 'Administrators and department managers cannot remove negative reviews for reputation management.';
      record.moderationLog.push({
        id: `mod_${crypto.randomUUID()}`,
        actorUserId: input.actorUserId,
        decision: 'REPUTATION_REMOVAL_DENIED',
        reason: `${input.action}: ${input.reason}`,
        createdAt: new Date().toISOString(),
      });
      await this.audit.record({
        actorUserId: input.actorUserId,
        action: 'ecosystem.review.removal_denied',
        resourceType: 'consultation_review',
        resourceId: record.id,
        correlationId: input.correlationId,
        outcome: 'DENIED',
        metadata: { requestedAction: input.action, reason: input.reason },
      });
      throw new AppError(403, 'FORBIDDEN', msg);
    }

    // Policy-violation removal requires a documented policy code and detailed reason; criticism alone is rejected.
    if (!input.policyViolationCode || input.reason.trim().length < 15) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Documented policy violation removal requires a valid policyViolationCode and reason (min 15 characters).',
      );
    }
    const modCheck = moderateReviewContent(record.title, record.body);
    if (modCheck.allowed && input.policyViolationCode !== 'ILLEGAL_CONTENT') {
      record.moderationLog.push({
        id: `mod_${crypto.randomUUID()}`,
        actorUserId: input.actorUserId,
        decision: 'REPUTATION_REMOVAL_DENIED',
        reason: `Unverified removal denied: content passed automated abuse/doxxing/threat checks (${input.policyViolationCode}).`,
        createdAt: new Date().toISOString(),
      });
      throw new AppError(
        403,
        'FORBIDDEN',
        'Cannot remove a review that does not violate the abuse, threat, or privacy policy.',
      );
    }

    record.status = 'REMOVED_POLICY_VIOLATION';
    const nowIso = new Date().toISOString();
    record.moderationLog.push({
      id: `mod_${crypto.randomUUID()}`,
      actorUserId: input.actorUserId,
      decision: 'REMOVED_POLICY_VIOLATION',
      reason: `${input.policyViolationCode}: ${input.reason.trim()}`,
      createdAt: nowIso,
    });
    await this.audit.record({
      actorUserId: input.actorUserId,
      action: 'ecosystem.review.removed_policy_violation',
      resourceType: 'consultation_review',
      resourceId: record.id,
      correlationId: input.correlationId,
      outcome: 'SUCCESS',
      metadata: { policyViolationCode: input.policyViolationCode, reason: input.reason.trim() },
    });
    return {
      permitted: true,
      status: record.status,
      message: 'Review removed solely for documented content-policy violation and logged for audit.',
    };
  }

  public getDepartmentSummaryStats(departmentCode: string, now: Date = new Date()) {
    const pub = this.getPublicReviews(departmentCode, now);
    return {
      activeCount: pub.activeCount,
      historicalTotalPublished: pub.historicalTotalPublished,
      averageRating: pub.averageRating,
      publicationWindowDays: 12 as const,
      positiveCount: pub.stats.historicalAggregates.positiveCount,
      neutralCount: pub.stats.historicalAggregates.neutralCount,
      negativeCount: pub.stats.historicalAggregates.negativeCount,
    };
  }

  public getTotalActiveReviews(now: Date = new Date()): number {
    const nowMs = now.getTime();
    let count = 0;
    for (const r of this.reviews.values()) {
      if (r.status === 'PUBLISHED' && r.expiresAt && nowMs < new Date(r.expiresAt).getTime()) {
        count += 1;
      }
    }
    return count;
  }

  public getModerationLogs(reviewId: string): ModerationDecisionRecord[] {
    return this.reviews.get(reviewId)?.moderationLog ?? [];
  }

  public getQualityFeedbackForDepartment(departmentCode: string): Array<{
    reviewId: string;
    rating: number;
    sentiment: 'POSITIVE' | 'NEUTRAL' | 'NEGATIVE';
    title: string;
    body: string;
    status: string;
    publishedAt: string | null;
    expiresAt: string | null;
  }> {
    return [...this.reviews.values()]
      .filter((r) => r.departmentCode === departmentCode && r.status === 'PUBLISHED')
      .map((r) => ({
        reviewId: r.id,
        rating: r.rating,
        sentiment: classifySentiment(r.rating),
        title: r.title,
        body: r.body,
        status: r.status,
        publishedAt: r.publishedAt,
        expiresAt: r.expiresAt,
      }));
  }
}

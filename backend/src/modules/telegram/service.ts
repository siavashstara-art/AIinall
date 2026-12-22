import crypto from 'node:crypto';
import type { AuditLogService } from '../audit-logs/service.js';
import type { TelegramIntegrationConfig } from '../configuration/env.js';
import { AppError } from '../configuration/errors.js';
import type { DataStore, RoutingProfile } from '../database/types.js';
import type { IranianAiHubService } from '../iranian-ai-hub/service.js';
import type { LedgerService } from '../ledger/service.js';
import type { ModelsService } from '../models/index.js';
import { redactSecrets } from '../providers/contracts.js';
import type { RoutingOrchestratorService } from '../routing/index.js';
import { z } from 'zod';

export const telegramUpdateSchema = z.object({
  update_id: z.number().int().nonnegative(),
  message: z
    .object({
      message_id: z.number().int().nonnegative(),
      date: z.number().int().nonnegative().optional(),
      chat: z.object({
        id: z.union([z.number().int(), z.string().regex(/^-?\d+$/)]).transform((v) => String(v)),
        type: z.string().min(1).max(32),
      }),
      from: z
        .object({
          id: z.union([z.number().int(), z.string().regex(/^\d+$/)]).transform((v) => String(v)),
          username: z.string().max(64).optional(),
          first_name: z.string().max(128).optional(),
          language_code: z.string().max(16).optional(),
        })
        .optional(),
      text: z.string().max(16000).optional(),
      photo: z.array(z.unknown()).optional(),
      document: z
        .object({
          file_id: z.string().max(256),
          file_name: z.string().max(256).optional(),
          mime_type: z.string().max(128).optional(),
          file_size: z.number().int().nonnegative().optional(),
        })
        .optional(),
      voice: z
        .object({
          file_id: z.string().max(256),
          duration: z.number().int().nonnegative().optional(),
          mime_type: z.string().max(128).optional(),
          file_size: z.number().int().nonnegative().optional(),
        })
        .optional(),
    })
    .optional(),
});

export type TelegramUpdate = z.infer<typeof telegramUpdateSchema>;

export interface TelegramAccountLink {
  telegramUserId: string;
  telegramChatId: string;
  telegramUsername: string | null;
  aiinallUserId: string;
  locale: 'fa' | 'en';
  preferredProfile: RoutingProfile;
  preferredModelCode: string | null;
  notificationsEnabled: boolean;
  lowBalanceAlerts: boolean;
  linkedAt: string;
}

interface PendingLinkToken {
  tokenHash: string;
  aiinallUserId: string;
  expiresAtMs: number;
  usedAtMs: number | null;
}

export interface TelegramDispatchResult {
  sent: boolean;
  status: 'SENT' | 'SKIPPED_NO_BOT_TOKEN' | 'FAILED';
  error?: string;
}

export interface TelegramWebhookRegistrationStatus {
  status: 'LIVE' | 'BLOCKED' | 'NOT_CONFIGURED';
  configuredUrl: string | null;
  hasBotToken: boolean;
  hasWebhookSecret: boolean;
  reason: string;
}

export interface TelegramWebhookProcessResult {
  ok: boolean;
  updateId: number;
  duplicate: boolean;
  action: string;
  replyText?: string;
  aiinallUserId?: string;
  requestId?: string;
  providerCode?: string;
  modelCode?: string;
  delivery: TelegramDispatchResult;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

const MAX_PROCESSED_UPDATES = 50_000;
const LINK_TOKEN_TTL_MS = 10 * 60 * 1000;
const MAX_UPLOAD_SIZE_BYTES = 10 * 1024 * 1024;
const ALLOWED_DOCUMENT_MIMES = new Set([
  'application/pdf',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

export interface TelegramBotServiceDeps {
  config: TelegramIntegrationConfig;
  store: DataStore;
  ledger: LedgerService;
  models: ModelsService;
  routing: RoutingOrchestratorService;
  hub: IranianAiHubService;
  audit: AuditLogService;
  fetchImpl?: typeof fetch;
}

/**
 * Telegram Bot & Webhook channel integrated directly on top of AIinALL's
 * shared identity, Wallet, double-entry Ledger, subscriptions, quotas, and central Smart Router.
 * Never creates a separate Telegram wallet or parallel routing engine.
 */
export class TelegramBotService {
  private readonly processedUpdates = new Map<number, number>();
  private readonly pendingLinkTokens = new Map<string, PendingLinkToken>();
  private readonly linksByTelegramId = new Map<string, TelegramAccountLink>();
  private readonly telegramIdByUserId = new Map<string, string>();
  private readonly conversationsByTelegramId = new Map<string, Array<{ role: 'user' | 'assistant'; text: string }>>();
  private readonly fetchImpl: typeof fetch;
  private webhookLiveVerified = false;

  constructor(private readonly deps: TelegramBotServiceDeps) {
    this.fetchImpl = deps.fetchImpl ?? fetch;
  }

  public verifySecretToken(headerValue: string | undefined | null): boolean {
    const expected = this.deps.config.webhookSecret?.trim();
    if (!expected || expected.length < 16) {
      return false;
    }
    if (!headerValue || typeof headerValue !== 'string') {
      return false;
    }
    return safeEqualStrings(headerValue.trim(), expected);
  }

  public getWebhookStatus(): TelegramWebhookRegistrationStatus {
    const hasBotToken = Boolean(this.deps.config.botToken?.trim());
    const hasWebhookSecret = Boolean(
      this.deps.config.webhookSecret?.trim() && this.deps.config.webhookSecret.trim().length >= 16,
    );
    const url = this.deps.config.webhookUrl?.trim() || null;
    const isHttpsPublic = Boolean(url && url.startsWith('https://'));

    if (!this.deps.config.enabled) {
      return {
        status: 'NOT_CONFIGURED',
        configuredUrl: url,
        hasBotToken,
        hasWebhookSecret,
        reason: 'Telegram integration is disabled (TELEGRAM_ENABLED=false).',
      };
    }
    if (!hasBotToken || !hasWebhookSecret || !isHttpsPublic) {
      const missing: string[] = [];
      if (!hasBotToken) missing.push('TELEGRAM_BOT_TOKEN');
      if (!hasWebhookSecret) missing.push('TELEGRAM_WEBHOOK_SECRET (min 16 chars)');
      if (!isHttpsPublic) missing.push('HTTPS TELEGRAM_WEBHOOK_URL');
      return {
        status: 'BLOCKED',
        configuredUrl: url,
        hasBotToken,
        hasWebhookSecret,
        reason: `Webhook registration blocked — missing: ${missing.join(', ')}.`,
      };
    }
    return {
      status: this.webhookLiveVerified ? 'LIVE' : 'BLOCKED',
      configuredUrl: url,
      hasBotToken,
      hasWebhookSecret,
      reason: this.webhookLiveVerified
        ? 'Webhook registered with Telegram Bot API.'
        : 'Credentials present; call setWebhook explicitly to register and verify live reception.',
    };
  }

  public async registerWebhookWithTelegram(): Promise<{ ok: boolean; status: string; description: string }> {
    const current = this.getWebhookStatus();
    if (!current.hasBotToken || !current.hasWebhookSecret || !current.configuredUrl?.startsWith('https://')) {
      return { ok: false, status: 'BLOCKED', description: current.reason };
    }
    const token = this.deps.config.botToken!.trim();
    const secret = this.deps.config.webhookSecret!.trim();
    try {
      const res = await this.fetchImpl(`https://api.telegram.org/bot${token}/setWebhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: current.configuredUrl,
          secret_token: secret,
          drop_pending_updates: false,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; description?: string };
      if (res.ok && data.ok) {
        this.webhookLiveVerified = true;
        return { ok: true, status: 'LIVE', description: 'Webhook registered successfully.' };
      }
      return {
        ok: false,
        status: 'BLOCKED',
        description: redactSecrets(data.description ?? `Telegram API returned HTTP ${res.status}`, [token, secret]),
      };
    } catch (err) {
      return {
        ok: false,
        status: 'BLOCKED',
        description: redactSecrets(err instanceof Error ? err.message : String(err), [token, secret]),
      };
    }
  }

  public async getRemoteWebhookInfo(): Promise<{ ok: boolean; status: string; info?: Record<string, unknown>; description?: string }> {
    const token = this.deps.config.botToken?.trim();
    if (!token) {
      return { ok: false, status: 'BLOCKED', description: 'TELEGRAM_BOT_TOKEN is not configured.' };
    }
    try {
      const res = await this.fetchImpl(`https://api.telegram.org/bot${token}/getWebhookInfo`);
      const data = (await res.json()) as { ok?: boolean; result?: Record<string, unknown>; description?: string };
      if (!res.ok || !data.ok) {
        return {
          ok: false,
          status: 'BLOCKED',
          description: redactSecrets(data.description ?? `HTTP ${res.status}`, [token]),
        };
      }
      return { ok: true, status: 'OK', info: data.result };
    } catch (err) {
      return {
        ok: false,
        status: 'BLOCKED',
        description: redactSecrets(err instanceof Error ? err.message : String(err), [token]),
      };
    }
  }

  public async deleteWebhookFromTelegram(): Promise<{ ok: boolean; description: string }> {
    const token = this.deps.config.botToken?.trim();
    if (!token) {
      return { ok: false, description: 'TELEGRAM_BOT_TOKEN is not configured.' };
    }
    try {
      const res = await this.fetchImpl(`https://api.telegram.org/bot${token}/deleteWebhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ drop_pending_updates: false }),
      });
      const data = (await res.json()) as { ok?: boolean; description?: string };
      if (res.ok && data.ok) {
        this.webhookLiveVerified = false;
        return { ok: true, description: 'Webhook removed.' };
      }
      return { ok: false, description: redactSecrets(data.description ?? `HTTP ${res.status}`, [token]) };
    } catch (err) {
      return { ok: false, description: redactSecrets(err instanceof Error ? err.message : String(err), [token]) };
    }
  }

  public async createLinkToken(userId: string, correlationId: string): Promise<{
    token: string;
    expiresAt: string;
    commandExample: string;
  }> {
    const user = await this.deps.store.findUserById(userId);
    if (!user || !user.isActive) {
      throw new AppError(401, 'UNAUTHORIZED', 'Active AIinALL account required to generate a Telegram link token.');
    }
    // Single-use & expire previous unused tokens for this user
    for (const [hash, entry] of this.pendingLinkTokens.entries()) {
      if (entry.aiinallUserId === userId && entry.usedAtMs === null) {
        this.pendingLinkTokens.delete(hash);
      }
    }
    const rawToken = crypto.randomBytes(24).toString('base64url');
    const tokenHash = sha256Hex(rawToken);
    const expiresAtMs = Date.now() + LINK_TOKEN_TTL_MS;
    this.pendingLinkTokens.set(tokenHash, {
      tokenHash,
      aiinallUserId: userId,
      expiresAtMs,
      usedAtMs: null,
    });

    await this.deps.audit.record({
      actorUserId: userId,
      action: 'telegram.link_token_created',
      resourceType: 'telegram_link',
      resourceId: userId,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { expiresAt: new Date(expiresAtMs).toISOString() },
    });

    return {
      token: rawToken,
      expiresAt: new Date(expiresAtMs).toISOString(),
      commandExample: `/link ${rawToken}`,
    };
  }

  public getUserLink(userId: string): TelegramAccountLink | null {
    const tgId = this.telegramIdByUserId.get(userId);
    if (!tgId) return null;
    return this.linksByTelegramId.get(tgId) ?? null;
  }

  public updateUserTelegramSettings(
    userId: string,
    patch: Partial<Pick<TelegramAccountLink, 'locale' | 'preferredProfile' | 'preferredModelCode' | 'notificationsEnabled' | 'lowBalanceAlerts'>>,
  ): TelegramAccountLink {
    const link = this.getUserLink(userId);
    if (!link) {
      throw new AppError(404, 'NOT_FOUND', 'No Telegram account is linked to this AIinALL user.');
    }
    if (patch.locale === 'fa' || patch.locale === 'en') link.locale = patch.locale;
    if (patch.preferredProfile) link.preferredProfile = patch.preferredProfile;
    if (patch.preferredModelCode !== undefined) link.preferredModelCode = patch.preferredModelCode;
    if (typeof patch.notificationsEnabled === 'boolean') link.notificationsEnabled = patch.notificationsEnabled;
    if (typeof patch.lowBalanceAlerts === 'boolean') link.lowBalanceAlerts = patch.lowBalanceAlerts;
    return link;
  }

  public async unlinkByUserId(userId: string, correlationId: string): Promise<{ unlinked: boolean }> {
    const tgId = this.telegramIdByUserId.get(userId);
    if (!tgId) return { unlinked: false };
    this.telegramIdByUserId.delete(userId);
    this.linksByTelegramId.delete(tgId);
    this.conversationsByTelegramId.delete(tgId);
    await this.deps.audit.record({
      actorUserId: userId,
      action: 'telegram.account_unlinked',
      resourceType: 'telegram_link',
      resourceId: userId,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { source: 'web_api' },
    });
    return { unlinked: true };
  }

  public async processWebhookUpdate(
    rawUpdate: unknown,
    correlationId: string,
  ): Promise<TelegramWebhookProcessResult> {
    const parsed = telegramUpdateSchema.safeParse(rawUpdate);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Malformed Telegram update payload.', {
        issues: parsed.error.issues.slice(0, 5),
      });
    }

    const update = parsed.data;
    if (this.processedUpdates.has(update.update_id)) {
      return {
        ok: true,
        updateId: update.update_id,
        duplicate: true,
        action: 'DUPLICATE_SKIPPED',
        delivery: { sent: false, status: 'SKIPPED_NO_BOT_TOKEN' },
      };
    }

    // Track update_id immediately to block replay / concurrent duplicate billing
    if (this.processedUpdates.size >= MAX_PROCESSED_UPDATES) {
      const oldestKey = this.processedUpdates.keys().next().value;
      if (oldestKey !== undefined) this.processedUpdates.delete(oldestKey);
    }
    this.processedUpdates.set(update.update_id, Date.now());

    const message = update.message;
    if (!message || !message.from) {
      return {
        ok: true,
        updateId: update.update_id,
        duplicate: false,
        action: 'IGNORED_NON_MESSAGE',
        delivery: { sent: false, status: 'SKIPPED_NO_BOT_TOKEN' },
      };
    }

    const chatId = message.chat.id;
    const telegramUserId = message.from.id;
    const telegramUsername = message.from.username ?? null;
    const link = this.linksByTelegramId.get(telegramUserId) ?? null;
    const locale: 'fa' | 'en' = link?.locale ?? (message.from.language_code?.startsWith('en') ? 'en' : 'fa');

    // Validate untrusted attachments before accepting them
    if (message.document) {
      const size = message.document.file_size ?? 0;
      const mime = (message.document.mime_type ?? '').toLowerCase();
      if (size > MAX_UPLOAD_SIZE_BYTES || (mime && !ALLOWED_DOCUMENT_MIMES.has(mime))) {
        const replyText =
          locale === 'fa'
            ? 'نوع یا حجم فایل ارسالی مجاز نیست. حداکثر ۱۰ مگابایت و فرمت‌های PDF/TXT/JSON/تصویر پشتیبانی می‌شوند.'
            : 'Unsupported file type or size exceeds 10 MB limit.';
        const delivery = await this.sendTelegramMessage(chatId, replyText);
        return { ok: true, updateId: update.update_id, duplicate: false, action: 'MEDIA_REJECTED', replyText, delivery };
      }
    }

    if (message.voice && (message.voice.file_size ?? 0) > MAX_UPLOAD_SIZE_BYTES) {
      const replyText =
        locale === 'fa'
          ? 'حجم پیام صوتی از سقف مجاز بیشتر است.'
          : 'Voice message exceeds the allowed size limit.';
      const delivery = await this.sendTelegramMessage(chatId, replyText);
      return { ok: true, updateId: update.update_id, duplicate: false, action: 'VOICE_REJECTED', replyText, delivery };
    }

    const text = (message.text ?? '').trim();
    if (!text) {
      const replyText =
        locale === 'fa'
          ? 'فایل شما ثبت و بررسی شد. برای تحلیل یا گفتگو، متن پیام خود را هم ارسال کنید.'
          : 'Attachment validated. Please send a text prompt to continue.';
      const delivery = await this.sendTelegramMessage(chatId, replyText);
      return { ok: true, updateId: update.update_id, duplicate: false, action: 'MEDIA_ACK', replyText, delivery };
    }

    if (text.startsWith('/')) {
      const [rawCmd, ...args] = text.split(/\s+/);
      const command = (rawCmd ?? '').toLowerCase().split('@')[0]!;
      return this.handleCommand({
        updateId: update.update_id,
        command,
        args,
        chatId,
        telegramUserId,
        telegramUsername,
        link,
        locale,
        correlationId,
      });
    }

    // Ordinary text message -> route through central AIinALL Smart Router (requires linked account!)
    if (!link) {
      const replyText =
        locale === 'fa'
          ? 'برای استفاده از هوش مصنوعی در تلگرام، ابتدا حساب AIinALL خود را متصل کنید: در پنل وب یک توکن یک‌بارمصرف بسازید و دستور /link <TOKEN> را ارسال کنید.'
          : 'Please link your AIinALL account first by generating a one-time token in the web app and sending /link <TOKEN>.';
      const delivery = await this.sendTelegramMessage(chatId, replyText);
      return { ok: true, updateId: update.update_id, duplicate: false, action: 'UNLINKED_REJECTED', replyText, delivery };
    }

    return this.handleAiChatMessage({
      updateId: update.update_id,
      text,
      chatId,
      telegramUserId,
      link,
      locale,
      correlationId,
    });
  }

  private async handleCommand(ctx: {
    updateId: number;
    command: string;
    args: string[];
    chatId: string;
    telegramUserId: string;
    telegramUsername: string | null;
    link: TelegramAccountLink | null;
    locale: 'fa' | 'en';
    correlationId: string;
  }): Promise<TelegramWebhookProcessResult> {
    const { updateId, command, args, chatId, telegramUserId, telegramUsername, link, locale, correlationId } = ctx;
    const fa = locale === 'fa';

    let action = `CMD_${command.replace('/', '').toUpperCase()}`;
    let replyText = '';

    switch (command) {
      case '/start':
        replyText = fa
          ? 'به ربات رسمی AIinALL خوش آمدید. این ربات مستقیماً به همان حساب، کیف‌پول، اشتراک و مسیریاب هوشمند AIinALL متصل است. برای شروع دستور /help یا /link <TOKEN> را بفرستید.'
          : 'Welcome to AIinALL. This bot shares your AIinALL account, wallet, subscription, and central Smart Router. Use /help or /link <TOKEN> to begin.';
        break;

      case '/help':
        replyText = fa
          ? 'دستورات:\n/link <token> اتصال حساب\n/unlink قطع اتصال\n/account مشخصات حساب\n/balance موجودی کیف‌پول\n/plan طرح اشتراک\n/usage مصرف اخیر\n/models مدل‌های مجاز\n/providers ارائه‌دهندگان ایرانی و بین‌المللی\n/history تاریخچه کوتاه گفتگو\n/new گفتگوی جدید\n/settings تنظیمات\n/language <fa|en> زبان\n/support پشتیبانی'
          : 'Commands:\n/link <token>\n/unlink\n/account\n/balance\n/plan\n/usage\n/models\n/providers\n/history\n/new\n/settings\n/language <fa|en>\n/support';
        break;

      case '/link': {
        const supplied = args[0]?.trim();
        if (!supplied) {
          replyText = fa ? 'فرمت صحیح: /link <توکن_یکبارمصرف>' : 'Usage: /link <one-time-token>';
          action = 'LINK_MISSING_TOKEN';
          break;
        }
        const suppliedHash = sha256Hex(supplied);
        const tokenRecord = this.pendingLinkTokens.get(suppliedHash);
        if (!tokenRecord || tokenRecord.usedAtMs !== null || tokenRecord.expiresAtMs < Date.now()) {
          replyText = fa
            ? 'توکن نامعتبر، مصرف‌شده یا منقضی است. لطفاً توکن جدید بسازید.'
            : 'Invalid, already used, or expired link token. Please generate a new token.';
          action = 'LINK_INVALID_TOKEN';
          await this.deps.audit.record({
            actorUserId: null,
            action: 'telegram.link_failed',
            resourceType: 'telegram_link',
            resourceId: telegramUserId,
            correlationId,
            outcome: 'FAILURE',
            metadata: { reason: 'invalid_or_expired_token' },
          });
          break;
        }

        // Prevent duplicate linking & account takeover
        const existingForTg = this.linksByTelegramId.get(telegramUserId);
        if (existingForTg && existingForTg.aiinallUserId !== tokenRecord.aiinallUserId) {
          replyText = fa
            ? 'این حساب تلگرام قبلاً به کاربر دیگری متصل شده است.'
            : 'This Telegram identity is already linked to another AIinALL account.';
          action = 'LINK_CONFLICT';
          break;
        }
        const existingForUser = this.telegramIdByUserId.get(tokenRecord.aiinallUserId);
        if (existingForUser && existingForUser !== telegramUserId) {
          replyText = fa
            ? 'این حساب AIinALL قبلاً به یک تلگرام دیگر متصل شده است. ابتدا آن را قطع کنید.'
            : 'This AIinALL account is already linked to another Telegram account. Unlink it first.';
          action = 'LINK_CONFLICT';
          break;
        }

        // Atomically consume token
        tokenRecord.usedAtMs = Date.now();
        this.pendingLinkTokens.delete(suppliedHash);

        const newLink: TelegramAccountLink = {
          telegramUserId,
          telegramChatId: chatId,
          telegramUsername,
          aiinallUserId: tokenRecord.aiinallUserId,
          locale,
          preferredProfile: 'BALANCED',
          preferredModelCode: null,
          notificationsEnabled: true,
          lowBalanceAlerts: true,
          linkedAt: new Date().toISOString(),
        };
        this.linksByTelegramId.set(telegramUserId, newLink);
        this.telegramIdByUserId.set(tokenRecord.aiinallUserId, telegramUserId);
        action = 'LINK_SUCCEEDED';
        replyText = fa
          ? 'حساب AIinALL شما با موفقیت متصل شد. اکنون می‌توانید پیام خود را ارسال کنید یا از /balance و /models استفاده کنید.'
          : 'Your AIinALL account is now linked. Send a message or use /balance and /models.';

        await this.deps.audit.record({
          actorUserId: tokenRecord.aiinallUserId,
          action: 'telegram.account_linked',
          resourceType: 'telegram_link',
          resourceId: tokenRecord.aiinallUserId,
          correlationId,
          outcome: 'SUCCESS',
          metadata: { telegramUserId },
        });
        break;
      }

      case '/unlink': {
        if (!link) {
          replyText = fa ? 'حسابی متصل نیست.' : 'No linked account found.';
          break;
        }
        await this.unlinkByUserId(link.aiinallUserId, correlationId);
        replyText = fa ? 'اتصال حساب تلگرام با موفقیت قطع شد.' : 'Your Telegram account has been unlinked.';
        break;
      }

      case '/account': {
        if (!link) {
          replyText = fa ? 'حساب شما متصل نیست. از /link <token> استفاده کنید.' : 'Not linked. Use /link <token>.';
          break;
        }
        const user = await this.deps.store.findUserById(link.aiinallUserId);
        replyText = fa
          ? `حساب متصل: ${user?.displayName ?? 'کاربر'} (${user?.email ?? ''})\nزبان: ${link.locale}\nپروفایل مسیریابی: ${link.preferredProfile}`
          : `Account: ${user?.displayName ?? 'User'} (${user?.email ?? ''})\nLocale: ${link.locale}\nProfile: ${link.preferredProfile}`;
        break;
      }

      case '/balance': {
        if (!link) {
          replyText = fa ? 'برای مشاهده موجودی ابتدا حساب خود را با /link متصل کنید.' : 'Link your account first with /link.';
          break;
        }
        const wallet = await this.deps.store.findWalletByUserId(link.aiinallUserId, 'IRR_TOMAN');
        if (!wallet) {
          replyText = fa ? 'کیف‌پول فعالی یافت نشد.' : 'No active wallet found.';
          break;
        }
        replyText = fa
          ? `موجودی قابل استفاده: ${wallet.availableMinor.toString()} تومان\nرزروشده: ${wallet.reservedMinor.toString()} تومان`
          : `Available: ${wallet.availableMinor.toString()} Toman\nReserved: ${wallet.reservedMinor.toString()} Toman`;
        break;
      }

      case '/plan': {
        if (!link) {
          replyText = fa ? 'ابتدا حساب خود را متصل کنید.' : 'Link your account first.';
          break;
        }
        const sub = await this.deps.store.findUserSubscription(link.aiinallUserId);
        const tier = sub?.tierCode ?? 'FREE';
        replyText = fa
          ? `طرح اشتراک فعلی شما: ${tier}\nقوانین تولید تصویر و ویدیو دقیقاً مشابه پنل وب اعمال می‌شود.`
          : `Current subscription tier: ${tier}\nMedia entitlements match the main web platform.`;
        break;
      }

      case '/usage': {
        if (!link) {
          replyText = fa ? 'ابتدا حساب خود را متصل کنید.' : 'Link your account first.';
          break;
        }
        const records = await this.deps.store.listUsageRecordsByUser(link.aiinallUserId, 10);
        const totalTokens = records.reduce((sum, r) => sum + r.totalTokens, 0);
        const totalBilled = records.reduce((sum, r) => sum + r.billedAmountMinor, 0n);
        replyText = fa
          ? `تعداد رکوردهای اخیر: ${records.length}\nکل توکن: ${totalTokens}\nمبلغ کل ثبت‌شده: ${totalBilled.toString()} تومان`
          : `Recent records: ${records.length}\nTotal tokens: ${totalTokens}\nTotal billed: ${totalBilled.toString()} Toman`;
        break;
      }

      case '/models': {
        const models = await this.deps.store.listActiveModels();
        const names = models.slice(0, 8).map((m) => `• ${m.model.code} (${m.model.routingProfile})`).join('\n');
        replyText = fa
          ? `مدل‌های فعال در مسیریاب مرکزی:\n${names || 'مدلی ثبت نشده است.'}`
          : `Active catalog models:\n${names || 'No active models configured.'}`;
        break;
      }

      case '/providers': {
        const hubProviders = this.deps.hub.listProviders();
        const list = hubProviders
          .map((p) => `• ${fa ? p.nameFa : p.nameEn} — ${p.verificationStatus}`)
          .join('\n');
        replyText = fa ? `دایرکتوری هاب هوش مصنوعی ایران:\n${list}` : `Iranian AI Hub directory:\n${list}`;
        break;
      }

      case '/history': {
        if (!link) {
          replyText = fa ? 'ابتدا حساب خود را متصل کنید.' : 'Link your account first.';
          break;
        }
        const conv = this.conversationsByTelegramId.get(telegramUserId) ?? [];
        if (conv.length === 0) {
          replyText = fa ? 'هنوز گفتگویی در این نشست ثبت نشده است.' : 'No conversation history in this session yet.';
        } else {
          replyText = conv
            .slice(-4)
            .map((m) => `${m.role === 'user' ? 'شما' : 'AI'}: ${m.text.slice(0, 120)}`)
            .join('\n');
        }
        break;
      }

      case '/new': {
        this.conversationsByTelegramId.delete(telegramUserId);
        replyText = fa ? 'گفتگوی جدید آغاز شد.' : 'Started a new conversation.';
        break;
      }

      case '/settings': {
        if (!link) {
          replyText = fa ? 'ابتدا حساب خود را متصل کنید.' : 'Link your account first.';
          break;
        }
        replyText = fa
          ? `تنظیمات فعلی:\nزبان: ${link.locale}\nپروفایل: ${link.preferredProfile}\nاعلان‌ها: ${link.notificationsEnabled ? 'فعال' : 'غیرفعال'}`
          : `Settings:\nLocale: ${link.locale}\nProfile: ${link.preferredProfile}\nNotifications: ${link.notificationsEnabled ? 'ON' : 'OFF'}`;
        break;
      }

      case '/language': {
        const target = args[0]?.toLowerCase();
        if (target !== 'fa' && target !== 'en') {
          replyText = fa ? 'زبان‌های فعال V1 فقط fa و en هستند.' : 'Active V1 languages are fa and en only.';
          break;
        }
        if (link) link.locale = target;
        replyText = target === 'fa' ? 'زبان به فارسی تغییر کرد.' : 'Language switched to English.';
        break;
      }

      case '/support':
        replyText = fa
          ? 'برای پشتیبانی، گزارش خطا یا پیگیری تراکنش از بخش پشتیبانی پنل وب AIinALL استفاده کنید.'
          : 'Please contact support via the AIinALL web dashboard for account or billing help.';
        break;

      default:
        replyText = fa
          ? 'دستور ناشناخته است. فهرست دستورات را با /help ببینید.'
          : 'Unknown command. Send /help to see supported commands.';
        action = 'CMD_UNKNOWN';
        break;
    }

    const delivery = await this.sendTelegramMessage(chatId, replyText);
    return {
      ok: true,
      updateId,
      duplicate: false,
      action,
      replyText,
      aiinallUserId: link?.aiinallUserId,
      delivery,
    };
  }

  private async handleAiChatMessage(ctx: {
    updateId: number;
    text: string;
    chatId: string;
    telegramUserId: string;
    link: TelegramAccountLink;
    locale: 'fa' | 'en';
    correlationId: string;
  }): Promise<TelegramWebhookProcessResult> {
    const { updateId, text, chatId, telegramUserId, link, locale, correlationId } = ctx;
    const fa = locale === 'fa';
    const user = await this.deps.store.findUserById(link.aiinallUserId);
    if (!user || !user.isActive) {
      const replyText = fa ? 'حساب متصل غیرفعال است.' : 'Linked AIinALL account is inactive.';
      const delivery = await this.sendTelegramMessage(chatId, replyText);
      return { ok: true, updateId, duplicate: false, action: 'USER_INACTIVE', replyText, delivery };
    }

    const wallet = await this.deps.store.findWalletByUserId(user.id, 'IRR_TOMAN');
    if (!wallet) {
      const replyText = fa ? 'کیف‌پول کاربر یافت نشد.' : 'Wallet not found for this account.';
      const delivery = await this.sendTelegramMessage(chatId, replyText);
      return { ok: true, updateId, duplicate: false, action: 'WALLET_MISSING', replyText, delivery };
    }

    // Reserve through the existing central Smart Router + Ledger reservation flow
    const idempotencyKey = `tg-upd-${updateId}-${user.id}`;
    const catalogEntries = await this.deps.store.listActiveModels();
    const selectedEntry = link.preferredModelCode
      ? catalogEntries.find((e) => e.model.code === link.preferredModelCode) ?? null
      : catalogEntries.find((e) => e.model.routingProfile === link.preferredProfile) ?? catalogEntries[0] ?? null;

    if (!selectedEntry) {
      const replyText = fa ? 'مدل فعالی در کاتالوگ موجود نیست.' : 'No active model is available in the catalog.';
      const delivery = await this.sendTelegramMessage(chatId, replyText);
      return { ok: true, updateId, duplicate: false, action: 'NO_ACTIVE_MODEL', replyText, delivery };
    }

    if (!selectedEntry.activePricing) {
      const replyText = fa ? 'تعرفه مدل تایید نشده است.' : 'Pricing version for the selected model is unverified.';
      const delivery = await this.sendTelegramMessage(chatId, replyText);
      return { ok: true, updateId, duplicate: false, action: 'PRICING_UNVERIFIED', replyText, delivery };
    }

    const reserved = await this.deps.routing.createAndReserveRequest({
      userId: user.id,
      apiKeyId: null,
      channel: 'TELEGRAM',
      profile: link.preferredProfile,
      modelCode: selectedEntry.model.code,
      estimatedInputTokens: Math.max(10, Math.ceil(text.length / 3)),
      maxOutputTokens: 512,
      idempotencyKey,
      correlationId,
    });
    const selectedModel = selectedEntry.model;

    if (reserved.replayed) {
      return {
        ok: true,
        updateId,
        duplicate: true,
        action: 'IDEMPOTENT_REPLAY_SKIPPED',
        aiinallUserId: user.id,
        requestId: reserved.request.id,
        delivery: { sent: false, status: 'SKIPPED_NO_BOT_TOKEN' },
      };
    }

    const history = this.conversationsByTelegramId.get(telegramUserId) ?? [];
    const messages = [
      ...history.slice(-6).map((m) => ({
        role: m.role,
        content: [{ type: 'text' as const, text: m.text }],
      })),
      { role: 'user' as const, content: [{ type: 'text' as const, text }] },
    ];

    try {
      const result = await this.deps.routing.executeWithRoutingAndFallback({
        requestId: reserved.request.id,
        correlationId,
        actorUserId: user.id,
        modelCode: selectedModel.code,
        messages,
        maxOutputTokens: 512,
      });

      const answer = result.response.outputText;
      history.push({ role: 'user', text }, { role: 'assistant', text: answer });
      this.conversationsByTelegramId.set(telegramUserId, history.slice(-12));

      const delivery = await this.sendTelegramMessage(chatId, answer);
      return {
        ok: true,
        updateId,
        duplicate: false,
        action: 'AI_CHAT_COMPLETED',
        replyText: answer,
        aiinallUserId: user.id,
        requestId: reserved.request.id,
        providerCode: result.providerCode,
        modelCode: result.telemetry.modelCode,
        delivery,
      };
    } catch (err) {
      const errCode = (err as { code?: unknown })?.code;
      const errMsg = err instanceof Error ? err.message : 'Provider execution unavailable.';
      const lower = errMsg.toLowerCase();
      const isUnconnected =
        errCode === 'PROVIDER_NOT_CONNECTED' ||
        errCode === 'UPSTREAM_UNAVAILABLE' ||
        lower.includes('not connected') ||
        lower.includes('not configured') ||
        lower.includes('no ready') ||
        lower.includes('no live') ||
        lower.includes('unconfigured');

      const latest = await this.deps.store.findRequestRecordById(reserved.request.id);
      const currentState = latest?.state ?? reserved.request.state;
      const replyText = isUnconnected
        ? fa
          ? 'در حال حاضر هیچ ارائه‌دهنده زنده‌ای برای این مدل متصل نیست. هزینه از کیف‌پول شما کسر نشد.'
          : 'No live provider adapter is currently connected for this model. No funds were charged.'
        : fa
          ? 'اجرای درخواست با خطا مواجه شد و برای جلوگیری از کسر مضاعف، وضعیت آن در سیستم ثبت گردید.'
          : 'The request could not be completed. Its state has been recorded safely for reconciliation.';

      // Release hold safely only when definitely pre-dispatch / unconnected; otherwise keep for reconciliation
      if (isUnconnected && (currentState === 'FUNDS_RESERVED' || currentState === 'FAILED')) {
        if (currentState === 'FUNDS_RESERVED') {
          await this.deps.routing.transitionRequestState(reserved.request.id, 'FAILED', {
            errorCode: 'PROVIDER_NOT_CONNECTED',
            errorMessage: errMsg,
          });
        }
        await this.deps.ledger.releaseReservation(
          {
            requestRecordId: reserved.request.id,
            idempotencyKey: `tg-rel-${reserved.request.id}`,
            reason: 'No ready live provider adapter connected for Telegram request',
          },
          { actorUserId: user.id, correlationId },
        );
      } else if (currentState === 'PROVIDER_SUBMITTED' || currentState === 'STREAMING') {
        await this.deps.routing.markProviderOutcomeUnknown(reserved.request.id, errMsg, {
          actorUserId: user.id,
          correlationId,
        });
      }

      const delivery = await this.sendTelegramMessage(chatId, replyText);
      return {
        ok: true,
        updateId,
        duplicate: false,
        action: isUnconnected ? 'PROVIDER_UNCONNECTED_RELEASED' : 'OUTCOME_PRESERVED_FOR_RECONCILIATION',
        replyText,
        aiinallUserId: user.id,
        requestId: reserved.request.id,
        delivery,
      };
    }
  }

  private async sendTelegramMessage(chatId: string, text: string): Promise<TelegramDispatchResult> {
    const token = this.deps.config.botToken?.trim();
    if (!token) {
      return { sent: false, status: 'SKIPPED_NO_BOT_TOKEN' };
    }
    try {
      const res = await this.fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: text.slice(0, 4000),
        }),
      });
      if (!res.ok) {
        return { sent: false, status: 'FAILED', error: `Telegram sendMessage returned HTTP ${res.status}` };
      }
      return { sent: true, status: 'SENT' };
    } catch (err) {
      return {
        sent: false,
        status: 'FAILED',
        error: redactSecrets(err instanceof Error ? err.message : String(err), [token]),
      };
    }
  }
}

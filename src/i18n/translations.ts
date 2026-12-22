import type { Locale, LocaleMeta, RoutingProfile, ScreenId } from '../types/tavana';

export const SUPPORTED_LOCALES: readonly LocaleMeta[] = [
  { code: 'fa', nativeLabel: 'فارسی', dir: 'rtl', intlTag: 'fa-IR' },
  { code: 'ar', nativeLabel: 'العربية', dir: 'rtl', intlTag: 'ar-SA' },
  { code: 'en', nativeLabel: 'English', dir: 'ltr', intlTag: 'en-US' },
  { code: 'es', nativeLabel: 'Español', dir: 'ltr', intlTag: 'es-ES' },
  { code: 'fr', nativeLabel: 'Français', dir: 'ltr', intlTag: 'fr-FR' },
] as const;

export const SUPPORTED_LOCALE_CODES: readonly Locale[] = ['fa', 'ar', 'en', 'es', 'fr'] as const;

/** V1 active launch locales (Persian & English). */
export const V1_ENABLED_LOCALE_CODES: readonly Locale[] = ['fa', 'en'] as const;

/** Multilingual architecture preserved but frozen for V1 commercial launch. */
export const V1_FROZEN_LOCALE_CODES: readonly Locale[] = ['ar', 'es', 'fr'] as const;

export function isV1EnabledLocale(value: string): value is Locale {
  return (V1_ENABLED_LOCALE_CODES as readonly string[]).includes(value);
}

export function isSupportedLocale(value: string): value is Locale {
  return (SUPPORTED_LOCALE_CODES as readonly string[]).includes(value);
}

export function getLocaleMeta(locale: Locale): LocaleMeta {
  return SUPPORTED_LOCALES.find((l) => l.code === locale) ?? SUPPORTED_LOCALES[0];
}

export function getLocaleDirection(locale: Locale): 'rtl' | 'ltr' {
  return getLocaleMeta(locale).dir;
}

/**
 * Formats an integer minor monetary amount (BigInt string) cleanly without float precision drift.
 */
export function formatBigIntMinor(minor: string | bigint, locale: Locale): string {
  const value = typeof minor === 'bigint' ? minor : BigInt(minor || '0');
  const tag = getLocaleMeta(locale).intlTag;
  return new Intl.NumberFormat(tag, { maximumFractionDigits: 0 }).format(value);
}

export function formatInt(value: number, locale: Locale): string {
  return new Intl.NumberFormat(getLocaleMeta(locale).intlTag).format(value);
}

/**
 * Language-specific validation cases prepared for future live AI provider quality evaluation.
 * NOTE: Having UI translations does NOT imply AI model quality has passed in these languages;
 * live AI evaluation executes once an upstream provider adapter is connected.
 */
export const AI_LANGUAGE_VALIDATION_CASES: Record<
  Locale,
  { languageName: string; direction: 'rtl' | 'ltr'; validationPrompt: string; expectedCriteria: string }
> = {
  fa: {
    languageName: 'Persian (FA)',
    direction: 'rtl',
    validationPrompt: 'تفاوت قفل سطری FOR UPDATE و تراکنش Serializable در PostgreSQL را با یک مثال کوتاه فارسی و قطعه کد SQL توضیح بده.',
    expectedCriteria: 'Natural formal Persian prose, correct technical terms, LTR SQL isolation.',
  },
  ar: {
    languageName: 'Arabic (AR)',
    direction: 'rtl',
    validationPrompt: 'اشرح بإيجاز كيفية منع الخصم المزدوج في المحفظة الرقمية باستخدام مفتاح Idempotency-Key مع مثال JSON.',
    expectedCriteria: 'Clear Modern Standard Arabic, accurate financial terminology, LTR JSON isolation.',
  },
  en: {
    languageName: 'English (EN)',
    direction: 'ltr',
    validationPrompt: 'Explain how double-entry ledger reservations prevent negative wallet balances under concurrent requests.',
    expectedCriteria: 'Concise engineering explanation covering atomic holds, settlement, and release.',
  },
  es: {
    languageName: 'Spanish (ES)',
    direction: 'ltr',
    validationPrompt: 'Explica brevemente por qué los saldos financieros deben almacenarse como enteros BigInt y no en coma flotante.',
    expectedCriteria: 'Clear neutral Spanish, accurate IEEE-754 precision explanation.',
  },
  fr: {
    languageName: 'French (FR)',
    direction: 'ltr',
    validationPrompt: 'Expliquez brièvement pourquoi une déconnexion réseau en cours de streaming doit passer en réconciliation manuelle.',
    expectedCriteria: 'Clear professional French explaining uncertainty and avoiding automatic double refunds.',
  },
};

export interface CopyDictionary {
  brandSubtitle: string;
  nav: Record<ScreenId, string>;
  moreMenu: string;
  close: string;
  loading: string;
  retry: string;
  save: string;
  saving: string;
  saved: string;
  cancel: string;
  currencyUnit: string;
  sessionExpiredBanner: string;
  memoryStorageNoticeTitle: string;
  memoryStorageNoticeBody: string;
  providerNotConnectedTitle: string;
  providerNotConnectedBody: string;
  profiles: Record<RoutingProfile, { label: string; desc: string }>;
  welcome: {
    eyebrow: string;
    headline: string;
    subheadline: string;
    signInTab: string;
    registerTab: string;
    emailLabel: string;
    passwordLabel: string;
    passwordHint: string;
    displayNameLabel: string;
    submitLogin: string;
    submitRegister: string;
    validationEmail: string;
    validationPassword: string;
    validationName: string;
    pillars: Array<{ title: string; detail: string }>;
  };
  dashboard: {
    title: string;
    walletAvailable: string;
    walletReserved: string;
    usageRequests: string;
    usageTokens: string;
    openWallet: string;
    composerTitle: string;
    quickAccess: string;
    systemStatusTitle: string;
    storageLabel: string;
    providerLabel: string;
    authoritativeDb: string;
    nonPersistentFallback: string;
    providerUnconfigured: string;
    providerConnected: string;
  };
  composer: {
    placeholder: string;
    comparePlaceholder: string;
    estimatedWorstCase: string;
    inputTokens: string;
    maxOutputTokens: string;
    attachImage: string;
    send: string;
    stop: string;
    selectModel: string;
    noModelsLoaded: string;
  };
  chat: {
    title: string;
    subtitle: string;
    clearThread: string;
    emptyTitle: string;
    emptyBody: string;
    copy: string;
    copied: string;
    stopRequest: string;
    preflightHeading: string;
    resolvedModel: string;
    estimatedCost: string;
    correlationId: string;
    statusProviderUnavailable: string;
    statusError: string;
    statusAborted: string;
  };
  models: {
    title: string;
    subtitle: string;
    filterAll: string;
    inputRate: string;
    outputRate: string;
    overheadRate: string;
    contextLabel: string;
    visionSupported: string;
    textOnly: string;
    selectActive: string;
    selectedActive: string;
    per1M: string;
    emptyState: string;
  };
  compare: {
    title: string;
    subtitle: string;
    modelALabel: string;
    modelBLabel: string;
    runCompare: string;
    distinctError: string;
    emptyPromptError: string;
    totalEstimate: string;
    candidateEstimate: string;
    providerUnavailableNote: string;
    emptyTitle: string;
    emptyBody: string;
  };
  wallet: {
    title: string;
    subtitle: string;
    availableBalance: string;
    reservedHold: string;
    monthlyCapTitle: string;
    monthlyCapPlaceholder: string;
    monthlyCapNone: string;
    saveCap: string;
    depositNoticeTitle: string;
    depositNoticeBody: string;
    transactionsTitle: string;
    emptyTransactions: string;
    filterAll: string;
    filterCredit: string;
    filterDebit: string;
    txTypes: Record<
      'TOPUP' | 'RESERVE_HOLD' | 'SETTLE_CHARGE' | 'RELEASE_HOLD' | 'RECONCILIATION_ADJUSTMENT',
      string
    >;
  };
  developer: {
    title: string;
    subtitle: string;
    createKeyHeading: string;
    keyNameLabel: string;
    keyNamePlaceholder: string;
    rateLimitLabel: string;
    spendCapLabel: string;
    createKeyButton: string;
    oneTimeSecretTitle: string;
    oneTimeSecretWarning: string;
    keysListTitle: string;
    emptyKeys: string;
    pauseKey: string;
    activateKey: string;
    revokeKey: string;
    spentOfCap: string;
    rpmUnit: string;
    statusLabels: Record<'ACTIVE' | 'PAUSED' | 'REVOKED', string>;
    usageSectionTitle: string;
    emptyUsage: string;
    curlHeading: string;
  };
  settings: {
    title: string;
    subtitle: string;
    profileSection: string;
    displayNameLabel: string;
    emailLabel: string;
    rolesLabel: string;
    languageSection: string;
    languageHint: string;
    aiLanguageNote: string;
    routingSection: string;
    maxTokensLabel: string;
    pwaSection: string;
    pwaPrivacyNote: string;
    installApp: string;
    installedLabel: string;
    iosInstallHint: string;
    logout: string;
  };
  offline: {
    title: string;
    detail: string;
  };
  voice: {
    sectionTitle: string;
    sectionSubtitle: string;
    currentTierLabel: string;
    includedAllowanceLabel: string;
    usedMinutesLabel: string;
    reservedMinutesLabel: string;
    remainingMinutesLabel: string;
    minutesUnit: string;
    hoursUnit: string;
    rollingWindowLabel: string;
    nextResetLabel: string;
    noActiveWindowUsage: string;
    maxSessionLabel: string;
    overageSectionTitle: string;
    overageRateLabel: string;
    overageWalletNote: string;
    overageDisabledNote: string;
    modelsSectionTitle: string;
    modelAllowed: string;
    modelRestricted: string;
    modelProviderReady: string;
    modelProviderUnconfigured: string;
    qualityLabels: Record<'ECONOMY' | 'STANDARD' | 'HIGH', string>;
    tierLabels: Record<'FREE' | 'BASIC_GO' | 'PLUS' | 'PRO', string>;
    preflightTitle: string;
    preflightModelLabel: string;
    preflightMinutesLabel: string;
    preflightAction: string;
    preflightIncludedSplit: string;
    preflightOverageSplit: string;
    preflightEstimatedCost: string;
    preflightWalletSufficient: string;
    preflightWalletInsufficient: string;
    preflightProviderBlocked: string;
    dashboardCardTitle: string;
    dashboardManageLink: string;
    adminTitle: string;
    adminSubtitle: string;
    adminIncludedMinutes: string;
    adminRollingHours: string;
    adminMaxSessionMinutes: string;
    adminOveragePrice: string;
    adminAllowPaidOverage: string;
    adminAllowedModels: string;
    adminSaveTier: string;
    adminSavedTier: string;
    settingsSubscriptionSection: string;
    settingsSubscriptionHint: string;
  };
  media: {
    sectionTitle: string;
    sectionSubtitle: string;
    imageQuotaTitle: string;
    videoQuotaTitle: string;
    remainingOfTotal: string;
    unitsUnit: string;
    usedUnitsLabel: string;
    reservedUnitsLabel: string;
    pendingReconciliationLabel: string;
    resetPeriodLabel: string;
    nextResetLabel: string;
    disabledForTier: string;
    enabledForTier: string;
    overageRateLabel: string;
    overageDisabled: string;
    engineReady: string;
    engineUnconfigured: string;
    preflightImageAction: string;
    preflightVideoAction: string;
    preflightIncludedReady: string;
    preflightRequiresOverage: string;
    preflightEngineBlocked: string;
    snapshotsTitle: string;
    snapshotsSubtitle: string;
    snapshotsEmpty: string;
    snapshotPurchaseAmount: string;
    adminTitle: string;
    adminSubtitle: string;
    adminImageSection: string;
    adminVideoSection: string;
    adminEnabledToggle: string;
    adminQuotaLimit: string;
    adminResetHours: string;
    adminOveragePrice: string;
    adminAllowOverage: string;
    adminSaveButton: string;
    adminSavedMessage: string;
  };
  codeStudio: {
    title: string;
    subtitle: string;
    tierLockedTitle: string;
    tierLockedBody: string;
    tierLockedCta: string;
    newWorkspace: string;
    createWorkspaceTitle: string;
    workspaceNamePlaceholder: string;
    templateNodeBugfix: string;
    templatePythonTest: string;
    templateBlank: string;
    createAction: string;
    deleteWorkspace: string;
    uploadFiles: string;
    exportBundle: string;
    sessionsQuota: string;
    runsQuota: string;
    workspacesQuota: string;
    tabFiles: string;
    tabSearch: string;
    tabMemory: string;
    tabGitHub: string;
    tabEditor: string;
    tabDiff: string;
    newFilePlaceholder: string;
    newFolderPlaceholder: string;
    saveFile: string;
    searchPlaceholder: string;
    searchAction: string;
    noSearchMatches: string;
    agentTitle: string;
    agentPromptPlaceholder: string;
    agentRunButton: string;
    agentQuickDiagnose: string;
    agentModelLabel: string;
    agentRootCause: string;
    agentAnalysis: string;
    agentProposedEdits: string;
    agentApproveApply: string;
    agentDiscardPatch: string;
    agentAlternativeStrategy: string;
    agentRecommendedCommands: string;
    agentNoEdits: string;
    researchTitle: string;
    researchPlaceholder: string;
    researchButton: string;
    researchCitations: string;
    researchUnavailable: string;
    terminalTitle: string;
    terminalCommandPlaceholder: string;
    terminalRun: string;
    terminalQuickTest: string;
    terminalQuickCheck: string;
    terminalQuickPython: string;
    terminalExitCode: string;
    terminalDiagnostics: string;
    terminalPassed: string;
    terminalFailed: string;
    memoryTechs: string;
    memoryDecisions: string;
    memoryTasks: string;
    memoryErrors: string;
    memoryRevisions: string;
    memoryRollback: string;
    memoryAddTaskPlaceholder: string;
    githubConnect: string;
    githubDisconnect: string;
    githubConnectedAs: string;
    githubNotConfigured: string;
    githubImportRepo: string;
    githubIssuesTab: string;
    githubBranchName: string;
    githubCommitMsg: string;
    githubCreatePrCheckbox: string;
    githubPushAction: string;
    githubMainProtectedNote: string;
    diffEmpty: string;
    adminTitle: string;
    adminSubtitle: string;
    adminEnabled: string;
    adminMaxWorkspaces: string;
    adminMaxRepoMb: string;
    adminSessionsPerDay: string;
    adminRunsPerDay: string;
    adminTimeoutSec: string;
    adminParallelTasks: string;
    adminPriority: string;
    adminWebResearch: string;
    adminGitHub: string;
    adminSaveButton: string;
    adminSavedMessage: string;
  };
}

export const TRANSLATIONS: Record<Locale, CopyDictionary> = {
  fa: {
    brandSubtitle: 'درگاه هوشمند چندمدلی',
    nav: {
      welcome: 'ورود',
      dashboard: 'داشبورد',
      chat: 'گفتگو',
      council: 'شورای مهندسی ۳ مدله',
      models: 'مدل‌ها',
      compare: 'مقایسه',
      wallet: 'کیف پول',
      labs: 'آزمایشگاه و قابلیت‌های آینده',
      'code-studio': 'استودیو کد',
      developer: 'مدیریت API',
      'iranian-hub': 'هاب هوش مصنوعی ایران',
      'smart-advisor': 'مشاور هوشمند و هزینه',
      ecosystem: 'اکوسیستم و نظرات شفاف',
      settings: 'پروفایل و تنظیمات',
      admin: 'مرکز کنترل مدیریت',
    },
    moreMenu: 'بیشتر',
    close: 'بستن',
    loading: 'در حال بارگذاری...',
    retry: 'تلاش مجدد',
    save: 'ذخیره تغییرات',
    saving: 'در حال ذخیره...',
    saved: 'ذخیره شد',
    cancel: 'انصراف',
    currencyUnit: 'تومان',
    sessionExpiredBanner: 'نشست شما منقضی یا نامعتبر شده است. لطفاً دوباره وارد شوید.',
    memoryStorageNoticeTitle: 'پایگاه داده PostgreSQL در این محیط متصل نیست',
    memoryStorageNoticeBody:
      'سرور API فعال است اما به دلیل نبود متغیر DATABASE_URL، ذخیره‌سازی موقت حافظه‌ای فعال است و ماندگاری دائمی PostgreSQL مسدود (BLOCKED) می‌باشد.',
    providerNotConnectedTitle: 'ارائه‌دهنده هوش مصنوعی هنوز متصل نشده است',
    providerNotConnectedBody:
      'درخواست شما توسط سرور اعتبارسنجی، مسیریابی و برآورد هزینه شد، اما هیچ آداپتور مدل بالادستی پیکربندی نشده و هیچ مبلغی از کیف پول کسر نگردید.',
    profiles: {
      ECONOMY: { label: 'اقتصادی', desc: 'سریع و کم‌هزینه برای پرسش‌های کوتاه' },
      BALANCED: { label: 'متعادل', desc: 'تعادل کیفیت، سرعت و هزینه' },
      QUALITY: { label: 'حداکثر کیفیت', desc: 'استدلال عمیق و نگارش تخصصی' },
    },
    welcome: {
      eyebrow: 'پلتفرم چندمدلی با شفافیت مالی و کنترل بودجه',
      headline: 'مسیریابی هوشمند مدل‌های هوش مصنوعی با دفترکل شفاف',
      subheadline:
        'حساب کاربری واقعی ایجاد کنید، موجودی و سقف هزینه کیف پول را مدیریت کنید، کلید API بسازید و هزینه پیش از اجرای درخواست‌ها را دقیق بررسی کنید.',
      signInTab: 'ورود به حساب',
      registerTab: 'ثبت‌نام جدید',
      emailLabel: 'نشانی ایمیل',
      passwordLabel: 'رمز عبور',
      passwordHint: 'حداقل ۱۰ کاراکتر (ذخیره‌سازی با هش scrypt روی سرور)',
      displayNameLabel: 'نام نمایشی',
      submitLogin: 'ورود امن',
      submitRegister: 'ایجاد حساب و کیف پول',
      validationEmail: 'لطفاً یک نشانی ایمیل معتبر وارد کنید.',
      validationPassword: 'رمز عبور باید حداقل ۱۰ کاراکتر باشد.',
      validationName: 'نام نمایشی باید حداقل ۲ کاراکتر باشد.',
      pillars: [
        {
          title: 'دفترکل دوطرفه با اعداد صحیح',
          detail: 'تمامی مبالغ به صورت عدد صحیح تومان (BigInt) بدون خطای اعشاری ثبت می‌شوند.',
        },
        {
          title: 'شفافیت کامل وضعیت ارائه‌دهنده',
          detail: 'هیچ پاسخ جعلی تولید نمی‌شود؛ نبود کلید ارائه‌دهنده به‌صورت دقیق گزارش می‌گردد.',
        },
        {
          title: 'پشتیبانی ۵ زبانه با RTL و LTR واقعی',
          detail: 'فارسی و عربی راست‌به‌چپ؛ انگلیسی، اسپانیایی و فرانسوی چپ‌به‌راست.',
        },
      ],
    },
    dashboard: {
      title: 'داشبورد اصلی',
      walletAvailable: 'موجودی در دسترس',
      walletReserved: 'مبلغ رزروشده',
      usageRequests: 'تعداد مصرف ثبت‌شده',
      usageTokens: 'مجموع توکن‌های ثبت‌شده',
      openWallet: 'مشاهده کیف پول',
      composerTitle: 'ارسال سریع به فضای گفتگو',
      quickAccess: 'دسترسی سریع',
      systemStatusTitle: 'وضعیت واقعی سامانه (از /api/v1/health)',
      storageLabel: 'ذخیره‌سازی',
      providerLabel: 'ارائه‌دهنده هوش مصنوعی',
      authoritativeDb: 'PostgreSQL رسمی',
      nonPersistentFallback: 'حافظه موقت (PostgreSQL متصل نیست)',
      providerUnconfigured: 'پیکربندی نشده (501)',
      providerConnected: 'متصل',
    },
    composer: {
      placeholder: 'پیام یا پرامپت خود را به زبان اصلی بنویسید...',
      comparePlaceholder: 'پرامپت واحد برای ارزیابی دو مدل...',
      estimatedWorstCase: 'برآورد سقف هزینه',
      inputTokens: 'توکن ورودی',
      maxOutputTokens: 'سقف خروجی',
      attachImage: 'پیوست تصویر',
      send: 'ارسال به سرور',
      stop: 'لغو درخواست',
      selectModel: 'مدل',
      noModelsLoaded: 'مدلی از سرور بارگذاری نشده است',
    },
    chat: {
      title: 'فضای گفتگوی هوش مصنوعی',
      subtitle: 'متصل به POST /api/v1/chat با کلید Idempotency-Key و برآورد هزینه سمت سرور',
      clearThread: 'پاک‌سازی نمای گفتگو',
      emptyTitle: 'آماده ارسال درخواست به سرور',
      emptyBody:
        'پرامپت شما مستقیماً به زبان اصلی به POST /api/v1/chat ارسال می‌شود. تا زمان اتصال ارائه‌دهنده بالادستی، برآورد هزینه واقعی و وضعیت 501 نمایش داده می‌شود.',
      copy: 'کپی',
      copied: 'کپی شد',
      stopRequest: 'لغو',
      preflightHeading: 'نتیجه واقعی پیش‌پردازش سرور',
      resolvedModel: 'مدل انتخاب‌شده',
      estimatedCost: 'حداکثر هزینه برآوردی',
      correlationId: 'شناسه رهگیری',
      statusProviderUnavailable: 'ارائه‌دهنده متصل نیست (HTTP 501)',
      statusError: 'خطای سرور',
      statusAborted: 'درخواست توسط کاربر لغو شد',
    },
    models: {
      title: 'انتخاب مدل و تعرفه واقعی سرور',
      subtitle: 'فهرست مدل‌ها و PricingVersion فعال به‌صورت مستقیم از GET /api/v1/models دریافت می‌شود.',
      filterAll: 'همه',
      inputRate: 'ورودی',
      outputRate: 'خروجی',
      overheadRate: 'سربار هر درخواست',
      contextLabel: 'پنجره متن',
      visionSupported: 'پشتیبانی تصویر',
      textOnly: 'فقط متن',
      selectActive: 'انتخاب مدل فعال',
      selectedActive: 'مدل فعال',
      per1M: 'تومان / ۱M توکن',
      emptyState: 'هیچ مدل فعالی از سرور بازگردانده نشد.',
    },
    compare: {
      title: 'مقایسه هم‌زمان دو مدل',
      subtitle: 'متصل به POST /api/v1/compare — ارزیابی اختیاری با برآورد هزینه هر دو مدل.',
      modelALabel: 'مدل اول',
      modelBLabel: 'مدل دوم',
      runCompare: 'ارسال مقایسه به سرور',
      distinctError: 'لطفاً دو مدل متفاوت انتخاب کنید.',
      emptyPromptError: 'لطفاً متن پرامپت مقایسه را وارد کنید.',
      totalEstimate: 'مجموع برآورد سقف هزینه',
      candidateEstimate: 'برآورد هزینه مدل',
      providerUnavailableNote:
        'هر دو مدل توسط سرور اعتبارسنجی و برآورد هزینه شدند، اما ارائه‌دهنده بالادستی متصل نیست (HTTP 501) و هیچ مبلغی کسر نشد.',
      emptyTitle: 'مقایسه اختیاری دو مدل',
      emptyBody: 'دو مدل متفاوت انتخاب کنید و پرامپت را ارسال کنید تا پیش‌پردازش و برآورد هزینه سمت سرور نمایش داده شود.',
    },
    wallet: {
      title: 'کیف پول و تاریخچه دفترکل',
      subtitle: 'داده واقعی از GET /api/v1/wallet و GET /api/v1/transactions',
      availableBalance: 'موجودی در دسترس',
      reservedHold: 'مبلغ رزرو (Hold)',
      monthlyCapTitle: 'سقف هزینه ماهانه (تومان)',
      monthlyCapPlaceholder: 'مثلاً 500000 (خالی = بدون سقف)',
      monthlyCapNone: 'بدون سقف تعیین‌شده',
      saveCap: 'ثبت سقف هزینه',
      depositNoticeTitle: 'درگاه پرداخت واقعی متصل نیست',
      depositNoticeBody:
        'واریز بانکی یا شارژ شبیه‌سازی‌شده در این مرحله عمداً غیرفعال است. هیچ تراکنش جعلی ثبت نمی‌شود.',
      transactionsTitle: 'تراکنش‌های دفترکل دوطرفه',
      emptyTransactions: 'هنوز هیچ تراکنش مالی در دفترکل این کیف پول ثبت نشده است.',
      filterAll: 'همه',
      filterCredit: 'واریز / آزادسازی',
      filterDebit: 'رزرو / تسویه',
      txTypes: {
        TOPUP: 'افزایش اعتبار',
        RESERVE_HOLD: 'رزرو موقت',
        SETTLE_CHARGE: 'تسویه مصرف',
        RELEASE_HOLD: 'آزادسازی رزرو',
        RECONCILIATION_ADJUSTMENT: 'تعدیل تطبیق',
      },
    },
    developer: {
      title: 'مدیریت کلیدهای API توسعه‌دهندگان',
      subtitle: 'متصل به /api/v1/api-keys و /api/v1/usage — ذخیره صرفاً هش امن کلید روی سرور',
      createKeyHeading: 'صدور کلید API جدید',
      keyNameLabel: 'نام کلید / پروژه',
      keyNamePlaceholder: 'مثلاً Automation Bot',
      rateLimitLabel: 'محدودیت نرخ (درخواست/دقیقه)',
      spendCapLabel: 'سقف هزینه کلید (تومان)',
      createKeyButton: 'ساخت کلید روی سرور',
      oneTimeSecretTitle: 'کلید مخفی شما (فقط همین یک بار نمایش داده می‌شود)',
      oneTimeSecretWarning:
        'این کلید فقط یک بار نمایش داده می‌شود و روی سرور صرفاً هش آن نگهداری می‌گردد. همین الان آن را در جای امن کپی کنید.',
      keysListTitle: 'کلیدهای ثبت‌شده شما',
      emptyKeys: 'هنوز کلید API نساخته‌اید.',
      pauseKey: 'توقف موقت',
      activateKey: 'فعال‌سازی',
      revokeKey: 'لغو دائمی',
      spentOfCap: 'مصرف از سقف',
      rpmUnit: 'RPM',
      statusLabels: { ACTIVE: 'فعال', PAUSED: 'متوقف', REVOKED: 'لغوشده' },
      usageSectionTitle: 'گزارش مصرف ثبت‌شده (/api/v1/usage)',
      emptyUsage: 'هنوز هیچ رکورد مصرفی ثبت نشده است.',
      curlHeading: 'نمونه فراخوانی API',
    },
    settings: {
      title: 'پروفایل و تنظیمات',
      subtitle: 'متصل به GET/PATCH /api/v1/users/me و POST /api/v1/auth/logout',
      profileSection: 'اطلاعات حساب کاربری',
      displayNameLabel: 'نام نمایشی',
      emailLabel: 'ایمیل حساب',
      rolesLabel: 'نقش‌های RBAC',
      languageSection: 'زبان رابط کاربری (۵ زبان مصوب)',
      languageHint: 'انتخاب زبان در پروفایل سرور و نشست مرورگر ذخیره می‌شود.',
      aiLanguageNote:
        'ترجمه رابط کاربری جدا از کیفیت پاسخ مدل هوش مصنوعی است؛ پرامپت به زبان اصلی ارسال می‌شود و کیفیت پاسخ ۵ زبان پس از اتصال ارائه‌دهنده ارزیابی خواهد شد.',
      routingSection: 'تنظیمات مسیریابی و سقف توکن',
      maxTokensLabel: 'سقف پیش‌فرض توکن خروجی',
      pwaSection: 'نصب وب‌اپلیکیشن (PWA) و حریم خصوصی آفلاین',
      pwaPrivacyNote:
        'مسیرهای /api/*، گفتگوها، کیف پول و نشست‌ها هرگز در Service Worker کش نمی‌شوند.',
      installApp: 'نصب TAVANA AI',
      installedLabel: 'در حالت نصب‌شده (Standalone) اجرا می‌شود',
      iosInstallHint: 'در Safari روی Share بزنید و Add to Home Screen را انتخاب کنید.',
      logout: 'خروج از حساب کاربری',
    },
    offline: {
      title: 'اتصال اینترنت قطع است',
      detail: 'درخواست‌های API نیازمند اتصال هستند؛ داده‌های خصوصی آفلاین کش نمی‌شوند.',
    },
    voice: {
      sectionTitle: 'سهمیه صوتی پلکانی و پنجره چرخشی ۲۴ ساعته',
      sectionSubtitle: 'محاسبه دقیق سهمیه صوتی بر اساس سطح اشتراک و پرداخت مصرف مازاد از همین کیف پول واحد',
      currentTierLabel: 'سطح اشتراک فعلی',
      includedAllowanceLabel: 'سهمیه پایه پنجره چرخشی',
      usedMinutesLabel: 'مصرف‌شده در پنجره فعال',
      reservedMinutesLabel: 'رزرو هم‌زمان فعال',
      remainingMinutesLabel: 'دقیقه باقی‌مانده',
      minutesUnit: 'دقیقه',
      hoursUnit: 'ساعت',
      rollingWindowLabel: 'بازه پنجره چرخشی',
      nextResetLabel: 'آزادسازی بعدی سهمیه',
      noActiveWindowUsage: 'کل سهمیه در دسترس است — مصرفی در پنجره فعال ثبت نشده',
      maxSessionLabel: 'حداکثر مدت هر نشست',
      overageSectionTitle: 'مصرف مازاد صوتی از کیف پول واحد',
      overageRateLabel: 'تعرفه هر دقیقه مازاد',
      overageWalletNote: 'پس از اتمام سهمیه اشتراک، مصرف مازاد به‌صورت اتمی از موجودی همین کیف پول و دفتر کل واحد تسویه می‌شود.',
      overageDisabledNote: 'مصرف مازاد پولی برای این سطح اشتراک غیرفعال است.',
      modelsSectionTitle: 'دسترسی مدل‌های صوتی بر اساس سطح اشتراک',
      modelAllowed: 'مجاز در اشتراک شما',
      modelRestricted: 'نیازمند ارتقای اشتراک',
      modelProviderReady: 'آداپتور تأییدشده',
      modelProviderUnconfigured: 'ارائه‌دهنده متصل نیست',
      qualityLabels: {
        ECONOMY: 'اقتصادی',
        STANDARD: 'استاندارد',
        HIGH: 'کیفیت بالا',
      },
      tierLabels: {
        FREE: 'رایگان (FREE)',
        BASIC_GO: 'پایه (BASIC / GO)',
        PLUS: 'پلاس (PLUS)',
        PRO: 'حرفه‌ای (PRO)',
      },
      preflightTitle: 'برآورد پیش‌ازاجرای نشست صوتی',
      preflightModelLabel: 'مدل صوتی',
      preflightMinutesLabel: 'مدت درخواستی (دقیقه)',
      preflightAction: 'محاسبه سهمیه و هزینه مازاد',
      preflightIncludedSplit: 'از سهمیه اشتراک',
      preflightOverageSplit: 'مصرف مازاد کیف پول',
      preflightEstimatedCost: 'برآورد هزینه مازاد',
      preflightWalletSufficient: 'موجودی کیف پول کافی است',
      preflightWalletInsufficient: 'موجودی کیف پول برای بخش مازاد کافی نیست',
      preflightProviderBlocked: 'ارائه‌دهنده صوتی تأییدشده هنوز متصل نیست (درخواست واقعی HTTP 501 برمی‌گرداند و کسر انجام نمی‌شود).',
      dashboardCardTitle: 'سهمیه صوتی چرخشی',
      dashboardManageLink: 'جزئیات سهمیه',
      adminTitle: 'مدیریت سیاست‌های سهمیه صوتی (ادمین)',
      adminSubtitle: 'پیکربندی سهمیه، پنجره چرخشی، سقف نشست، دسترسی مدل‌ها و تعرفه مازاد بدون مقادیر ثابت',
      adminIncludedMinutes: 'سهمیه پایه (دقیقه)',
      adminRollingHours: 'پنجره چرخشی (ساعت)',
      adminMaxSessionMinutes: 'حداکثر هر نشست (دقیقه)',
      adminOveragePrice: 'تعرفه مازاد (تومان/دقیقه)',
      adminAllowPaidOverage: 'اجازه مصرف مازاد از کیف پول',
      adminAllowedModels: 'مدل‌های صوتی مجاز',
      adminSaveTier: 'ذخیره سیاست این سطح',
      adminSavedTier: 'سیاست سطح اشتراک با موفقیت ذخیره شد',
      settingsSubscriptionSection: 'اشتراک و دسترسی صوتی حساب',
      settingsSubscriptionHint: 'سهمیه‌ها و دسترسی مدل‌های صوتی از سیاست سرور خوانده می‌شوند و توسط مدیر سیستم قابل تنظیم هستند.',
    },
    media: {
      sectionTitle: 'سهمیه مستقل تولید تصویر و ویدیو',
      sectionSubtitle: 'سهمیه تصویر و ویدیو کاملاً مستقل از یکدیگر و مستقل از بازه صوتی محاسبه می‌شوند؛ خطای تولید سهمیه مصرف نمی‌کند.',
      imageQuotaTitle: 'تولید تصویر',
      videoQuotaTitle: 'تولید ویدیو',
      remainingOfTotal: 'باقی‌مانده از سقف',
      unitsUnit: 'تولید',
      usedUnitsLabel: 'مصرف‌شده موفق',
      reservedUnitsLabel: 'در حال اجرا',
      pendingReconciliationLabel: 'نیازمند تطبیق',
      resetPeriodLabel: 'دوره بازنشانی مستقل',
      nextResetLabel: 'بازنشانی بعدی',
      disabledForTier: 'در سطح اشتراک فعلی غیرفعال است',
      enabledForTier: 'فعال در اشتراک فعلی',
      overageRateLabel: 'تعرفه هر تولید مازاد (کیف پول واحد)',
      overageDisabled: 'تولید مازاد پولی برای این سطح غیرفعال است',
      engineReady: 'موتور تولید تأییدشده متصل است',
      engineUnconfigured: 'موتور تولید متصل نیست (تولید ساختگی غیرفعال)',
      preflightImageAction: 'برآورد تولید تصویر',
      preflightVideoAction: 'برآورد تولید ویدیو',
      preflightIncludedReady: 'از سهمیه اشتراک کسر می‌شود (هزینه کیف پول: ۰)',
      preflightRequiresOverage: 'نیازمند کسر از موجودی کیف پول واحد',
      preflightEngineBlocked: 'هیچ موتور تولید واقعی و تأییدشده‌ای متصل نیست؛ درخواست واقعی HTTP 501 برمی‌گرداند و سهمیه یا موجودی کسر نمی‌شود.',
      snapshotsTitle: 'تاریخچه اشتراک و اسنپ‌شات سهمیه‌ها',
      snapshotsSubtitle: 'ثبت تغییرناپذیر تمام ارتقاها، خریدها و سهمیه‌های فعال در لحظه تغییر اشتراک',
      snapshotsEmpty: 'تاریخچه تغییر اشتراکی ثبت نشده است.',
      snapshotPurchaseAmount: 'مبلغ ثبت‌شده',
      adminTitle: 'مدیریت سیاست‌های سهمیه تصویر و ویدیو (ادمین)',
      adminSubtitle: 'پیکربندی مستقل سهمیه، دوره بازنشانی، فعال‌سازی و تعرفه مازاد تصویر و ویدیو برای هر سطح اشتراک',
      adminImageSection: 'سهمیه مستقل تصویر',
      adminVideoSection: 'سهمیه مستقل ویدیو',
      adminEnabledToggle: 'فعال‌سازی در این سطح',
      adminQuotaLimit: 'تعداد تولید موفق مجاز',
      adminResetHours: 'دوره بازنشانی (ساعت)',
      adminOveragePrice: 'تعرفه مازاد (تومان/تولید)',
      adminAllowOverage: 'اجازه خرید مازاد از کیف پول',
      adminSaveButton: 'ذخیره سیاست تصویر و ویدیو',
      adminSavedMessage: 'سیاست تصویر و ویدیو برای این سطح ذخیره شد',
    },
    codeStudio: {
      title: 'استودیو کد AIinALL',
      subtitle: 'ویرایشگر کد، دستیار هوشمند مهندسی نرم‌افزار، اجرای ایزوله تست و اتصال کنترل‌شده به GitHub',
      tierLockedTitle: 'استودیو کد برای سطوح PLUS و PRO فعال است',
      tierLockedBody: 'سطح فعلی اشتراک شما دسترسی Code Studio ندارد. برای فعال‌سازی به PLUS یا PRO ارتقا دهید یا از بخش تنظیمات مدیر، سیاست این سطح را تغییر دهید.',
      tierLockedCta: 'باز کردن تنظیمات اشتراک',
      newWorkspace: 'پروژه جدید',
      createWorkspaceTitle: 'ایجاد فضای کاری جدید',
      workspaceNamePlaceholder: 'نام پروژه (مثلاً invoice-service)',
      templateNodeBugfix: 'نمونه واقعی Node.js (باگ فاکتور + تست)',
      templatePythonTest: 'نمونه واقعی Python (سهمیه + unittest)',
      templateBlank: 'پروژه خالی',
      createAction: 'ساخت فضای کاری',
      deleteWorkspace: 'حذف پروژه',
      uploadFiles: 'بارگذاری فایل',
      exportBundle: 'خروجی پروژه (JSON)',
      sessionsQuota: 'جلسات Agent امروز',
      runsQuota: 'اجراهای Sandbox امروز',
      workspacesQuota: 'پروژه‌ها',
      tabFiles: 'فایل‌ها',
      tabSearch: 'جست‌وجو',
      tabMemory: 'حافظه پروژه',
      tabGitHub: 'GitHub',
      tabEditor: 'ویرایشگر کد',
      tabDiff: 'تغییرات (Diff)',
      newFilePlaceholder: 'مسیر فایل جدید (مثلاً src/utils.mjs)',
      newFolderPlaceholder: 'مسیر پوشه جدید',
      saveFile: 'ذخیره فایل',
      searchPlaceholder: 'جست‌وجو در محتوای فایل‌ها...',
      searchAction: 'جست‌وجو',
      noSearchMatches: 'موردی یافت نشد.',
      agentTitle: 'دستیار مهندسی کد (AI Coding Agent)',
      agentPromptPlaceholder: 'مشکل، باگ یا تغییر درخواستی خود را بنویسید...',
      agentRunButton: 'تحلیل و پیشنهاد اصلاح',
      agentQuickDiagnose: 'تشخیص باگ و اصلاح تست',
      agentModelLabel: 'مدل متصل کدنویسی',
      agentRootCause: 'علت ریشه‌ای تشخیص داده‌شده',
      agentAnalysis: 'تحلیل فنی',
      agentProposedEdits: 'تغییرات پیشنهادی (نیازمند تأیید شما)',
      agentApproveApply: 'تأیید و اعمال تغییرات',
      agentDiscardPatch: 'رد پیشنهاد',
      agentAlternativeStrategy: 'استراتژی جایگزین در صورت ادامه خطا',
      agentRecommendedCommands: 'دستورهای پیشنهادی تست',
      agentNoEdits: 'تغییر فایلی پیشنهاد نشد.',
      researchTitle: 'جست‌وجوی مستندات فنی (زنده)',
      researchPlaceholder: 'جست‌وجوی خطا، نسخه کتابخانه یا مستند رسمی...',
      researchButton: 'جست‌وجوی مستندات',
      researchCitations: 'منابع و استنادهای رسمی',
      researchUnavailable: 'سرویس جست‌وجوی وب متصل نیست.',
      terminalTitle: 'ترمینال Sandbox و نتیجه تست‌ها',
      terminalCommandPlaceholder: 'دستور مجاز (مثلاً node --test یا node --check src/invoice.mjs)',
      terminalRun: 'اجرا',
      terminalQuickTest: 'اجرای تست (node --test)',
      terminalQuickCheck: 'بررسی نحو (node --check)',
      terminalQuickPython: 'تست پایتون (unittest)',
      terminalExitCode: 'کد خروج',
      terminalDiagnostics: 'خطاها و هشدارها',
      terminalPassed: 'موفق',
      terminalFailed: 'ناموفق',
      memoryTechs: 'فناوری‌های شناسایی‌شده',
      memoryDecisions: 'تصمیم‌های فنی',
      memoryTasks: 'کارهای جاری',
      memoryErrors: 'تاریخچه خطاها و تحلیل‌ها',
      memoryRevisions: 'تاریخچه تغییرات و بازگشت',
      memoryRollback: 'بازگشت به قبل',
      memoryAddTaskPlaceholder: 'افزودن کار جدید به حافظه پروژه...',
      githubConnect: 'اتصال با مجوز به GitHub',
      githubDisconnect: 'قطع اتصال GitHub',
      githubConnectedAs: 'متصل به حساب',
      githubNotConfigured: 'اعتبارنامه GitHub OAuth روی سرور پیکربندی نشده است.',
      githubImportRepo: 'وارد کردن مخزن',
      githubIssuesTab: 'Issueها و Pull Requestها',
      githubBranchName: 'نام شاخه کاری (مجزا از main)',
      githubCommitMsg: 'پیام Commit',
      githubCreatePrCheckbox: 'پس از Commit، درخواست Pull Request با تأیید صریح من ایجاد شود',
      githubPushAction: 'ارسال به شاخه کاری',
      githubMainProtectedNote: 'نوشتن مستقیم روی main/master مسدود است.',
      diffEmpty: 'هنوز تغییر پیشنهادی یا Diff فعالی برای نمایش وجود ندارد.',
      adminTitle: 'سیاست سطوح Code Studio (مدیر)',
      adminSubtitle: 'پیکربندی ظرفیت فضای کاری، سهمیه روزانه Agent و Sandbox، زمان اجرا و مدل‌های مجاز برای هر سطح اشتراک',
      adminEnabled: 'فعال‌سازی Code Studio',
      adminMaxWorkspaces: 'حداکثر پروژه',
      adminMaxRepoMb: 'حداکثر حجم مخزن (MB)',
      adminSessionsPerDay: 'جلسه Agent در ۲۴ ساعت',
      adminRunsPerDay: 'اجرای Sandbox در ۲۴ ساعت',
      adminTimeoutSec: 'مهلت اجرا (ثانیه)',
      adminParallelTasks: 'کارهای هم‌زمان',
      adminPriority: 'اولویت پردازش',
      adminWebResearch: 'جست‌وجوی مستندات وب',
      adminGitHub: 'اتصال GitHub',
      adminSaveButton: 'ذخیره سیاست Code Studio',
      adminSavedMessage: 'سیاست Code Studio ذخیره شد',
    },
  },

  ar: {
    brandSubtitle: 'بوابة ذكاء اصطناعي متعددة النماذج',
    nav: {
      welcome: 'تسجيل الدخول',
      dashboard: 'لوحة التحكم',
      chat: 'المحادثة',
      council: 'مجلس الهندسة الثلاثي',
      models: 'النماذج',
      compare: 'المقارنة',
      wallet: 'المحفظة',
      labs: 'مختبر الميزات المستقبلية',
      'code-studio': 'استوديو الكود',
      developer: 'إدارة API',
      'iranian-hub': 'مركز الذكاء الإيراني',
      'smart-advisor': 'المستشار الذكي والتكلفة',
      ecosystem: 'النظام البيئي والمراجعات',
      settings: 'الملف والإعدادات',
      admin: 'مركز التحكم الإداري',
    },
    moreMenu: 'المزيد',
    close: 'إغلاق',
    loading: 'جارٍ التحميل...',
    retry: 'إعادة المحاولة',
    save: 'حفظ التغييرات',
    saving: 'جارٍ الحفظ...',
    saved: 'تم الحفظ',
    cancel: 'إلغاء',
    currencyUnit: 'تومان',
    sessionExpiredBanner: 'انتهت صلاحية جلستك أو أصبحت غير صالحة. يرجى تسجيل الدخول مجدداً.',
    memoryStorageNoticeTitle: 'قاعدة بيانات PostgreSQL غير متصلة في هذه البيئة',
    memoryStorageNoticeBody:
      'خادم API يعمل حالياً بذاكرة مؤقتة لعدم توفر DATABASE_URL؛ تكامل PostgreSQL الدائم محجوب (BLOCKED) حتى توفير الخادم.',
    providerNotConnectedTitle: 'مزود الذكاء الاصطناعي غير متصل بعد',
    providerNotConnectedBody:
      'تم التحقق من طلبك وتوجيهه وتقدير تكلفته على الخادم، لكن لا يوجد مزود نماذج مهيأ ولم يتم خصم أي مبلغ من المحفظة.',
    profiles: {
      ECONOMY: { label: 'اقتصادي', desc: 'سريع ومنخفض التكلفة للأسئلة القصيرة' },
      BALANCED: { label: 'متوازن', desc: 'توازن بين الجودة والسرعة والتكلفة' },
      QUALITY: { label: 'أعلى جودة', desc: 'استدلال عميق وكتابة متخصصة' },
    },
    welcome: {
      eyebrow: 'منصة متعددة النماذج بشفافية مالية كاملة',
      headline: 'توجيه ذكي لنماذج الذكاء الاصطناعي مع تحكم دقيق بالميزانية',
      subheadline:
        'أنشئ حساباً حقيقياً، وأدر رصيد المحفظة وسقف الإنفاق، وأصدر مفاتيح API، وتحقق من التكلفة التقديرية قبل تنفيذ الطلب.',
      signInTab: 'تسجيل الدخول',
      registerTab: 'إنشاء حساب',
      emailLabel: 'البريد الإلكتروني',
      passwordLabel: 'كلمة المرور',
      passwordHint: '10 أحرف على الأقل (مشفرة عبر scrypt على الخادم)',
      displayNameLabel: 'الاسم الظاهر',
      submitLogin: 'دخول آمن',
      submitRegister: 'إنشاء الحساب والمحفظة',
      validationEmail: 'يرجى إدخال بريد إلكتروني صحيح.',
      validationPassword: 'يجب أن تتكون كلمة المرور من 10 أحرف على الأقل.',
      validationName: 'يجب أن يتكون الاسم من حرفين على الأقل.',
      pillars: [
        {
          title: 'دفتر أستاذ مزدوج بأعداد صحيحة',
          detail: 'تُحسب جميع المبالغ بأعداد صحيحة (BigInt) دون أخطاء الفاصلة العائمة.',
        },
        {
          title: 'شفافية تامة لحالة المزود',
          detail: 'لا توجد ردود ذكاء اصطناعي وهمية؛ غياب المزود يُبلغ عنه صراحة.',
        },
        {
          title: 'دعم 5 لغات مع RTL وLTR أصيل',
          detail: 'الفارسية والعربية من اليمين لليسار؛ الإنجليزية والإسبانية والفرنسية من اليسار لليمين.',
        },
      ],
    },
    dashboard: {
      title: 'لوحة التحكم الرئيسية',
      walletAvailable: 'الرصيد المتاح',
      walletReserved: 'المبلغ المحجوز',
      usageRequests: 'سجلات الاستخدام',
      usageTokens: 'إجمالي الرموز المسجلة',
      openWallet: 'فتح المحفظة',
      composerTitle: 'إرسال سريع إلى المحادثة',
      quickAccess: 'وصول سريع',
      systemStatusTitle: 'حالة النظام الحقيقية (/api/v1/health)',
      storageLabel: 'التخزين',
      providerLabel: 'مزود الذكاء الاصطناعي',
      authoritativeDb: 'PostgreSQL رسمي',
      nonPersistentFallback: 'ذاكرة مؤقتة (PostgreSQL غير متصل)',
      providerUnconfigured: 'غير مهيأ (501)',
      providerConnected: 'متصل',
    },
    composer: {
      placeholder: 'اكتب رسالتك أو طلبك بلغتك الأصلية...',
      comparePlaceholder: 'اكتب طلباً واحداً لمقارنة نموذجين...',
      estimatedWorstCase: 'الحد الأقصى التقديري للتكلفة',
      inputTokens: 'رموز الإدخال',
      maxOutputTokens: 'حد الإخراج',
      attachImage: 'إرفاق صورة',
      send: 'إرسال للخادم',
      stop: 'إلغاء الطلب',
      selectModel: 'النموذج',
      noModelsLoaded: 'لم يتم تحميل أي نماذج من الخادم',
    },
    chat: {
      title: 'مساحة محادثة الذكاء الاصطناعي',
      subtitle: 'متصلة بـ POST /api/v1/chat مع Idempotency-Key وتقدير التكلفة على الخادم',
      clearThread: 'مسح العرض',
      emptyTitle: 'جاهز لإرسال الطلب إلى الخادم',
      emptyBody:
        'يُرسل طلبك بلغته الأصلية مباشرة إلى POST /api/v1/chat. إلى حين ربط مزود فعلي، يعرض الخادم التقدير الحقيقي للتكلفة وحالة 501.',
      copy: 'نسخ',
      copied: 'تم النسخ',
      stopRequest: 'إيقاف',
      preflightHeading: 'نتيجة الفحص المسبق من الخادم',
      resolvedModel: 'النموذج المحدد',
      estimatedCost: 'الحد الأقصى التقديري',
      correlationId: 'معرف التتبع',
      statusProviderUnavailable: 'المزود غير متصل (HTTP 501)',
      statusError: 'خطأ في الخادم',
      statusAborted: 'تم إلغاء الطلب بواسطة المستخدم',
    },
    models: {
      title: 'اختيار النماذج والتسعير الحقيقي',
      subtitle: 'تُجلب النماذج وإصدارات التسعير النشطة مباشرة من GET /api/v1/models.',
      filterAll: 'الكل',
      inputRate: 'الإدخال',
      outputRate: 'الإخراج',
      overheadRate: 'تكلفة ثابتة للطلب',
      contextLabel: 'سعة السياق',
      visionSupported: 'يدعم الصور',
      textOnly: 'نص فقط',
      selectActive: 'اختيار كنموذج نشط',
      selectedActive: 'النموذج النشط',
      per1M: 'تومان / 1M رمز',
      emptyState: 'لم يُرجع الخادم أي نماذج نشطة.',
    },
    compare: {
      title: 'مقارنة نموذجين جنباً إلى جنب',
      subtitle: 'متصل بـ POST /api/v1/compare لتقدير تكلفة نموذجين مختلفين قبل التنفيذ.',
      modelALabel: 'النموذج الأول',
      modelBLabel: 'النموذج الثاني',
      runCompare: 'إرسال طلب المقارنة',
      distinctError: 'يرجى اختيار نموذجين مختلفين.',
      emptyPromptError: 'يرجى إدخال نص الطلب للمقارنة.',
      totalEstimate: 'إجمالي الحد الأقصى التقديري',
      candidateEstimate: 'التكلفة التقديرية للنموذج',
      providerUnavailableNote:
        'تم التحقق من النموذجين وتقدير التكلفة على الخادم، لكن مزود الذكاء الاصطناعي غير متصل (HTTP 501) ولم يُخصم أي رصيد.',
      emptyTitle: 'مقارنة اختيارية بين نموذجين',
      emptyBody: 'اختر نموذجين مختلفين وأرسل طلباً واحداً لفحص التقدير المسبق من الخادم.',
    },
    wallet: {
      title: 'المحفظة وسجل دفتر الأستاذ',
      subtitle: 'بيانات حقيقية من GET /api/v1/wallet و GET /api/v1/transactions',
      availableBalance: 'الرصيد المتاح',
      reservedHold: 'الرصيد المحجوز',
      monthlyCapTitle: 'حد الإنفاق الشهري (تومان)',
      monthlyCapPlaceholder: 'مثال: 500000 (فارغ = بلا حد)',
      monthlyCapNone: 'لا يوجد حد محدد',
      saveCap: 'حفظ حد الإنفاق',
      depositNoticeTitle: 'بوابة الدفع الحقيقية غير متصلة',
      depositNoticeBody:
        'لا توجد عمليات إيداع أو شحن وهمية في هذه المرحلة. لن تُسجّل أي معاملات مالية مصطنعة.',
      transactionsTitle: 'سجل معاملات دفتر الأستاذ المزدوج',
      emptyTransactions: 'لا توجد معاملات مالية مسجلة في محفظتك حتى الآن.',
      filterAll: 'الكل',
      filterCredit: 'إيداع / تحرير',
      filterDebit: 'حجز / تسوية',
      txTypes: {
        TOPUP: 'شحن رصيد',
        RESERVE_HOLD: 'حجز مؤقت',
        SETTLE_CHARGE: 'تسوية استخدام',
        RELEASE_HOLD: 'تحرير حجز',
        RECONCILIATION_ADJUSTMENT: 'تسوية مطابقة',
      },
    },
    developer: {
      title: 'إدارة مفاتيح API للمطورين',
      subtitle: 'متصل بـ /api/v1/api-keys و /api/v1/usage مع تخزين مشفر للمفاتيح على الخادم',
      createKeyHeading: 'إنشاء مفتاح API جديد',
      keyNameLabel: 'اسم المفتاح / المشروع',
      keyNamePlaceholder: 'مثال: Automation Bot',
      rateLimitLabel: 'حد المعدل (طلب/دقيقة)',
      spendCapLabel: 'سقف إنفاق المفتاح (تومان)',
      createKeyButton: 'إصدار المفتاح على الخادم',
      oneTimeSecretTitle: 'مفتاحك السري (يُعرض مرة واحدة فقط)',
      oneTimeSecretWarning:
        'يُعرض هذا المفتاح مرة واحدة فقط ويُحفظ على الخادم بشكل مشفر (HMAC-SHA256). احفظه في مكان آمن الآن.',
      keysListTitle: 'مفاتيحك المسجلة',
      emptyKeys: 'لم تقم بإنشاء أي مفتاح API بعد.',
      pauseKey: 'إيقاف مؤقت',
      activateKey: 'تفعيل',
      revokeKey: 'إلغاء نهائي',
      spentOfCap: 'المصروف من السقف',
      rpmUnit: 'طلب/د',
      statusLabels: { ACTIVE: 'نشط', PAUSED: 'متوقف', REVOKED: 'ملغى' },
      usageSectionTitle: 'سجل الاستخدام (/api/v1/usage)',
      emptyUsage: 'لا توجد سجلات استخدام حتى الآن.',
      curlHeading: 'نموذج استدعاء API',
    },
    settings: {
      title: 'الملف الشخصي والإعدادات',
      subtitle: 'متصل بـ GET/PATCH /api/v1/users/me و POST /api/v1/auth/logout',
      profileSection: 'بيانات الحساب',
      displayNameLabel: 'الاسم الظاهر',
      emailLabel: 'البريد الإلكتروني',
      rolesLabel: 'أدوار الصلاحيات (RBAC)',
      languageSection: 'لغة الواجهة (5 لغات معتمدة)',
      languageHint: 'يُحفظ اختيار اللغة في ملفك على الخادم وجلسة المتصفح.',
      aiLanguageNote:
        'تعريب الواجهة منفصل عن جودة إجابات نماذج الذكاء الاصطناعي؛ تُرسل الطلبات بلغتها الأصلية ويتم التحقق من جودة اللغات الخمس عند ربط المزود.',
      routingSection: 'إعدادات التوجيه وحد الرموز',
      maxTokensLabel: 'الحد الافتراضي لرموز الإخراج',
      pwaSection: 'تثبيت تطبيق الويب (PWA) وخصوصية عدم الاتصال',
      pwaPrivacyNote:
        'لا يتم تخزين /api/* أو المحادثات أو المحفظة أو رموز الجلسة في Service Worker أبداً.',
      installApp: 'تثبيت TAVANA AI',
      installedLabel: 'يعمل التطبيق في وضع التثبيت المستقل',
      iosInstallHint: 'في Safari اضغط Share ثم اختر Add to Home Screen.',
      logout: 'تسجيل الخروج',
    },
    offline: {
      title: 'أنت غير متصل بالإنترنت',
      detail: 'تتطلب طلبات API اتصالاً نشطاً؛ البيانات الخاصة لا تُخزّن مؤقتاً أبداً.',
    },
    voice: {
      sectionTitle: 'حصص الصوت المتدرجة ونافذة 24 ساعة المتحركة',
      sectionSubtitle: 'احتساب دقيق لدقائق الصوت حسب خطة الاشتراك ودفع الاستخدام الإضافي عبر نفس المحفظة الموحدة',
      currentTierLabel: 'فئة الاشتراك الحالية',
      includedAllowanceLabel: 'الحصة المضمنة في النافذة',
      usedMinutesLabel: 'المستخدم في النافذة النشطة',
      reservedMinutesLabel: 'المحجوز حالياً',
      remainingMinutesLabel: 'الدقائق المتبقية',
      minutesUnit: 'دقيقة',
      hoursUnit: 'ساعة',
      rollingWindowLabel: 'مدة النافذة المتحركة',
      nextResetLabel: 'إعادة التجديد القادمة',
      noActiveWindowUsage: 'الحصة كاملة متاحة — لا يوجد استخدام نشط في النافذة',
      maxSessionLabel: 'الحد الأقصى للجلسة',
      overageSectionTitle: 'الاستخدام الصوتي الإضافي عبر المحفظة الموحدة',
      overageRateLabel: 'سعر الدقيقة الإضافية',
      overageWalletNote: 'بعد استهلاك الحصة المضمنة، يُخصم الاستخدام الإضافي ذرياً من رصيد نفس المحفظة ودفتر الأستاذ الموحد.',
      overageDisabledNote: 'الاستخدام الإضافي المدفوع معطل لهذه الفئة.',
      modelsSectionTitle: 'سياسة الوصول لنماذج الصوت حسب الفئة',
      modelAllowed: 'متاح لفئتك',
      modelRestricted: 'يتطلب ترقية الفئة',
      modelProviderReady: 'مزود مهيأ ومعتمد',
      modelProviderUnconfigured: 'المزود غير متصل',
      qualityLabels: {
        ECONOMY: 'اقتصادي',
        STANDARD: 'قياسي',
        HIGH: 'جودة عالية',
      },
      tierLabels: {
        FREE: 'مجاني (FREE)',
        BASIC_GO: 'أساسي (BASIC / GO)',
        PLUS: 'بلس (PLUS)',
        PRO: 'احترافي (PRO)',
      },
      preflightTitle: 'تقدير جلسة الصوت قبل البدء',
      preflightModelLabel: 'نموذج الصوت',
      preflightMinutesLabel: 'المدة المطلوبة (بالدقائق)',
      preflightAction: 'حساب الحصة والتكلفة الإضافية',
      preflightIncludedSplit: 'من الحصة المضمنة',
      preflightOverageSplit: 'استخدام إضافي من المحفظة',
      preflightEstimatedCost: 'التكلفة الإضافية التقديرية',
      preflightWalletSufficient: 'رصيد المحفظة كافٍ',
      preflightWalletInsufficient: 'رصيد المحفظة غير كافٍ للجزء الإضافي',
      preflightProviderBlocked: 'لا يوجد مزود صوتي معتمد متصل حالياً (يعيد الخادم HTTP 501 دون أي خصم).',
      dashboardCardTitle: 'حصة الصوت المتحركة',
      dashboardManageLink: 'تفاصيل الحصة',
      adminTitle: 'إدارة سياسات حصص الصوت (المسؤول)',
      adminSubtitle: 'تعديل الحصص، مدة النافذة المتحركة، الحد الأقصى للجلسة، النماذج المسموحة وسعر الدقيقة الإضافية',
      adminIncludedMinutes: 'الحصة المضمنة (دقيقة)',
      adminRollingHours: 'النافذة المتحركة (ساعة)',
      adminMaxSessionMinutes: 'حد الجلسة (دقيقة)',
      adminOveragePrice: 'سعر الدقيقة الإضافية (تومان)',
      adminAllowPaidOverage: 'السماح بالاستخدام الإضافي من المحفظة',
      adminAllowedModels: 'نماذج الصوت المسموحة',
      adminSaveTier: 'حفظ سياسة الفئة',
      adminSavedTier: 'تم حفظ سياسة فئة الاشتراك',
      settingsSubscriptionSection: 'فئة الاشتراك وحصص الصوت',
      settingsSubscriptionHint: 'تُدار حصص الصوت وصلاحيات النماذج ديناميكياً من الخادم وقابلة للتعديل من قبل المسؤولين.',
    },
    media: {
      sectionTitle: 'حصص توليد الصور والفيديو المستقلة',
      sectionSubtitle: 'تُحتسب حصص الصور والفيديو بشكل مستقل تماماً عن بعضها وعن نافذة الصوت؛ الطلبات الفاشلة لا تستهلك الحصة.',
      imageQuotaTitle: 'توليد الصور',
      videoQuotaTitle: 'توليد الفيديو',
      remainingOfTotal: 'المتبقي من الحد',
      unitsUnit: 'عملية',
      usedUnitsLabel: 'الناجحة المستخدمة',
      reservedUnitsLabel: 'قيد التنفيذ',
      pendingReconciliationLabel: 'بانتظار المطابقة',
      resetPeriodLabel: 'فترة التجديد المستقلة',
      nextResetLabel: 'التجديد القادم',
      disabledForTier: 'معطل في الفئة الحالية حتى تهيئة المسؤول',
      enabledForTier: 'مفعل في الفئة الحالية',
      overageRateLabel: 'سعر التوليد الإضافي (المحفظة الموحدة)',
      overageDisabled: 'التوليد الإضافي المدفوع معطل لهذه الفئة',
      engineReady: 'محرك التوليد المعتمد متصل',
      engineUnconfigured: 'محرك التوليد غير متصل (لا يوجد توليد وهمي)',
      preflightImageAction: 'فحص توليد صورة',
      preflightVideoAction: 'فحص توليد فيديو',
      preflightIncludedReady: 'يُستخدم من الحصة المضمنة (تكلفة المحفظة: 0)',
      preflightRequiresOverage: 'يتطلب خصماً من رصيد المحفظة الموحدة',
      preflightEngineBlocked: 'لا يوجد محرك توليد معتمد متصل حالياً؛ يعيد الطلب الفعلي HTTP 501 دون استهلاك الحصة أو الرصيد.',
      snapshotsTitle: 'سجل الاشتراكات ولقطات الاستحقاقات',
      snapshotsSubtitle: 'سجل دائم لكل عمليات شراء أو تغيير الاشتراك مع لقطة الحصص المطبقة وقتها',
      snapshotsEmpty: 'لا توجد لقطات سجل اشتراك بعد.',
      snapshotPurchaseAmount: 'المبلغ المسجل',
      adminTitle: 'إدارة سياسات حصص الصور والفيديو (المسؤول)',
      adminSubtitle: 'ضبط مستقل لحصص الصور والفيديو وفترات التجديد والتفعيل وسعر الاستخدام الإضافي لكل فئة',
      adminImageSection: 'حصة الصور المستقلة',
      adminVideoSection: 'حصة الفيديو المستقلة',
      adminEnabledToggle: 'تفعيل في هذه الفئة',
      adminQuotaLimit: 'عدد العمليات الناجحة المسموحة',
      adminResetHours: 'فترة التجديد (ساعة)',
      adminOveragePrice: 'سعر الإضافي (تومان/عملية)',
      adminAllowOverage: 'السماح بالشراء الإضافي عبر المحفظة',
      adminSaveButton: 'حفظ سياسة الصور والفيديو',
      adminSavedMessage: 'تم حفظ سياسة الصور والفيديو للفئة',
    },
    codeStudio: {
      title: 'استوديو الكود AIinALL',
      subtitle: 'محرر أكواد احترافي، وكيل هندسة برمجيات ذكي، بيئة اختبار معزولة وربط آمن مع GitHub',
      tierLockedTitle: 'استوديو الكود متاح لفئتي PLUS و PRO',
      tierLockedBody: 'فئة اشتراكك الحالية لا تشمل استوديو الكود. يرجى الترقية إلى PLUS أو PRO أو تعديل سياسة الفئة من إعدادات المدير.',
      tierLockedCta: 'فتح إعدادات الاشتراك',
      newWorkspace: 'مشروع جديد',
      createWorkspaceTitle: 'إنشاء مساحة عمل برمجية',
      workspaceNamePlaceholder: 'اسم المشروع (مثل invoice-service)',
      templateNodeBugfix: 'مشروع Node.js حقيقي (خطأ + اختبار)',
      templatePythonTest: 'مشروع Python حقيقي (unittest)',
      templateBlank: 'مشروع فارغ',
      createAction: 'إنشاء مساحة العمل',
      deleteWorkspace: 'حذف المشروع',
      uploadFiles: 'رفع ملفات',
      exportBundle: 'تصدير المشروع (JSON)',
      sessionsQuota: 'جلسات الوكيل اليوم',
      runsQuota: 'عمليات Sandbox اليوم',
      workspacesQuota: 'مساحات العمل',
      tabFiles: 'الملفات',
      tabSearch: 'بحث',
      tabMemory: 'ذاكرة المشروع',
      tabGitHub: 'GitHub',
      tabEditor: 'المحرر',
      tabDiff: 'الفروقات (Diff)',
      newFilePlaceholder: 'مسار ملف جديد (مثل src/utils.mjs)',
      newFolderPlaceholder: 'مسار مجلد جديد',
      saveFile: 'حفظ الملف',
      searchPlaceholder: 'ابحث داخل ملفات المشروع...',
      searchAction: 'بحث',
      noSearchMatches: 'لا توجد نتائج مطابقة.',
      agentTitle: 'وكيل البرمجة الذكي (AI Coding Agent)',
      agentPromptPlaceholder: 'صف الخطأ أو الميزة المطلوبة...',
      agentRunButton: 'تحليل واقتراح الإصلاح',
      agentQuickDiagnose: 'تشخيص الخطأ وإصلاح الاختبار',
      agentModelLabel: 'نموذج البرمجة المتصل',
      agentRootCause: 'السبب الجذري المكتشف',
      agentAnalysis: 'التحليل الهندسي',
      agentProposedEdits: 'التعديلات المقترحة (تتطلب موافقتك)',
      agentApproveApply: 'موافقة وتطبيق التعديلات',
      agentDiscardPatch: 'تجاهل الاقتراح',
      agentAlternativeStrategy: 'الخطة البديلة عند استمرار الخطأ',
      agentRecommendedCommands: 'أوامر الاختبار المقترحة',
      agentNoEdits: 'لم يتم اقتراح تعديلات على الملفات.',
      researchTitle: 'بحث الوثائق التقنية (مباشر)',
      researchPlaceholder: 'ابحث عن خطأ أو إصدار مكتبة أو توثيق رسمي...',
      researchButton: 'بحث الوثائق',
      researchCitations: 'المصادر والروابط الرسمية',
      researchUnavailable: 'خدمة بحث الويب غير متصلة.',
      terminalTitle: 'طرفية Sandbox ونتائج الاختبار',
      terminalCommandPlaceholder: 'أمر مسموح (مثل node --test أو node --check src/invoice.mjs)',
      terminalRun: 'تشغيل',
      terminalQuickTest: 'اختبار (node --test)',
      terminalQuickCheck: 'فحص الصياغة (node --check)',
      terminalQuickPython: 'اختبار بايثون (unittest)',
      terminalExitCode: 'رمز الخروج',
      terminalDiagnostics: 'الأخطاء والتحذيرات',
      terminalPassed: 'نجح',
      terminalFailed: 'فشل',
      memoryTechs: 'التقنيات المكتشفة',
      memoryDecisions: 'القرارات التقنية',
      memoryTasks: 'المهام النشطة',
      memoryErrors: 'سجل الأخطاء',
      memoryRevisions: 'سجل التغييرات والاسترجاع',
      memoryRollback: 'تراجع',
      memoryAddTaskPlaceholder: 'إضافة مهمة جديدة لذاكرة المشروع...',
      githubConnect: 'ربط GitHub بتصريح صريح',
      githubDisconnect: 'فصل GitHub',
      githubConnectedAs: 'متصل بالحساب',
      githubNotConfigured: 'بيانات GitHub OAuth غير مهيأة على الخادم.',
      githubImportRepo: 'استيراد مستودع',
      githubIssuesTab: 'المشاكل وطلبات الدمج',
      githubBranchName: 'فرع العمل المستقل',
      githubCommitMsg: 'رسالة Commit',
      githubCreatePrCheckbox: 'إنشاء Pull Request بعد Commit بموافقتي الصريحة',
      githubPushAction: 'إرسال إلى فرع العمل',
      githubMainProtectedNote: 'الكتابة المباشرة على main/master محظورة.',
      diffEmpty: 'لا توجد فروقات نشطة للعرض حالياً.',
      adminTitle: 'سياسات فئات استوديو الكود (المدير)',
      adminSubtitle: 'إدارة حدود المشاريع وجلسات الوكيل وعمليات Sandbox والنماذج المسموحة لكل فئة اشتراك',
      adminEnabled: 'تفعيل استوديو الكود',
      adminMaxWorkspaces: 'الحد الأقصى للمشاريع',
      adminMaxRepoMb: 'الحد الأقصى للحجم (MB)',
      adminSessionsPerDay: 'جلسات الوكيل / 24 ساعة',
      adminRunsPerDay: 'عمليات Sandbox / 24 ساعة',
      adminTimeoutSec: 'مهلة التشغيل (ثانية)',
      adminParallelTasks: 'المهام المتوازية',
      adminPriority: 'أولوية المعالجة',
      adminWebResearch: 'بحث الوثائق التقنية',
      adminGitHub: 'ربط GitHub',
      adminSaveButton: 'حفظ سياسة استوديو الكود',
      adminSavedMessage: 'تم حفظ سياسة استوديو الكود',
    },
  },

  en: {
    brandSubtitle: 'Multi-Model AI Gateway',
    nav: {
      welcome: 'Sign In',
      dashboard: 'Dashboard',
      chat: 'AI Chat',
      council: 'Engineering Council',
      models: 'Models',
      compare: 'Compare',
      wallet: 'Wallet',
      labs: 'Future Labs & Roadmap',
      'code-studio': 'Code Studio',
      developer: 'API Management',
      'iranian-hub': 'Iranian AI Hub',
      'smart-advisor': 'Smart Cost Advisor',
      ecosystem: 'Ecosystem & Reviews',
      settings: 'Profile & Settings',
      admin: 'Admin Control Center',
    },
    moreMenu: 'More',
    close: 'Close',
    loading: 'Loading...',
    retry: 'Retry',
    save: 'Save changes',
    saving: 'Saving...',
    saved: 'Saved',
    cancel: 'Cancel',
    currencyUnit: 'Toman',
    sessionExpiredBanner: 'Your session expired or is no longer valid. Please sign in again.',
    memoryStorageNoticeTitle: 'PostgreSQL is not connected in this environment',
    memoryStorageNoticeBody:
      'The backend API is running with a non-persistent in-memory fallback because DATABASE_URL is unavailable. Live PostgreSQL integration is BLOCKED until a database is provided.',
    providerNotConnectedTitle: 'AI provider not yet connected',
    providerNotConnectedBody:
      'Your request was validated, routed, and cost-estimated by the backend, but no upstream model adapter is configured yet. Zero funds were debited.',
    profiles: {
      ECONOMY: { label: 'Economy', desc: 'Fast, low-cost routing for routine queries' },
      BALANCED: { label: 'Balanced', desc: 'Balanced fluency, latency, and predictable cost' },
      QUALITY: { label: 'Quality', desc: 'Deeper reasoning and specialized tasks' },
    },
    welcome: {
      eyebrow: 'Cost-Transparent Multi-Model AI Platform',
      headline: 'Intelligent multi-model routing with auditable budget control',
      subheadline:
        'Create a real account, govern wallet balances and spend ceilings, mint hashed developer API keys, and inspect pre-request cost estimates directly from the backend.',
      signInTab: 'Sign In',
      registerTab: 'Create Account',
      emailLabel: 'Email address',
      passwordLabel: 'Password',
      passwordHint: 'Minimum 10 characters (hashed server-side with scrypt)',
      displayNameLabel: 'Display name',
      submitLogin: 'Sign In',
      submitRegister: 'Create Account & Wallet',
      validationEmail: 'Please enter a valid email address.',
      validationPassword: 'Password must be at least 10 characters.',
      validationName: 'Display name must be at least 2 characters.',
      pillars: [
        {
          title: 'Integer double-entry ledger',
          detail: 'All IRR_TOMAN balances use BigInt minor integers with zero floating-point drift.',
        },
        {
          title: 'Honest provider readiness',
          detail: 'No fabricated AI responses; unconfigured upstream providers return explicit HTTP 501.',
        },
        {
          title: 'Five-language RTL & LTR UI',
          detail: 'Persian & Arabic in RTL; English, Spanish, and French in LTR with preserved preference.',
        },
      ],
    },
    dashboard: {
      title: 'Dashboard',
      walletAvailable: 'Available balance',
      walletReserved: 'Reserved hold',
      usageRequests: 'Recorded usage entries',
      usageTokens: 'Total recorded tokens',
      openWallet: 'Open Wallet',
      composerTitle: 'Send directly to AI Chat',
      quickAccess: 'Quick access',
      systemStatusTitle: 'Live backend status (from /api/v1/health)',
      storageLabel: 'Storage',
      providerLabel: 'AI Provider',
      authoritativeDb: 'Authoritative PostgreSQL',
      nonPersistentFallback: 'In-memory fallback (PostgreSQL unavailable)',
      providerUnconfigured: 'Not configured (501)',
      providerConnected: 'Connected',
    },
    composer: {
      placeholder: 'Write your prompt in your original language...',
      comparePlaceholder: 'Enter a single prompt to evaluate across two models...',
      estimatedWorstCase: 'Est. worst-case cost',
      inputTokens: 'Input tokens',
      maxOutputTokens: 'Max output',
      attachImage: 'Attach image',
      send: 'Send to backend',
      stop: 'Cancel',
      selectModel: 'Model',
      noModelsLoaded: 'No active models loaded from backend',
    },
    chat: {
      title: 'AI Chat Workspace',
      subtitle: 'Connected to POST /api/v1/chat with Idempotency-Key and server preflight estimation',
      clearThread: 'Clear view',
      emptyTitle: 'Ready to send requests to the backend',
      emptyBody:
        'Your prompt is sent in its original language directly to POST /api/v1/chat without any paid translation middleware. Until an upstream provider is connected, real preflight routing and HTTP 501 status are shown.',
      copy: 'Copy',
      copied: 'Copied',
      stopRequest: 'Cancel',
      preflightHeading: 'Real server preflight result',
      resolvedModel: 'Resolved model',
      estimatedCost: 'Worst-case estimate',
      correlationId: 'Correlation ID',
      statusProviderUnavailable: 'Provider not connected (HTTP 501)',
      statusError: 'Server error',
      statusAborted: 'Request cancelled by user',
    },
    models: {
      title: 'Model Selection & Server Pricing',
      subtitle: 'Live active models and integer PricingVersion records loaded from GET /api/v1/models.',
      filterAll: 'All',
      inputRate: 'Input',
      outputRate: 'Output',
      overheadRate: 'Per-request overhead',
      contextLabel: 'Context window',
      visionSupported: 'Vision supported',
      textOnly: 'Text only',
      selectActive: 'Use as active model',
      selectedActive: 'Active model',
      per1M: 'Toman / 1M tokens',
      emptyState: 'No active models were returned by the backend.',
    },
    compare: {
      title: 'Two-Model Comparison',
      subtitle: 'Connected to POST /api/v1/compare for opt-in dual-model validation and cost estimation.',
      modelALabel: 'First model',
      modelBLabel: 'Second model',
      runCompare: 'Submit comparison',
      distinctError: 'Please choose two distinct models.',
      emptyPromptError: 'Please enter a prompt to compare.',
      totalEstimate: 'Combined worst-case estimate',
      candidateEstimate: 'Model estimate',
      providerUnavailableNote:
        'Both candidate models were validated and cost-estimated by the server, but no upstream AI provider is connected (HTTP 501). Zero balance was debited.',
      emptyTitle: 'User-initiated two-model comparison',
      emptyBody: 'Pick two distinct models and submit one prompt to inspect server-side preflight cost estimates per candidate.',
    },
    wallet: {
      title: 'Wallet & Ledger History',
      subtitle: 'Live state from GET /api/v1/wallet and GET /api/v1/transactions',
      availableBalance: 'Available balance',
      reservedHold: 'Reserved hold',
      monthlyCapTitle: 'Monthly spending cap (Toman)',
      monthlyCapPlaceholder: 'e.g. 500000 (blank = unlimited)',
      monthlyCapNone: 'No cap set',
      saveCap: 'Save spend cap',
      depositNoticeTitle: 'Real payment deposits are not yet available',
      depositNoticeBody:
        'No payment provider is connected in Script 03. Simulated top-ups and fabricated deposits are strictly disabled.',
      transactionsTitle: 'Double-entry ledger transactions',
      emptyTransactions: 'No financial transactions have been recorded in this wallet yet.',
      filterAll: 'All',
      filterCredit: 'Credit / Release',
      filterDebit: 'Reserve / Settle',
      txTypes: {
        TOPUP: 'Top-up',
        RESERVE_HOLD: 'Reserve hold',
        SETTLE_CHARGE: 'Settled usage',
        RELEASE_HOLD: 'Hold release',
        RECONCILIATION_ADJUSTMENT: 'Reconciliation adjustment',
      },
    },
    developer: {
      title: 'Developer API Management',
      subtitle: 'Connected to /api/v1/api-keys and /api/v1/usage with server-side key hashing',
      createKeyHeading: 'Create new API key',
      keyNameLabel: 'Key / project name',
      keyNamePlaceholder: 'e.g. Automation Bot',
      rateLimitLabel: 'Rate limit (requests / min)',
      spendCapLabel: 'Key spend cap (Toman)',
      createKeyButton: 'Create key on server',
      oneTimeSecretTitle: 'Your secret API key (displayed once only)',
      oneTimeSecretWarning:
        'This plaintext secret will never be shown again; the server stores only its HMAC-SHA256 hash. Copy it securely now.',
      keysListTitle: 'Your API keys',
      emptyKeys: 'You have not created any API keys yet.',
      pauseKey: 'Pause',
      activateKey: 'Activate',
      revokeKey: 'Revoke',
      spentOfCap: 'Spent / cap',
      rpmUnit: 'RPM',
      statusLabels: { ACTIVE: 'Active', PAUSED: 'Paused', REVOKED: 'Revoked' },
      usageSectionTitle: 'Recorded usage (/api/v1/usage)',
      emptyUsage: 'No usage records have been recorded yet.',
      curlHeading: 'API request template',
    },
    settings: {
      title: 'Profile & Settings',
      subtitle: 'Connected to GET/PATCH /api/v1/users/me and POST /api/v1/auth/logout',
      profileSection: 'Account profile',
      displayNameLabel: 'Display name',
      emailLabel: 'Account email',
      rolesLabel: 'RBAC roles',
      languageSection: 'Interface language (5 approved languages)',
      languageHint: 'Your language choice persists in both your server profile and browser session.',
      aiLanguageNote:
        'UI localization is separate from AI model language capability; prompts pass directly in your original language and 5-language AI quality will be validated once a provider is connected.',
      routingSection: 'Default routing & output token safeguard',
      maxTokensLabel: 'Default max output tokens',
      pwaSection: 'PWA Installation & Offline Privacy',
      pwaPrivacyNote:
        '/api/*, private conversations, wallet data, and auth tokens are strictly excluded from Service Worker caching.',
      installApp: 'Install TAVANA AI',
      installedLabel: 'Running in installed standalone mode',
      iosInstallHint: 'In Safari, tap Share and select "Add to Home Screen".',
      logout: 'Sign Out',
    },
    offline: {
      title: 'You are offline',
      detail: 'API requests require connectivity; private data is never cached offline.',
    },
    voice: {
      sectionTitle: 'Tiered Voice Quota & Rolling 24-Hour Window',
      sectionSubtitle: 'Subscription-based voice allowance with paid overage billed directly through the same authoritative wallet',
      currentTierLabel: 'Current subscription tier',
      includedAllowanceLabel: 'Included rolling allowance',
      usedMinutesLabel: 'Used in active window',
      reservedMinutesLabel: 'Currently reserved',
      remainingMinutesLabel: 'Remaining minutes',
      minutesUnit: 'min',
      hoursUnit: 'h',
      rollingWindowLabel: 'Rolling window',
      nextResetLabel: 'Next quota release',
      noActiveWindowUsage: 'Full allowance available — no active usage in current window',
      maxSessionLabel: 'Max session duration',
      overageSectionTitle: 'Paid voice overage via existing wallet',
      overageRateLabel: 'Overage rate per minute',
      overageWalletNote: 'Once your included rolling allowance is exhausted, additional minutes bill atomically from this same wallet and double-entry ledger.',
      overageDisabledNote: 'Paid overage is currently disabled for this tier.',
      modelsSectionTitle: 'Tier voice model access & adapter verification',
      modelAllowed: 'Allowed on your tier',
      modelRestricted: 'Requires higher tier',
      modelProviderReady: 'Verified adapter',
      modelProviderUnconfigured: 'Provider not configured',
      qualityLabels: {
        ECONOMY: 'Economy',
        STANDARD: 'Standard',
        HIGH: 'High quality',
      },
      tierLabels: {
        FREE: 'Free (FREE)',
        BASIC_GO: 'Basic / Go (BASIC_GO)',
        PLUS: 'Plus (PLUS)',
        PRO: 'Pro (PRO)',
      },
      preflightTitle: 'Voice session preflight estimator',
      preflightModelLabel: 'Voice model',
      preflightMinutesLabel: 'Requested duration (minutes)',
      preflightAction: 'Calculate quota & overage',
      preflightIncludedSplit: 'From included allowance',
      preflightOverageSplit: 'Paid wallet overage',
      preflightEstimatedCost: 'Estimated overage cost',
      preflightWalletSufficient: 'Wallet balance is sufficient',
      preflightWalletInsufficient: 'Wallet balance is insufficient for overage',
      preflightProviderBlocked: 'No verified voice provider adapter is connected yet (live reservation returns HTTP 501 with zero deductions).',
      dashboardCardTitle: 'Rolling Voice Allowance',
      dashboardManageLink: 'Quota details',
      adminTitle: 'Voice Quota Policy Controls (Admin)',
      adminSubtitle: 'Configure per-tier allowances, rolling windows, max session duration, model access, and overage pricing',
      adminIncludedMinutes: 'Included allowance (min)',
      adminRollingHours: 'Rolling window (hours)',
      adminMaxSessionMinutes: 'Max session (min)',
      adminOveragePrice: 'Overage price (Toman/min)',
      adminAllowPaidOverage: 'Allow paid wallet overage',
      adminAllowedModels: 'Allowed voice models',
      adminSaveTier: 'Save tier policy',
      adminSavedTier: 'Tier policy updated on server',
      settingsSubscriptionSection: 'Subscription Tier & Voice Entitlement',
      settingsSubscriptionHint: 'Voice allowances and model policies are server-configured and adjustable by administrators without code changes.',
    },
    media: {
      sectionTitle: 'Independent Image & Video Generation Entitlements',
      sectionSubtitle: 'Image and video quotas operate independently from each other and from voice windows; failed generations consume zero quota.',
      imageQuotaTitle: 'Image Generation',
      videoQuotaTitle: 'Video Generation',
      remainingOfTotal: 'Remaining of quota',
      unitsUnit: 'runs',
      usedUnitsLabel: 'Succeeded',
      reservedUnitsLabel: 'In-flight',
      pendingReconciliationLabel: 'Pending reconciliation',
      resetPeriodLabel: 'Independent reset cycle',
      nextResetLabel: 'Next reset',
      disabledForTier: 'Disabled on current tier until configured by admin',
      enabledForTier: 'Enabled on current tier',
      overageRateLabel: 'Paid overage rate (existing wallet)',
      overageDisabled: 'Paid overage disabled for this tier',
      engineReady: 'Verified generation engine connected',
      engineUnconfigured: 'Engine not connected (fabricated output disabled)',
      preflightImageAction: 'Preflight image run',
      preflightVideoAction: 'Preflight video run',
      preflightIncludedReady: 'Uses included tier unit (wallet cost: 0)',
      preflightRequiresOverage: 'Requires paid overage from existing wallet',
      preflightEngineBlocked: 'No verified generation engine is connected yet; live reservation returns HTTP 501 with zero quota or balance consumption.',
      snapshotsTitle: 'Subscription Purchase History & Entitlement Snapshots',
      snapshotsSubtitle: 'Immutable ledger of subscription tier changes and exact quota entitlements active at each event',
      snapshotsEmpty: 'No subscription entitlement snapshots recorded yet.',
      snapshotPurchaseAmount: 'Recorded amount',
      adminTitle: 'Image & Video Quota Policy Controls (Admin)',
      adminSubtitle: 'Independently configure image and video enablement, quota counts, reset periods, and wallet overage pricing per tier',
      adminImageSection: 'Independent Image Quota',
      adminVideoSection: 'Independent Video Quota',
      adminEnabledToggle: 'Enabled on this tier',
      adminQuotaLimit: 'Successful generations limit',
      adminResetHours: 'Reset period (hours)',
      adminOveragePrice: 'Overage price (Toman/run)',
      adminAllowOverage: 'Allow paid wallet overage',
      adminSaveButton: 'Save image & video policy',
      adminSavedMessage: 'Media entitlement policy saved for tier',
    },
    codeStudio: {
      title: 'AIinALL Code Studio',
      subtitle: 'Integrated code editor, AI coding agent, sandboxed test runner, and permissioned GitHub workflow',
      tierLockedTitle: 'Code Studio is enabled for PLUS and PRO tiers',
      tierLockedBody: 'Your current subscription tier does not include Code Studio access. Upgrade to PLUS or PRO, or configure tier policies in Admin Settings.',
      tierLockedCta: 'Open Subscription Settings',
      newWorkspace: 'New Workspace',
      createWorkspaceTitle: 'Create Coding Workspace',
      workspaceNamePlaceholder: 'Workspace name (e.g. invoice-service)',
      templateNodeBugfix: 'Node.js Real Bugfix Starter (with failing test)',
      templatePythonTest: 'Python Unittest Starter (with failing test)',
      templateBlank: 'Blank Workspace',
      createAction: 'Create Workspace',
      deleteWorkspace: 'Delete Workspace',
      uploadFiles: 'Upload Files',
      exportBundle: 'Export Bundle (JSON)',
      sessionsQuota: 'Agent Sessions (24h)',
      runsQuota: 'Sandbox Runs (24h)',
      workspacesQuota: 'Workspaces',
      tabFiles: 'Files',
      tabSearch: 'Search',
      tabMemory: 'Memory',
      tabGitHub: 'GitHub',
      tabEditor: 'Code Editor',
      tabDiff: 'Diff Review',
      newFilePlaceholder: 'New file path (e.g. src/utils.mjs)',
      newFolderPlaceholder: 'New folder path',
      saveFile: 'Save File',
      searchPlaceholder: 'Search across workspace files...',
      searchAction: 'Search',
      noSearchMatches: 'No matches found.',
      agentTitle: 'AI Coding Agent',
      agentPromptPlaceholder: 'Describe the bug, failing test, or refactoring goal...',
      agentRunButton: 'Analyze & Propose Fix',
      agentQuickDiagnose: 'Diagnose & Fix Failing Test',
      agentModelLabel: 'Connected Coding Model',
      agentRootCause: 'Detected Root Cause',
      agentAnalysis: 'Engineering Analysis',
      agentProposedEdits: 'Proposed File Edits (Approval Required)',
      agentApproveApply: 'Approve & Apply Patch',
      agentDiscardPatch: 'Discard Proposal',
      agentAlternativeStrategy: 'Fallback Strategy if Tests Still Fail',
      agentRecommendedCommands: 'Recommended Verification Commands',
      agentNoEdits: 'No file edits were proposed.',
      researchTitle: 'Live Technical Docs Research',
      researchPlaceholder: 'Search library versions, API docs, or error references...',
      researchButton: 'Search Docs',
      researchCitations: 'Verified Citations',
      researchUnavailable: 'Web documentation search service is not connected.',
      terminalTitle: 'Sandbox Terminal & Test Results',
      terminalCommandPlaceholder: 'Allowlisted command (e.g. node --test or node --check src/invoice.mjs)',
      terminalRun: 'Run',
      terminalQuickTest: 'Run Tests (node --test)',
      terminalQuickCheck: 'Syntax Check (node --check)',
      terminalQuickPython: 'Python Unittest',
      terminalExitCode: 'Exit Code',
      terminalDiagnostics: 'Diagnostics',
      terminalPassed: 'PASSED',
      terminalFailed: 'FAILED',
      memoryTechs: 'Detected Technologies',
      memoryDecisions: 'Technical Decisions',
      memoryTasks: 'Active Tasks',
      memoryErrors: 'Error & Diagnosis History',
      memoryRevisions: 'Change History & Rollback',
      memoryRollback: 'Rollback',
      memoryAddTaskPlaceholder: 'Add a task to project memory...',
      githubConnect: 'Authorize GitHub',
      githubDisconnect: 'Disconnect GitHub',
      githubConnectedAs: 'Connected as',
      githubNotConfigured: 'GitHub OAuth credentials are not configured on this server.',
      githubImportRepo: 'Import Repository',
      githubIssuesTab: 'Issues & Pull Requests',
      githubBranchName: 'Working Branch (never main)',
      githubCommitMsg: 'Commit Message',
      githubCreatePrCheckbox: 'Also create a Pull Request with my explicit confirmation',
      githubPushAction: 'Push to Working Branch',
      githubMainProtectedNote: 'Direct commits to main/master are blocked.',
      diffEmpty: 'No active diff proposal to review yet.',
      adminTitle: 'Code Studio Tier Policies (Admin)',
      adminSubtitle: 'Configure workspace limits, daily agent/sandbox quotas, run timeouts, concurrency, and allowed models per subscription tier',
      adminEnabled: 'Enable Code Studio',
      adminMaxWorkspaces: 'Max Workspaces',
      adminMaxRepoMb: 'Max Repo Size (MB)',
      adminSessionsPerDay: 'Agent Sessions / 24h',
      adminRunsPerDay: 'Sandbox Runs / 24h',
      adminTimeoutSec: 'Run Timeout (sec)',
      adminParallelTasks: 'Parallel Tasks',
      adminPriority: 'Priority Weight',
      adminWebResearch: 'Web Docs Research',
      adminGitHub: 'GitHub Integration',
      adminSaveButton: 'Save Code Studio Policy',
      adminSavedMessage: 'Code Studio tier policy saved',
    },
  },

  es: {
    brandSubtitle: 'Pasarela IA multimodelo',
    nav: {
      welcome: 'Acceso',
      dashboard: 'Panel',
      chat: 'Chat IA',
      council: 'Consejo de Ingeniería',
      models: 'Modelos',
      compare: 'Comparar',
      wallet: 'Billetera',
      labs: 'Laboratorio de Futuro',
      'code-studio': 'Code Studio',
      developer: 'Gestión API',
      'iranian-hub': 'Hub IA Iraní',
      'smart-advisor': 'Asesor de Costos',
      ecosystem: 'Ecosistema y Reseñas',
      settings: 'Perfil y ajustes',
      admin: 'Centro de Control Admin',
    },
    moreMenu: 'Más',
    close: 'Cerrar',
    loading: 'Cargando...',
    retry: 'Reintentar',
    save: 'Guardar cambios',
    saving: 'Guardando...',
    saved: 'Guardado',
    cancel: 'Cancelar',
    currencyUnit: 'Toman',
    sessionExpiredBanner: 'Tu sesión expiró o dejó de ser válida. Inicia sesión nuevamente.',
    memoryStorageNoticeTitle: 'PostgreSQL no está conectado en este entorno',
    memoryStorageNoticeBody:
      'La API se ejecuta con respaldo temporal en memoria porque DATABASE_URL no está disponible. La integración real con PostgreSQL está BLOQUEADA.',
    providerNotConnectedTitle: 'Proveedor de IA aún no conectado',
    providerNotConnectedBody:
      'Tu solicitud fue validada, enrutada y estimada en el servidor, pero no hay adaptador de proveedor configurado. No se debitó ningún saldo.',
    profiles: {
      ECONOMY: { label: 'Económico', desc: 'Rápido y económico para consultas breves' },
      BALANCED: { label: 'Equilibrado', desc: 'Equilibrio entre calidad, latencia y coste' },
      QUALITY: { label: 'Alta calidad', desc: 'Razonamiento profundo y tareas complejas' },
    },
    welcome: {
      eyebrow: 'Plataforma IA multimodelo con transparencia de costes',
      headline: 'Enrutamiento inteligente con control auditable del presupuesto',
      subheadline:
        'Crea una cuenta real, controla tu saldo y límites de gasto, genera claves API con hash en servidor y revisa el coste estimado antes de ejecutar.',
      signInTab: 'Iniciar sesión',
      registerTab: 'Crear cuenta',
      emailLabel: 'Correo electrónico',
      passwordLabel: 'Contraseña',
      passwordHint: 'Mínimo 10 caracteres (hash scrypt en el servidor)',
      displayNameLabel: 'Nombre visible',
      submitLogin: 'Entrar',
      submitRegister: 'Crear cuenta y billetera',
      validationEmail: 'Introduce un correo electrónico válido.',
      validationPassword: 'La contraseña debe tener al menos 10 caracteres.',
      validationName: 'El nombre debe tener al menos 2 caracteres.',
      pillars: [
        {
          title: 'Libro mayor de doble entrada en enteros',
          detail: 'Todos los importes IRR_TOMAN usan BigInt sin errores de punto flotante.',
        },
        {
          title: 'Estado honesto de proveedores',
          detail: 'Sin respuestas IA falsas; los proveedores no configurados devuelven HTTP 501.',
        },
        {
          title: 'Interfaz en 5 idiomas (RTL y LTR)',
          detail: 'Persa y árabe en RTL; inglés, español y francés en LTR con preferencia guardada.',
        },
      ],
    },
    dashboard: {
      title: 'Panel principal',
      walletAvailable: 'Saldo disponible',
      walletReserved: 'Saldo reservado',
      usageRequests: 'Registros de uso',
      usageTokens: 'Tokens totales registrados',
      openWallet: 'Abrir billetera',
      composerTitle: 'Enviar directamente al Chat IA',
      quickAccess: 'Acceso rápido',
      systemStatusTitle: 'Estado real del sistema (/api/v1/health)',
      storageLabel: 'Almacenamiento',
      providerLabel: 'Proveedor IA',
      authoritativeDb: 'PostgreSQL autoritativo',
      nonPersistentFallback: 'Memoria temporal (PostgreSQL no disponible)',
      providerUnconfigured: 'No configurado (501)',
      providerConnected: 'Conectado',
    },
    composer: {
      placeholder: 'Escribe tu consulta en tu idioma original...',
      comparePlaceholder: 'Escribe una consulta para evaluar dos modelos...',
      estimatedWorstCase: 'Coste máximo estimado',
      inputTokens: 'Tokens de entrada',
      maxOutputTokens: 'Salida máx.',
      attachImage: 'Adjuntar imagen',
      send: 'Enviar al servidor',
      stop: 'Cancelar',
      selectModel: 'Modelo',
      noModelsLoaded: 'No se cargaron modelos activos del servidor',
    },
    chat: {
      title: 'Espacio de Chat IA',
      subtitle: 'Conectado a POST /api/v1/chat con Idempotency-Key y estimación en servidor',
      clearThread: 'Limpiar vista',
      emptyTitle: 'Listo para enviar solicitudes al servidor',
      emptyBody:
        'Tu mensaje se envía en su idioma original a POST /api/v1/chat sin traducción intermedia. Mientras no haya proveedor conectado, se muestra el preflight real y HTTP 501.',
      copy: 'Copiar',
      copied: 'Copiado',
      stopRequest: 'Cancelar',
      preflightHeading: 'Resultado real de preflight del servidor',
      resolvedModel: 'Modelo resuelto',
      estimatedCost: 'Estimación máxima',
      correlationId: 'ID de correlación',
      statusProviderUnavailable: 'Proveedor no conectado (HTTP 501)',
      statusError: 'Error del servidor',
      statusAborted: 'Solicitud cancelada por el usuario',
    },
    models: {
      title: 'Selección de modelos y tarifas reales',
      subtitle: 'Modelos activos y PricingVersion cargados directamente desde GET /api/v1/models.',
      filterAll: 'Todos',
      inputRate: 'Entrada',
      outputRate: 'Salida',
      overheadRate: 'Cargo por solicitud',
      contextLabel: 'Contexto',
      visionSupported: 'Soporta visión',
      textOnly: 'Solo texto',
      selectActive: 'Usar como modelo activo',
      selectedActive: 'Modelo activo',
      per1M: 'Toman / 1M tokens',
      emptyState: 'El servidor no devolvió modelos activos.',
    },
    compare: {
      title: 'Comparación de dos modelos',
      subtitle: 'Conectado a POST /api/v1/compare para validación y estimación paralela opcional.',
      modelALabel: 'Primer modelo',
      modelBLabel: 'Segundo modelo',
      runCompare: 'Enviar comparación',
      distinctError: 'Selecciona dos modelos distintos.',
      emptyPromptError: 'Introduce un texto para comparar.',
      totalEstimate: 'Estimación máxima combinada',
      candidateEstimate: 'Estimación del modelo',
      providerUnavailableNote:
        'Ambos modelos fueron validados y estimados por el servidor, pero ningún proveedor IA está conectado (HTTP 501). No se debitó saldo.',
      emptyTitle: 'Comparación iniciada por el usuario',
      emptyBody: 'Elige dos modelos distintos y envía una consulta para revisar la estimación de coste del servidor.',
    },
    wallet: {
      title: 'Billetera e historial contable',
      subtitle: 'Datos reales de GET /api/v1/wallet y GET /api/v1/transactions',
      availableBalance: 'Saldo disponible',
      reservedHold: 'Fondos reservados',
      monthlyCapTitle: 'Límite de gasto mensual (Toman)',
      monthlyCapPlaceholder: 'ej. 500000 (vacío = sin límite)',
      monthlyCapNone: 'Sin límite configurado',
      saveCap: 'Guardar límite',
      depositNoticeTitle: 'Los depósitos reales aún no están disponibles',
      depositNoticeBody:
        'No hay pasarela de pago conectada en Script 03. No se permiten recargas simuladas ni transacciones falsas.',
      transactionsTitle: 'Transacciones del libro mayor',
      emptyTransactions: 'Aún no hay transacciones financieras registradas en esta billetera.',
      filterAll: 'Todas',
      filterCredit: 'Crédito / Liberación',
      filterDebit: 'Reserva / Liquidación',
      txTypes: {
        TOPUP: 'Recarga',
        RESERVE_HOLD: 'Reserva temporal',
        SETTLE_CHARGE: 'Liquidación',
        RELEASE_HOLD: 'Liberación de reserva',
        RECONCILIATION_ADJUSTMENT: 'Ajuste de conciliación',
      },
    },
    developer: {
      title: 'Gestión de API para desarrolladores',
      subtitle: 'Conectado a /api/v1/api-keys y /api/v1/usage con hash seguro en servidor',
      createKeyHeading: 'Crear nueva clave API',
      keyNameLabel: 'Nombre de clave / proyecto',
      keyNamePlaceholder: 'ej. Automation Bot',
      rateLimitLabel: 'Límite de tasa (req / min)',
      spendCapLabel: 'Límite de gasto (Toman)',
      createKeyButton: 'Crear clave en servidor',
      oneTimeSecretTitle: 'Tu clave secreta (se muestra una sola vez)',
      oneTimeSecretWarning:
        'Esta clave no volverá a mostrarse; el servidor solo guarda su hash HMAC-SHA256. Cópiala en un lugar seguro ahora.',
      keysListTitle: 'Tus claves API',
      emptyKeys: 'Aún no has creado ninguna clave API.',
      pauseKey: 'Pausar',
      activateKey: 'Activar',
      revokeKey: 'Revocar',
      spentOfCap: 'Gastado / límite',
      rpmUnit: 'RPM',
      statusLabels: { ACTIVE: 'Activa', PAUSED: 'Pausada', REVOKED: 'Revocada' },
      usageSectionTitle: 'Uso registrado (/api/v1/usage)',
      emptyUsage: 'Todavía no hay registros de uso.',
      curlHeading: 'Plantilla de solicitud API',
    },
    settings: {
      title: 'Perfil y ajustes',
      subtitle: 'Conectado a GET/PATCH /api/v1/users/me y POST /api/v1/auth/logout',
      profileSection: 'Perfil de cuenta',
      displayNameLabel: 'Nombre visible',
      emailLabel: 'Correo de la cuenta',
      rolesLabel: 'Roles RBAC',
      languageSection: 'Idioma de la interfaz (5 idiomas aprobados)',
      languageHint: 'Tu preferencia de idioma se guarda en el perfil del servidor y en el navegador.',
      aiLanguageNote:
        'La localización de la interfaz es independiente de la capacidad lingüística del modelo IA; las consultas se envían en su idioma original.',
      routingSection: 'Enrutamiento predeterminado y límite de tokens',
      maxTokensLabel: 'Máximo de tokens de salida predeterminado',
      pwaSection: 'Instalación PWA y privacidad sin conexión',
      pwaPrivacyNote:
        '/api/*, conversaciones, billetera y tokens de sesión nunca se almacenan en caché del Service Worker.',
      installApp: 'Instalar TAVANA AI',
      installedLabel: 'Ejecutándose en modo instalado (Standalone)',
      iosInstallHint: 'En Safari, pulsa Compartir y elige "Añadir a pantalla de inicio".',
      logout: 'Cerrar sesión',
    },
    offline: {
      title: 'Sin conexión a internet',
      detail: 'Las solicitudes API requieren red; los datos privados nunca se guardan sin conexión.',
    },
    voice: {
      sectionTitle: 'Cuota de voz por niveles y ventana móvil de 24 horas',
      sectionSubtitle: 'Asignación de voz según suscripción y excedente pagado directamente desde la misma billetera',
      currentTierLabel: 'Nivel de suscripción actual',
      includedAllowanceLabel: 'Cuota incluida en la ventana',
      usedMinutesLabel: 'Usado en la ventana activa',
      reservedMinutesLabel: 'Reservado actualmente',
      remainingMinutesLabel: 'Minutos restantes',
      minutesUnit: 'min',
      hoursUnit: 'h',
      rollingWindowLabel: 'Ventana móvil',
      nextResetLabel: 'Próxima liberación de cuota',
      noActiveWindowUsage: 'Cuota completa disponible — sin consumo activo en la ventana',
      maxSessionLabel: 'Duración máxima por sesión',
      overageSectionTitle: 'Uso adicional de voz mediante la billetera actual',
      overageRateLabel: 'Tarifa adicional por minuto',
      overageWalletNote: 'Al agotarse los minutos incluidos, el uso adicional se liquida atómicamente desde esta misma billetera y libro mayor.',
      overageDisabledNote: 'El uso adicional de pago está desactivado para este nivel.',
      modelsSectionTitle: 'Acceso a modelos de voz y verificación de adaptador',
      modelAllowed: 'Permitido en tu nivel',
      modelRestricted: 'Requiere nivel superior',
      modelProviderReady: 'Adaptador verificado',
      modelProviderUnconfigured: 'Proveedor no conectado',
      qualityLabels: {
        ECONOMY: 'Económico',
        STANDARD: 'Estándar',
        HIGH: 'Alta calidad',
      },
      tierLabels: {
        FREE: 'Gratis (FREE)',
        BASIC_GO: 'Básico / Go (BASIC_GO)',
        PLUS: 'Plus (PLUS)',
        PRO: 'Pro (PRO)',
      },
      preflightTitle: 'Estimador previo de sesión de voz',
      preflightModelLabel: 'Modelo de voz',
      preflightMinutesLabel: 'Duración solicitada (minutos)',
      preflightAction: 'Calcular cuota y excedente',
      preflightIncludedSplit: 'De la cuota incluida',
      preflightOverageSplit: 'Excedente de billetera',
      preflightEstimatedCost: 'Costo estimado de excedente',
      preflightWalletSufficient: 'Saldo de billetera suficiente',
      preflightWalletInsufficient: 'Saldo insuficiente para el excedente',
      preflightProviderBlocked: 'Aún no hay ningún adaptador de voz verificado conectado (la reserva devuelve HTTP 501 sin cargos).',
      dashboardCardTitle: 'Cuota móvil de voz',
      dashboardManageLink: 'Ver cuota',
      adminTitle: 'Control de políticas de cuota de voz (Admin)',
      adminSubtitle: 'Configura cuotas por nivel, ventana móvil, duración máxima, modelos permitidos y precio adicional',
      adminIncludedMinutes: 'Cuota incluida (min)',
      adminRollingHours: 'Ventana móvil (horas)',
      adminMaxSessionMinutes: 'Sesión máxima (min)',
      adminOveragePrice: 'Precio adicional (Toman/min)',
      adminAllowPaidOverage: 'Permitir excedente desde billetera',
      adminAllowedModels: 'Modelos de voz permitidos',
      adminSaveTier: 'Guardar política del nivel',
      adminSavedTier: 'Política del nivel actualizada',
      settingsSubscriptionSection: 'Nivel de suscripción y acceso de voz',
      settingsSubscriptionHint: 'Las cuotas y políticas de modelos de voz se configuran en el servidor y los administradores pueden ajustarlas.',
    },
    media: {
      sectionTitle: 'Cuotas independientes de generación de imagen y video',
      sectionSubtitle: 'Las cuotas de imagen y video son independientes entre sí y de la ventana de voz; los fallos no consumen cuota.',
      imageQuotaTitle: 'Generación de imágenes',
      videoQuotaTitle: 'Generación de video',
      remainingOfTotal: 'Restante del límite',
      unitsUnit: 'generaciones',
      usedUnitsLabel: 'Exitosas',
      reservedUnitsLabel: 'En curso',
      pendingReconciliationLabel: 'Pendiente de conciliación',
      resetPeriodLabel: 'Ciclo de reinicio independiente',
      nextResetLabel: 'Próximo reinicio',
      disabledForTier: 'Desactivado en el nivel actual hasta configuración del administrador',
      enabledForTier: 'Habilitado en el nivel actual',
      overageRateLabel: 'Precio adicional (billetera actual)',
      overageDisabled: 'Uso adicional desactivado para este nivel',
      engineReady: 'Motor verificado conectado',
      engineUnconfigured: 'Motor no conectado (sin salidas simuladas)',
      preflightImageAction: 'Estimar generación de imagen',
      preflightVideoAction: 'Estimar generación de video',
      preflightIncludedReady: 'Usa una unidad incluida del plan (costo: 0)',
      preflightRequiresOverage: 'Requiere cobro adicional desde la billetera actual',
      preflightEngineBlocked: 'No hay ningún motor de generación verificado conectado; la reserva devuelve HTTP 501 sin consumir cuota ni saldo.',
      snapshotsTitle: 'Historial de suscripciones e instantáneas de cuotas',
      snapshotsSubtitle: 'Registro inmutable de compras y cambios de nivel junto con sus cuotas exactas',
      snapshotsEmpty: 'Aún no hay instantáneas de suscripción registradas.',
      snapshotPurchaseAmount: 'Importe registrado',
      adminTitle: 'Políticas de cuota de imagen y video (Admin)',
      adminSubtitle: 'Configura independientemente activación, límites, periodos de reinicio y precios adicionales por nivel',
      adminImageSection: 'Cuota independiente de imagen',
      adminVideoSection: 'Cuota independiente de video',
      adminEnabledToggle: 'Habilitado en este nivel',
      adminQuotaLimit: 'Límite de generaciones exitosas',
      adminResetHours: 'Periodo de reinicio (horas)',
      adminOveragePrice: 'Precio adicional (Toman/uso)',
      adminAllowOverage: 'Permitir compras adicionales vía billetera',
      adminSaveButton: 'Guardar política de imagen y video',
      adminSavedMessage: 'Política de imagen y video guardada',
    },
    codeStudio: {
      title: 'AIinALL Code Studio',
      subtitle: 'Editor de código, agente IA de ingeniería, ejecución aislada de pruebas e integración controlada con GitHub',
      tierLockedTitle: 'Code Studio está habilitado para PLUS y PRO',
      tierLockedBody: 'Tu nivel de suscripción actual no incluye Code Studio. Actualiza a PLUS o PRO o ajusta las políticas en Configuración de administrador.',
      tierLockedCta: 'Abrir configuración de suscripción',
      newWorkspace: 'Nuevo proyecto',
      createWorkspaceTitle: 'Crear espacio de trabajo',
      workspaceNamePlaceholder: 'Nombre del proyecto (ej. invoice-service)',
      templateNodeBugfix: 'Plantilla Node.js real (error + prueba)',
      templatePythonTest: 'Plantilla Python real (unittest)',
      templateBlank: 'Espacio vacío',
      createAction: 'Crear proyecto',
      deleteWorkspace: 'Eliminar proyecto',
      uploadFiles: 'Subir archivos',
      exportBundle: 'Exportar proyecto (JSON)',
      sessionsQuota: 'Sesiones Agent (24h)',
      runsQuota: 'Ejecuciones Sandbox (24h)',
      workspacesQuota: 'Proyectos',
      tabFiles: 'Archivos',
      tabSearch: 'Buscar',
      tabMemory: 'Memoria',
      tabGitHub: 'GitHub',
      tabEditor: 'Editor',
      tabDiff: 'Cambios (Diff)',
      newFilePlaceholder: 'Ruta de archivo nuevo (ej. src/utils.mjs)',
      newFolderPlaceholder: 'Ruta de carpeta nueva',
      saveFile: 'Guardar archivo',
      searchPlaceholder: 'Buscar en los archivos del proyecto...',
      searchAction: 'Buscar',
      noSearchMatches: 'No se encontraron coincidencias.',
      agentTitle: 'Agente IA de programación',
      agentPromptPlaceholder: 'Describe el error, prueba fallida o cambio deseado...',
      agentRunButton: 'Analizar y proponer solución',
      agentQuickDiagnose: 'Diagnosticar y corregir prueba',
      agentModelLabel: 'Modelo de código conectado',
      agentRootCause: 'Causa raíz detectada',
      agentAnalysis: 'Análisis técnico',
      agentProposedEdits: 'Cambios propuestos (requieren aprobación)',
      agentApproveApply: 'Aprobar y aplicar cambios',
      agentDiscardPatch: 'Descartar propuesta',
      agentAlternativeStrategy: 'Estrategia alternativa si persiste el fallo',
      agentRecommendedCommands: 'Comandos recomendados',
      agentNoEdits: 'No se propusieron cambios de archivos.',
      researchTitle: 'Búsqueda técnica en vivo',
      researchPlaceholder: 'Buscar versiones de librerías o documentación oficial...',
      researchButton: 'Buscar documentación',
      researchCitations: 'Referencias verificadas',
      researchUnavailable: 'El servicio de búsqueda web no está conectado.',
      terminalTitle: 'Terminal Sandbox y pruebas',
      terminalCommandPlaceholder: 'Comando permitido (ej. node --test o node --check src/invoice.mjs)',
      terminalRun: 'Ejecutar',
      terminalQuickTest: 'Pruebas (node --test)',
      terminalQuickCheck: 'Sintaxis (node --check)',
      terminalQuickPython: 'Pruebas Python (unittest)',
      terminalExitCode: 'Código de salida',
      terminalDiagnostics: 'Diagnósticos',
      terminalPassed: 'APROBADO',
      terminalFailed: 'FALLIDO',
      memoryTechs: 'Tecnologías detectadas',
      memoryDecisions: 'Decisiones técnicas',
      memoryTasks: 'Tareas activas',
      memoryErrors: 'Historial de errores',
      memoryRevisions: 'Historial y reversión',
      memoryRollback: 'Revertir',
      memoryAddTaskPlaceholder: 'Añadir tarea a la memoria del proyecto...',
      githubConnect: 'Autorizar GitHub',
      githubDisconnect: 'Desconectar GitHub',
      githubConnectedAs: 'Conectado como',
      githubNotConfigured: 'Las credenciales OAuth de GitHub no están configuradas en el servidor.',
      githubImportRepo: 'Importar repositorio',
      githubIssuesTab: 'Issues y Pull Requests',
      githubBranchName: 'Rama de trabajo (nunca main)',
      githubCommitMsg: 'Mensaje de commit',
      githubCreatePrCheckbox: 'Crear Pull Request con mi confirmación explícita',
      githubPushAction: 'Enviar a rama de trabajo',
      githubMainProtectedNote: 'Los commits directos a main/master están bloqueados.',
      diffEmpty: 'No hay cambios propuestos para revisar aún.',
      adminTitle: 'Políticas de Code Studio (Admin)',
      adminSubtitle: 'Configura proyectos, cuotas diarias de Agent y Sandbox, tiempo límite y modelos permitidos por nivel',
      adminEnabled: 'Habilitar Code Studio',
      adminMaxWorkspaces: 'Máx. proyectos',
      adminMaxRepoMb: 'Tamaño máx. (MB)',
      adminSessionsPerDay: 'Sesiones Agent / 24h',
      adminRunsPerDay: 'Ejecuciones Sandbox / 24h',
      adminTimeoutSec: 'Tiempo límite (seg)',
      adminParallelTasks: 'Tareas paralelas',
      adminPriority: 'Prioridad',
      adminWebResearch: 'Búsqueda documental web',
      adminGitHub: 'Integración GitHub',
      adminSaveButton: 'Guardar política de Code Studio',
      adminSavedMessage: 'Política de Code Studio guardada',
    },
  },

  fr: {
    brandSubtitle: 'Passerelle IA multimodèle',
    nav: {
      welcome: 'Connexion',
      dashboard: 'Tableau de bord',
      chat: 'Chat IA',
      council: "Conseil d'Ingénierie",
      models: 'Modèles',
      compare: 'Comparer',
      wallet: 'Portefeuille',
      labs: 'Laboratoire du Futur',
      'code-studio': 'Code Studio',
      developer: 'Gestion API',
      'iranian-hub': 'Hub IA Iranien',
      'smart-advisor': 'Conseiller Coûts',
      ecosystem: 'Écosystème & Avis',
      settings: 'Profil et paramètres',
      admin: 'Centre de Contrôle Admin',
    },
    moreMenu: 'Plus',
    close: 'Fermer',
    loading: 'Chargement...',
    retry: 'Réessayer',
    save: 'Enregistrer',
    saving: 'Enregistrement...',
    saved: 'Enregistré',
    cancel: 'Annuler',
    currencyUnit: 'Toman',
    sessionExpiredBanner: 'Votre session a expiré ou n’est plus valide. Veuillez vous reconnecter.',
    memoryStorageNoticeTitle: 'PostgreSQL n’est pas connecté dans cet environnement',
    memoryStorageNoticeBody:
      'L’API fonctionne avec un stockage mémoire non persistant car DATABASE_URL est indisponible. L’intégration PostgreSQL est BLOQUÉE.',
    providerNotConnectedTitle: 'Fournisseur IA non encore connecté',
    providerNotConnectedBody:
      'Votre requête a été validée, routée et estimée côté serveur, mais aucun adaptateur fournisseur n’est configuré. Aucun solde n’a été débité.',
    profiles: {
      ECONOMY: { label: 'Économique', desc: 'Rapide et économique pour requêtes courantes' },
      BALANCED: { label: 'Équilibré', desc: 'Équilibre qualité, latence et coût maîtrisé' },
      QUALITY: { label: 'Haute qualité', desc: 'Raisonnement avancé et tâches spécialisées' },
    },
    welcome: {
      eyebrow: 'Plateforme IA multimodèle à coûts transparents',
      headline: 'Routage intelligent des modèles avec contrôle budgétaire auditable',
      subheadline:
        'Créez un vrai compte, maîtrisez votre portefeuille et vos plafonds, générez des clés API hachées côté serveur et vérifiez l’estimation avant exécution.',
      signInTab: 'Connexion',
      registerTab: 'Inscription',
      emailLabel: 'Adresse e-mail',
      passwordLabel: 'Mot de passe',
      passwordHint: '10 caractères minimum (hachage scrypt côté serveur)',
      displayNameLabel: 'Nom affiché',
      submitLogin: 'Se connecter',
      submitRegister: 'Créer le compte et le portefeuille',
      validationEmail: 'Veuillez saisir une adresse e-mail valide.',
      validationPassword: 'Le mot de passe doit contenir au moins 10 caractères.',
      validationName: 'Le nom affiché doit contenir au moins 2 caractères.',
      pillars: [
        {
          title: 'Grand livre en partie double entier',
          detail: 'Tous les montants IRR_TOMAN utilisent BigInt sans erreur de virgule flottante.',
        },
        {
          title: 'Transparence des fournisseurs IA',
          detail: 'Aucune réponse IA factice ; un fournisseur non configuré renvoie HTTP 501.',
        },
        {
          title: 'Interface en 5 langues (RTL & LTR)',
          detail: 'Persan et arabe en RTL ; anglais, espagnol et français en LTR.',
        },
      ],
    },
    dashboard: {
      title: 'Tableau de bord',
      walletAvailable: 'Solde disponible',
      walletReserved: 'Montant réservé',
      usageRequests: 'Entrées d’usage',
      usageTokens: 'Total de jetons enregistrés',
      openWallet: 'Ouvrir le portefeuille',
      composerTitle: 'Envoyer vers le Chat IA',
      quickAccess: 'Accès rapide',
      systemStatusTitle: 'État réel du serveur (/api/v1/health)',
      storageLabel: 'Stockage',
      providerLabel: 'Fournisseur IA',
      authoritativeDb: 'PostgreSQL autoritatif',
      nonPersistentFallback: 'Mémoire temporaire (PostgreSQL indisponible)',
      providerUnconfigured: 'Non configuré (501)',
      providerConnected: 'Connecté',
    },
    composer: {
      placeholder: 'Rédigez votre requête dans votre langue d’origine...',
      comparePlaceholder: 'Saisissez une requête unique pour comparer deux modèles...',
      estimatedWorstCase: 'Coût maximal estimé',
      inputTokens: 'Jetons d’entrée',
      maxOutputTokens: 'Sortie max.',
      attachImage: 'Joindre une image',
      send: 'Envoyer au serveur',
      stop: 'Annuler',
      selectModel: 'Modèle',
      noModelsLoaded: 'Aucun modèle actif chargé depuis le serveur',
    },
    chat: {
      title: 'Espace Chat IA',
      subtitle: 'Connecté à POST /api/v1/chat avec Idempotency-Key et estimation serveur',
      clearThread: 'Effacer l’affichage',
      emptyTitle: 'Prêt à envoyer des requêtes au serveur',
      emptyBody:
        'Votre requête est transmise directement dans sa langue d’origine à POST /api/v1/chat sans traduction payante. Tant qu’aucun fournisseur n’est connecté, le preflight réel et HTTP 501 s’affichent.',
      copy: 'Copier',
      copied: 'Copié',
      stopRequest: 'Annuler',
      preflightHeading: 'Résultat preflight réel du serveur',
      resolvedModel: 'Modèle résolu',
      estimatedCost: 'Estimation maximale',
      correlationId: 'ID de corrélation',
      statusProviderUnavailable: 'Fournisseur non connecté (HTTP 501)',
      statusError: 'Erreur serveur',
      statusAborted: 'Requête annulée par l’utilisateur',
    },
    models: {
      title: 'Sélection des modèles et tarifs réels',
      subtitle: 'Modèles actifs et PricingVersion chargés directement depuis GET /api/v1/models.',
      filterAll: 'Tous',
      inputRate: 'Entrée',
      outputRate: 'Sortie',
      overheadRate: 'Frais par requête',
      contextLabel: 'Contexte',
      visionSupported: 'Vision prise en charge',
      textOnly: 'Texte uniquement',
      selectActive: 'Définir comme modèle actif',
      selectedActive: 'Modèle actif',
      per1M: 'Toman / 1M jetons',
      emptyState: 'Aucun modèle actif renvoyé par le serveur.',
    },
    compare: {
      title: 'Comparaison de deux modèles',
      subtitle: 'Connecté à POST /api/v1/compare pour validation et estimation double sur demande.',
      modelALabel: 'Premier modèle',
      modelBLabel: 'Second modèle',
      runCompare: 'Soumettre la comparaison',
      distinctError: 'Veuillez choisir deux modèles différents.',
      emptyPromptError: 'Veuillez saisir une requête à comparer.',
      totalEstimate: 'Estimation maximale cumulée',
      candidateEstimate: 'Estimation du modèle',
      providerUnavailableNote:
        'Les deux modèles ont été validés et estimés par le serveur, mais aucun fournisseur IA n’est connecté (HTTP 501). Aucun solde n’a été débité.',
      emptyTitle: 'Comparaison déclenchée par l’utilisateur',
      emptyBody: 'Sélectionnez deux modèles distincts et soumettez une requête pour inspecter les estimations du serveur.',
    },
    wallet: {
      title: 'Portefeuille et grand livre',
      subtitle: 'Données réelles de GET /api/v1/wallet et GET /api/v1/transactions',
      availableBalance: 'Solde disponible',
      reservedHold: 'Montant réservé',
      monthlyCapTitle: 'Plafond mensuel (Toman)',
      monthlyCapPlaceholder: 'ex. 500000 (vide = illimité)',
      monthlyCapNone: 'Aucun plafond défini',
      saveCap: 'Enregistrer le plafond',
      depositNoticeTitle: 'Les dépôts réels ne sont pas encore disponibles',
      depositNoticeBody:
        'Aucun prestataire de paiement n’est connecté dans Script 03. Aucune recharge simulée n’est autorisée.',
      transactionsTitle: 'Transactions du grand livre en partie double',
      emptyTransactions: 'Aucune transaction financière n’a encore été enregistrée.',
      filterAll: 'Toutes',
      filterCredit: 'Crédit / Libération',
      filterDebit: 'Réservation / Règlement',
      txTypes: {
        TOPUP: 'Recharge',
        RESERVE_HOLD: 'Réservation temporaire',
        SETTLE_CHARGE: 'Règlement d’usage',
        RELEASE_HOLD: 'Libération de réserve',
        RECONCILIATION_ADJUSTMENT: 'Ajustement de réconciliation',
      },
    },
    developer: {
      title: 'Gestion des clés API développeur',
      subtitle: 'Connecté à /api/v1/api-keys et /api/v1/usage avec hachage côté serveur',
      createKeyHeading: 'Créer une nouvelle clé API',
      keyNameLabel: 'Nom de la clé / projet',
      keyNamePlaceholder: 'ex. Automation Bot',
      rateLimitLabel: 'Limite de débit (req / min)',
      spendCapLabel: 'Plafond de la clé (Toman)',
      createKeyButton: 'Créer la clé sur le serveur',
      oneTimeSecretTitle: 'Votre clé secrète (affichée une seule fois)',
      oneTimeSecretWarning:
        'Cette clé ne sera plus jamais affichée ; seul son hash HMAC-SHA256 est conservé sur le serveur. Copiez-la immédiatement.',
      keysListTitle: 'Vos clés API',
      emptyKeys: 'Vous n’avez pas encore créé de clé API.',
      pauseKey: 'Mettre en pause',
      activateKey: 'Activer',
      revokeKey: 'Révoquer',
      spentOfCap: 'Consommé / plafond',
      rpmUnit: 'RPM',
      statusLabels: { ACTIVE: 'Active', PAUSED: 'En pause', REVOKED: 'Révoquée' },
      usageSectionTitle: 'Usage enregistré (/api/v1/usage)',
      emptyUsage: 'Aucun enregistrement d’usage pour le moment.',
      curlHeading: 'Modèle de requête API',
    },
    settings: {
      title: 'Profil et paramètres',
      subtitle: 'Connecté à GET/PATCH /api/v1/users/me et POST /api/v1/auth/logout',
      profileSection: 'Profil du compte',
      displayNameLabel: 'Nom affiché',
      emailLabel: 'E-mail du compte',
      rolesLabel: 'Rôles RBAC',
      languageSection: 'Langue de l’interface (5 langues approuvées)',
      languageHint: 'Votre choix est conservé dans votre profil serveur et votre navigateur.',
      aiLanguageNote:
        'La localisation de l’interface est distincte de la capacité linguistique du modèle IA ; vos requêtes sont transmises dans leur langue d’origine.',
      routingSection: 'Routage par défaut et plafond de jetons',
      maxTokensLabel: 'Nombre maximal de jetons de sortie par défaut',
      pwaSection: 'Installation PWA et confidentialité hors ligne',
      pwaPrivacyNote:
        '/api/*, conversations, portefeuille et jetons de session ne sont jamais mis en cache par le Service Worker.',
      installApp: 'Installer TAVANA AI',
      installedLabel: 'Exécution en mode autonome installé',
      iosInstallHint: 'Dans Safari, touchez Partager puis « Sur l’écran d’accueil ».',
      logout: 'Se déconnecter',
    },
    offline: {
      title: 'Vous êtes hors ligne',
      detail: 'Les requêtes API nécessitent une connexion ; les données privées ne sont jamais mises en cache.',
    },
    voice: {
      sectionTitle: 'Quotas vocaux par palier et fenêtre glissante 24 h',
      sectionSubtitle: 'Allocation vocale selon votre abonnement et dépassement facturé directement via le même portefeuille',
      currentTierLabel: 'Palier d’abonnement actuel',
      includedAllowanceLabel: 'Quota inclus dans la fenêtre',
      usedMinutesLabel: 'Utilisé sur la fenêtre active',
      reservedMinutesLabel: 'Actuellement réservé',
      remainingMinutesLabel: 'Minutes restantes',
      minutesUnit: 'min',
      hoursUnit: 'h',
      rollingWindowLabel: 'Fenêtre glissante',
      nextResetLabel: 'Prochaine libération du quota',
      noActiveWindowUsage: 'Quota complet disponible — aucun usage actif dans la fenêtre',
      maxSessionLabel: 'Durée max. par session',
      overageSectionTitle: 'Usage vocal supplémentaire via le portefeuille existant',
      overageRateLabel: 'Tarif supplémentaire par minute',
      overageWalletNote: 'Une fois le quota inclus épuisé, les minutes supplémentaires sont facturées de façon atomique sur ce même portefeuille.',
      overageDisabledNote: 'Le dépassement payant est désactivé pour ce palier.',
      modelsSectionTitle: 'Accès aux modèles vocaux et vérification d’adaptateur',
      modelAllowed: 'Autorisé sur votre palier',
      modelRestricted: 'Palier supérieur requis',
      modelProviderReady: 'Adaptateur vérifié',
      modelProviderUnconfigured: 'Fournisseur non configuré',
      qualityLabels: {
        ECONOMY: 'Économique',
        STANDARD: 'Standard',
        HIGH: 'Haute qualité',
      },
      tierLabels: {
        FREE: 'Gratuit (FREE)',
        BASIC_GO: 'Basique / Go (BASIC_GO)',
        PLUS: 'Plus (PLUS)',
        PRO: 'Pro (PRO)',
      },
      preflightTitle: 'Estimateur préalable de session vocale',
      preflightModelLabel: 'Modèle vocal',
      preflightMinutesLabel: 'Durée demandée (minutes)',
      preflightAction: 'Calculer quota et dépassement',
      preflightIncludedSplit: 'Sur le quota inclus',
      preflightOverageSplit: 'Dépassement portefeuille',
      preflightEstimatedCost: 'Coût de dépassement estimé',
      preflightWalletSufficient: 'Solde du portefeuille suffisant',
      preflightWalletInsufficient: 'Solde insuffisant pour le dépassement',
      preflightProviderBlocked: 'Aucun adaptateur vocal vérifié n’est connecté (une réservation renvoie HTTP 501 sans débit).',
      dashboardCardTitle: 'Quota vocal glissant',
      dashboardManageLink: 'Détails du quota',
      adminTitle: 'Gestion des politiques vocales (Admin)',
      adminSubtitle: 'Configurez les quotas par palier, fenêtre glissante, durée maximale, modèles autorisés et tarif supplémentaire',
      adminIncludedMinutes: 'Quota inclus (min)',
      adminRollingHours: 'Fenêtre glissante (heures)',
      adminMaxSessionMinutes: 'Session max. (min)',
      adminOveragePrice: 'Tarif supplémentaire (Toman/min)',
      adminAllowPaidOverage: 'Autoriser le dépassement via portefeuille',
      adminAllowedModels: 'Modèles vocaux autorisés',
      adminSaveTier: 'Enregistrer la politique',
      adminSavedTier: 'Politique du palier mise à jour',
      settingsSubscriptionSection: 'Palier d’abonnement et droits vocaux',
      settingsSubscriptionHint: 'Les quotas vocaux et politiques de modèles sont configurés côté serveur et modifiables par les administrateurs.',
    },
    media: {
      sectionTitle: 'Quotas indépendants de génération d’images et de vidéos',
      sectionSubtitle: 'Les quotas image et vidéo sont indépendants l’un de l’autre et de la fenêtre vocale ; un échec ne consomme aucun quota.',
      imageQuotaTitle: 'Génération d’images',
      videoQuotaTitle: 'Génération de vidéos',
      remainingOfTotal: 'Restant sur le quota',
      unitsUnit: 'générations',
      usedUnitsLabel: 'Réussies',
      reservedUnitsLabel: 'En cours',
      pendingReconciliationLabel: 'En attente de réconciliation',
      resetPeriodLabel: 'Cycle de réinitialisation indépendant',
      nextResetLabel: 'Prochaine réinitialisation',
      disabledForTier: 'Désactivé sur ce palier jusqu’à configuration admin',
      enabledForTier: 'Activé sur ce palier',
      overageRateLabel: 'Tarif supplémentaire (portefeuille existant)',
      overageDisabled: 'Dépassement payant désactivé pour ce palier',
      engineReady: 'Moteur de génération vérifié connecté',
      engineUnconfigured: 'Moteur non connecté (aucune génération factice)',
      preflightImageAction: 'Estimer une image',
      preflightVideoAction: 'Estimer une vidéo',
      preflightIncludedReady: 'Utilise une unité incluse (coût portefeuille : 0)',
      preflightRequiresOverage: 'Nécessite un débit sur le portefeuille existant',
      preflightEngineBlocked: 'Aucun moteur de génération vérifié n’est connecté ; toute demande renvoie HTTP 501 sans débit.',
      snapshotsTitle: 'Historique d’abonnement et instantanés de droits',
      snapshotsSubtitle: 'Journal immuable des achats et changements de palier avec les quotas exacts associés',
      snapshotsEmpty: 'Aucun instantané d’abonnement enregistré.',
      snapshotPurchaseAmount: 'Montant enregistré',
      adminTitle: 'Politiques de quotas image et vidéo (Admin)',
      adminSubtitle: 'Configurez séparément l’activation, les limites, les périodes de réinitialisation et les tarifs supplémentaires par palier',
      adminImageSection: 'Quota image indépendant',
      adminVideoSection: 'Quota vidéo indépendant',
      adminEnabledToggle: 'Activé pour ce palier',
      adminQuotaLimit: 'Limite de générations réussies',
      adminResetHours: 'Période de réinitialisation (heures)',
      adminOveragePrice: 'Tarif supplémentaire (Toman/unité)',
      adminAllowOverage: 'Autoriser l’achat via le portefeuille',
      adminSaveButton: 'Enregistrer la politique média',
      adminSavedMessage: 'Politique image et vidéo enregistrée',
    },
    codeStudio: {
      title: 'AIinALL Code Studio',
      subtitle: 'Éditeur de code intégré, agent IA d’ingénierie, exécution isolée des tests et intégration GitHub contrôlée',
      tierLockedTitle: 'Code Studio est activé pour les paliers PLUS et PRO',
      tierLockedBody: 'Votre palier actuel n’inclut pas Code Studio. Passez à PLUS ou PRO ou ajustez les politiques dans les paramètres administrateur.',
      tierLockedCta: 'Ouvrir les paramètres d’abonnement',
      newWorkspace: 'Nouveau projet',
      createWorkspaceTitle: 'Créer un espace de code',
      workspaceNamePlaceholder: 'Nom du projet (ex. invoice-service)',
      templateNodeBugfix: 'Modèle Node.js réel (bug + test)',
      templatePythonTest: 'Modèle Python réel (unittest)',
      templateBlank: 'Projet vide',
      createAction: 'Créer le projet',
      deleteWorkspace: 'Supprimer le projet',
      uploadFiles: 'Importer des fichiers',
      exportBundle: 'Exporter le projet (JSON)',
      sessionsQuota: 'Sessions Agent (24h)',
      runsQuota: 'Exécutions Sandbox (24h)',
      workspacesQuota: 'Projets',
      tabFiles: 'Fichiers',
      tabSearch: 'Recherche',
      tabMemory: 'Mémoire',
      tabGitHub: 'GitHub',
      tabEditor: 'Éditeur',
      tabDiff: 'Différence (Diff)',
      newFilePlaceholder: 'Nouveau fichier (ex. src/utils.mjs)',
      newFolderPlaceholder: 'Nouveau dossier',
      saveFile: 'Enregistrer',
      searchPlaceholder: 'Rechercher dans les fichiers du projet...',
      searchAction: 'Rechercher',
      noSearchMatches: 'Aucun résultat trouvé.',
      agentTitle: 'Agent IA de codage',
      agentPromptPlaceholder: 'Décrivez le bug, le test en échec ou le refactoring souhaité...',
      agentRunButton: 'Analyser et proposer un correctif',
      agentQuickDiagnose: 'Diagnostiquer et corriger le test',
      agentModelLabel: 'Modèle de code connecté',
      agentRootCause: 'Cause racine identifiée',
      agentAnalysis: 'Analyse technique',
      agentProposedEdits: 'Modifications proposées (approbation requise)',
      agentApproveApply: 'Approuver et appliquer',
      agentDiscardPatch: 'Rejeter la proposition',
      agentAlternativeStrategy: 'Stratégie alternative si le test échoue encore',
      agentRecommendedCommands: 'Commandes de vérification recommandées',
      agentNoEdits: 'Aucune modification de fichier proposée.',
      researchTitle: 'Recherche documentaire en direct',
      researchPlaceholder: 'Rechercher des versions de bibliothèques ou une doc officielle...',
      researchButton: 'Rechercher',
      researchCitations: 'Sources vérifiées',
      researchUnavailable: 'Le service de recherche web n’est pas connecté.',
      terminalTitle: 'Terminal Sandbox et résultats de tests',
      terminalCommandPlaceholder: 'Commande autorisée (ex. node --test ou node --check src/invoice.mjs)',
      terminalRun: 'Exécuter',
      terminalQuickTest: 'Tests (node --test)',
      terminalQuickCheck: 'Syntaxe (node --check)',
      terminalQuickPython: 'Tests Python (unittest)',
      terminalExitCode: 'Code de sortie',
      terminalDiagnostics: 'Diagnostics',
      terminalPassed: 'RÉUSSI',
      terminalFailed: 'ÉCHOUÉ',
      memoryTechs: 'Technologies détectées',
      memoryDecisions: 'Décisions techniques',
      memoryTasks: 'Tâches actives',
      memoryErrors: 'Historique des erreurs',
      memoryRevisions: 'Historique et restauration',
      memoryRollback: 'Restaurer',
      memoryAddTaskPlaceholder: 'Ajouter une tâche à la mémoire du projet...',
      githubConnect: 'Autoriser GitHub',
      githubDisconnect: 'Déconnecter GitHub',
      githubConnectedAs: 'Connecté en tant que',
      githubNotConfigured: 'Les identifiants GitHub OAuth ne sont pas configurés sur ce serveur.',
      githubImportRepo: 'Importer un dépôt',
      githubIssuesTab: 'Issues et Pull Requests',
      githubBranchName: 'Branche de travail (jamais main)',
      githubCommitMsg: 'Message de commit',
      githubCreatePrCheckbox: 'Créer également une Pull Request avec ma confirmation explicite',
      githubPushAction: 'Pousser vers la branche',
      githubMainProtectedNote: 'L’écriture directe sur main/master est bloquée.',
      diffEmpty: 'Aucun diff actif à examiner pour le moment.',
      adminTitle: 'Politiques Code Studio (Admin)',
      adminSubtitle: 'Configurez les limites de projets, quotas quotidiens Agent/Sandbox, délais et modèles autorisés par palier',
      adminEnabled: 'Activer Code Studio',
      adminMaxWorkspaces: 'Max. projets',
      adminMaxRepoMb: 'Taille max. (Mo)',
      adminSessionsPerDay: 'Sessions Agent / 24h',
      adminRunsPerDay: 'Exécutions Sandbox / 24h',
      adminTimeoutSec: 'Délai max. (sec)',
      adminParallelTasks: 'Tâches parallèles',
      adminPriority: 'Priorité',
      adminWebResearch: 'Recherche documentaire web',
      adminGitHub: 'Intégration GitHub',
      adminSaveButton: 'Enregistrer la politique Code Studio',
      adminSavedMessage: 'Politique Code Studio enregistrée',
    },
  },
};

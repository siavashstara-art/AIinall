import type { DataStore, SubscriptionTierCode } from '../database/types.js';
import type { IranianMediaConnectorService } from '../iranian-ai-hub/media-connectors.js';
import type { ProviderRegistry } from '../providers/contracts.js';

export interface CreativeServiceCapabilityView {
  code: 'image-generation' | 'video-generation' | 'music-studio' | 'video-translation' | 'smart-dubbing';
  pillar: 'AI_SERVICES';
  titleFa: string;
  titleEn: string;
  descriptionFa: string;
  descriptionEn: string;
  minTier: 'PLUS' | 'PRO';
  entitledForUser: boolean;
  runtimeStatus: 'READY' | 'NOT_CONNECTED' | 'DISABLED_FOR_TIER';
  runtimeNoteFa: string;
  runtimeNoteEn: string;
  quotaLimit: number | null;
  quotaUnit: string | null;
  basicCapabilities: string[];
  advancedProCapabilities: string[];
  consentRequired: boolean;
}

export async function buildCreativeServicesView(deps: {
  store: DataStore;
  providers: ProviderRegistry;
  mediaConnectors: IranianMediaConnectorService;
  userTier: SubscriptionTierCode;
}): Promise<{
  userTier: SubscriptionTierCode;
  services: CreativeServiceCapabilityView[];
}> {
  const { store, providers, mediaConnectors, userTier } = deps;
  const mediaPolicy = await store.findMediaTierPolicy(userTier);
  const isPlusOrHigher = userTier === 'PLUS' || userTier === 'PRO';
  const isPro = userTier === 'PRO';

  const imgAdapters = providers.listVerifiedMediaAdapters('IMAGE');
  const vidAdapters = providers.listVerifiedMediaAdapters('VIDEO');
  const connectors = mediaConnectors.listConnectors();
  const hasHealthyMediaConnector = connectors.some((c) => c.lastHealthStatus === 'HEALTHY');

  const imageEnabled = Boolean(mediaPolicy?.imageEnabled);
  const videoEnabled = Boolean(mediaPolicy?.videoEnabled);

  const services: CreativeServiceCapabilityView[] = [
    {
      code: 'image-generation',
      pillar: 'AI_SERVICES',
      titleFa: 'تولید تصویر هوش مصنوعی',
      titleEn: 'AI Image Generation',
      descriptionFa: 'سهمیه‌بندی مرکزی سمت سرور: در پلن رایگان غیرفعال، در Plus محدود و در Pro با سهمیه بالاتر.',
      descriptionEn: 'Centrally enforced server-side quotas: disabled on Free, quota-limited on Plus, expanded on Pro.',
      minTier: 'PLUS',
      entitledForUser: imageEnabled,
      runtimeStatus: !imageEnabled
        ? 'DISABLED_FOR_TIER'
        : imgAdapters.length > 0 || hasHealthyMediaConnector
          ? 'READY'
          : 'NOT_CONNECTED',
      runtimeNoteFa: !imageEnabled
        ? 'در پلن فعلی غیرفعال است (نیازمند ارتقا به Plus یا Pro).'
        : imgAdapters.length > 0 || hasHealthyMediaConnector
          ? `${imgAdapters.length} آداپتور تصویر متصل است.`
          : 'سهمیه پلن فعال است اما هنوز هیچ آداپتور تصویر زنده متصل نشده (خروجی جعلی تولید نمی‌شود).',
      runtimeNoteEn: !imageEnabled
        ? 'Disabled on your current tier (upgrade to Plus or Pro).'
        : imgAdapters.length > 0 || hasHealthyMediaConnector
          ? `${imgAdapters.length} image adapter(s) connected.`
          : 'Quota entitled, awaiting live image provider connection (no simulated output).',
      quotaLimit: mediaPolicy?.imageQuotaLimit ?? 0,
      quotaUnit: 'images / cycle',
      basicCapabilities: ['Text-to-image (quota-based)'],
      advancedProCapabilities: ['Higher quota', 'Broader eligible models', 'Priority processing'],
      consentRequired: false,
    },
    {
      code: 'video-generation',
      pillar: 'AI_SERVICES',
      titleFa: 'تولید ویدیو هوش مصنوعی',
      titleEn: 'AI Video Generation',
      descriptionFa: 'سهمیه‌بندی مرکزی سمت سرور: در پلن رایگان غیرفعال، در Plus محدود و در Pro با سهمیه بالاتر.',
      descriptionEn: 'Centrally enforced server-side quotas: disabled on Free, quota-limited on Plus, expanded on Pro.',
      minTier: 'PLUS',
      entitledForUser: videoEnabled,
      runtimeStatus: !videoEnabled
        ? 'DISABLED_FOR_TIER'
        : vidAdapters.length > 0 || hasHealthyMediaConnector
          ? 'READY'
          : 'NOT_CONNECTED',
      runtimeNoteFa: !videoEnabled
        ? 'در پلن فعلی غیرفعال است (نیازمند ارتقا به Plus یا Pro).'
        : vidAdapters.length > 0 || hasHealthyMediaConnector
          ? `${vidAdapters.length} آداپتور ویدیو متصل است.`
          : 'سهمیه پلن فعال است اما هنوز آداپتور ویدیو زنده متصل نشده (خروجی جعلی تولید نمی‌شود).',
      runtimeNoteEn: !videoEnabled
        ? 'Disabled on your current tier (upgrade to Plus or Pro).'
        : vidAdapters.length > 0 || hasHealthyMediaConnector
          ? `${vidAdapters.length} video adapter(s) connected.`
          : 'Quota entitled, awaiting live video provider connection (no simulated output).',
      quotaLimit: mediaPolicy?.videoQuotaLimit ?? 0,
      quotaUnit: 'videos / cycle',
      basicCapabilities: ['Short video generation (quota-based)'],
      advancedProCapabilities: ['Higher quota', 'Longer eligible durations', 'Priority queue'],
      consentRequired: false,
    },
    {
      code: 'music-studio',
      pillar: 'AI_SERVICES',
      titleFa: 'استودیو موسیقی AI',
      titleEn: 'AI Music Studio',
      descriptionFa: 'قابلیت‌های پایه در Plus (حذف وکال و جداسازی ساز) و تولید کامل آهنگ و بیت در Pro.',
      descriptionEn: 'Vocal Remover & stem extraction in Plus; Beat Maker, Song Creator & arrangement in Pro.',
      minTier: 'PLUS',
      entitledForUser: isPlusOrHigher,
      runtimeStatus: !isPlusOrHigher
        ? 'DISABLED_FOR_TIER'
        : hasHealthyMediaConnector
          ? 'READY'
          : 'NOT_CONNECTED',
      runtimeNoteFa: !isPlusOrHigher
        ? 'نیازمند اشتراک Plus (پایه) یا Pro (پیشرفته).'
        : 'موتور صوتی فقط پس از اتصال آداپتور رسمی یا self-hosted خروجی نهایی برمی‌گرداند.',
      runtimeNoteEn: !isPlusOrHigher
        ? 'Requires Plus (basic) or Pro (advanced).'
        : 'Requires connected audio/music provider or self-hosted engine; no placeholder audio returned.',
      quotaLimit: null,
      quotaUnit: null,
      basicCapabilities: ['Vocal Remover', 'Vocal separation', 'Instrumental extraction'],
      advancedProCapabilities: ['AI Beat Maker', 'AI Song Creator', 'Style, tempo & rhythm control', 'Instrumentation & alternative versions'],
      consentRequired: false,
    },
    {
      code: 'video-translation',
      pillar: 'AI_SERVICES',
      titleFa: 'استودیو ترجمه و زیرنویس ویدیو',
      titleEn: 'AI Video Translation Studio',
      descriptionFa: 'تشخیص زبان، تبدیل گفتار به متن، ترجمه، همگام‌سازی و خروجی SRT/VTT و زیرنویس چسبیده (MP4).',
      descriptionEn: 'Language detection, STT, translation, timing sync, manual subtitle editing, SRT/VTT export, and burned-in MP4.',
      minTier: 'PRO',
      entitledForUser: isPro,
      runtimeStatus: !isPro
        ? 'DISABLED_FOR_TIER'
        : hasHealthyMediaConnector
          ? 'READY'
          : 'NOT_CONNECTED',
      runtimeNoteFa: !isPro
        ? 'ویژه اشتراک حرفه‌ای Pro.'
        : 'آماده اتصال به موتور Whisper/FFmpeg یا سرویس ایرانی مجاز.',
      runtimeNoteEn: !isPro
        ? 'Pro subscription required.'
        : 'Ready to bind to a verified Whisper/FFmpeg worker or commercial provider.',
      quotaLimit: null,
      quotaUnit: null,
      basicCapabilities: [],
      advancedProCapabilities: ['Language detection & STT', 'SRT / VTT export', 'Manual subtitle editing', 'Burned-in font/size/color MP4'],
      consentRequired: false,
    },
    {
      code: 'smart-dubbing',
      pillar: 'AI_SERVICES',
      titleFa: 'دوبله هوشمند ویدیو (با رضایت صدا)',
      titleEn: 'AI Smart Dubbing',
      descriptionFa: 'تشخیص گفتار، ترجمه، تولید صدای زبان مقصد، همگام‌سازی و میکس — حفظ هویت صوتی منوط به رضایت صریح است.',
      descriptionEn: 'Speech recognition, translation, target-language voice synthesis, timing sync, and mixing. Explicit consent required for voice identity preservation.',
      minTier: 'PRO',
      entitledForUser: isPro,
      runtimeStatus: !isPro
        ? 'DISABLED_FOR_TIER'
        : hasHealthyMediaConnector
          ? 'READY'
          : 'NOT_CONNECTED',
      runtimeNoteFa: !isPro
        ? 'ویژه اشتراک حرفه‌ای Pro.'
        : 'حفظ هویت صوتی بدون تأیید رضایت صاحب صدا مسدود است.',
      runtimeNoteEn: !isPro
        ? 'Pro subscription required.'
        : 'Voice identity preservation requires explicit recorded owner consent.',
      quotaLimit: null,
      quotaUnit: null,
      basicCapabilities: [],
      advancedProCapabilities: ['Multi-language dubbing', 'Timing sync & voice selection', 'Audio mixing & export', 'Mandatory voice-consent guard'],
      consentRequired: true,
    },
  ];

  return { userTier, services };
}

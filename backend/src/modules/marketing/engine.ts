import { GoogleGenAI } from '@google/genai';
import type {
  MarketingAssetType,
  MarketingCampaignScenario,
  MarketingCampaignScenarioScene,
  WatermarkPlacement,
  WatermarkStyle,
} from '../database/types.js';

export interface CampaignIntakeRequest {
  businessName: string;
  businessCategory: string;
  targetAudience: string;
  campaignGoal: string;
  userPrompt: string;
  targetFormat?: MarketingAssetType;
  preferredDurationSec?: number;
  locale?: string;
}

export interface WatermarkOptions {
  enabled: boolean;
  text: string;
  placement: WatermarkPlacement;
  style: WatermarkStyle;
  opacityPercent: number;
  scalePercent: number;
}

export interface GeneratedAssetPreview {
  mediaUrl: string;
  mediaUrlClean: string;
  thumbnailUrl: string;
  aspectRatio: string;
  actualDurationSec: number;
  visualPrompt: string;
  voiceoverScript: string;
  captionText: string;
  hashtags: string[];
  ctaText: string;
  watermarkApplied: boolean;
}

/**
 * AIinALL Branded Marketing Agent Engine
 * Orchestrates multi-model scenario generation, scene breakdown, video duration
 * management, and watermarking under the unified AIinALL brand identity.
 */
export class MarketingEngine {
  private genai: GoogleGenAI | null = null;

  constructor() {
    const apiKey = process.env.GEMINI_API_KEY;
    if (apiKey && apiKey.trim().length > 0) {
      try {
        this.genai = new GoogleGenAI();
      } catch {
        this.genai = null;
      }
    }
  }

  /**
   * Generates intelligent, branded marketing campaign scenarios and scene breakdowns.
   */
  public async generateCampaignBrief(
    intake: CampaignIntakeRequest,
  ): Promise<{
    title: string;
    briefSummary: string;
    scenarios: MarketingCampaignScenario[];
  }> {
    // If Gemini API is available, generate dynamic branded scenarios
    if (this.genai) {
      try {
        const scenarios = await this.generateWithGemini(intake);
        if (scenarios && scenarios.length > 0) {
          return {
            title: `کمپین تبلیغاتی ${intake.businessName} — ${intake.campaignGoal}`,
            briefSummary: `استراتژی محتوایی چندرسانه‌ای طراحی شده توسط عامل تبلیغاتی هوشمند AIinALL برای ${intake.businessName} با تمرکز بر مخاطبان ${intake.targetAudience}.`,
            scenarios,
          };
        }
      } catch (err) {
        // Fall back gracefully to deterministic Persian synthesis
        console.warn('[MarketingEngine] Gemini API scenario generation failed, using deterministic fallback:', err);
      }
    }

    return this.generateDeterministicBrief(intake);
  }

  private async generateWithGemini(
    intake: CampaignIntakeRequest,
  ): Promise<MarketingCampaignScenario[]> {
    if (!this.genai) return [];

    const systemPrompt = `You are the AIinALL Marketing Agent, an elite AI advertising and content production strategist.
Brand Identity: You represent "AIinALL" exclusively. Never mention underlying third-party provider names (e.g. OpenAI, Google, Anthropic).
Language: Persian (Farsi) with modern commercial copywriting, sharp hooks, persuasive storytelling, and call-to-actions.
Task: Create 3 tailored commercial scenarios for the user's business with scene breakdowns, visual prompts for 9:16 vertical video, voiceover scripts in natural Persian, captions, and hashtags.

Output JSON format strictly matching this schema:
[
  {
    "id": "scenario-1",
    "title": "Title in Persian",
    "concept": "Core angle (e.g. Teaser / Problem-Solution / Testimonial)",
    "goal": "Specific goal",
    "targetFormat": "REEL" | "STORY" | "IMAGE_POST" | "VIDEO_AD",
    "voiceoverFullScript": "Complete Persian voiceover text",
    "caption": "Captivating Instagram caption with emoji and hook",
    "hashtags": ["#tag1", "#tag2", "#tag3", "#tag4", "#tag5"],
    "cta": "Direct call to action",
    "estimatedPoints": 4,
    "scenes": [
      {
        "sceneNumber": 1,
        "durationSec": 5,
        "visualPrompt": "Detailed cinematic visual scene description",
        "voiceoverText": "Spoken line for scene 1",
        "cameraMovement": "Camera directive",
        "soundEffect": "Audio ambiance"
      }
    ]
  }
]`;

    const userPrompt = `Business: ${intake.businessName}
Category: ${intake.businessCategory}
Target Audience: ${intake.targetAudience}
Campaign Goal: ${intake.campaignGoal}
Specific Brief: ${intake.userPrompt}
Preferred Duration: ${intake.preferredDurationSec ?? 30} seconds
Format: ${intake.targetFormat ?? 'REEL'}`;

    const response = await this.genai.models.generateContent({
      model: 'models/gemini-flash-latest',
      contents: userPrompt,
      config: {
        systemInstruction: systemPrompt,
        responseMimeType: 'application/json',
      },
    });

    const text = response.text?.trim();
    if (!text) return [];

    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((s, idx) => ({
          id: s.id || `scenario-${idx + 1}`,
          title: s.title || `سناریو ${idx + 1}`,
          concept: s.concept || 'کمپین تبلیغاتی',
          goal: s.goal || intake.campaignGoal,
          targetFormat: (s.targetFormat as MarketingAssetType) || intake.targetFormat || 'REEL',
          voiceoverFullScript: s.voiceoverFullScript || '',
          caption: s.caption || '',
          hashtags: Array.isArray(s.hashtags) ? s.hashtags : ['#AIinALL', '#تبلیغات'],
          cta: s.cta || 'همین حالا ثبت سفارش کنید',
          estimatedPoints: typeof s.estimatedPoints === 'number' ? s.estimatedPoints : 4,
          scenes: Array.isArray(s.scenes)
            ? s.scenes.map((sc: any, scIdx: number) => ({
                sceneNumber: sc.sceneNumber || scIdx + 1,
                durationSec: sc.durationSec || 5,
                visualPrompt: sc.visualPrompt || '',
                voiceoverText: sc.voiceoverText || '',
                cameraMovement: sc.cameraMovement || 'ثابت به جلو',
                soundEffect: sc.soundEffect || 'موسیقی ملایم هیجانی',
              }))
            : [],
        }));
      }
    } catch {
      // Fallback
    }

    return [];
  }

  /**
   * Deterministic scenario synthesis engine for instant, reliable Persian campaign generation.
   */
  public generateDeterministicBrief(
    intake: CampaignIntakeRequest,
  ): {
    title: string;
    briefSummary: string;
    scenarios: MarketingCampaignScenario[];
  } {
    const format = intake.targetFormat ?? 'REEL';
    const biz = intake.businessName.trim() || 'کسب‌وکار شما';
    const cat = intake.businessCategory.trim() || 'فروشگاهی و خدمات';
    const audience = intake.targetAudience.trim() || 'مشتریان و خریداران بالقوه';
    const goal = intake.campaignGoal.trim() || 'افزایش فروش و آگاهی از برند';

    const scenarios: MarketingCampaignScenario[] = [
      {
        id: 'scenario-reveal-teaser',
        title: `رونمایی خیره‌کننده: کالکشن جدید ${biz}`,
        concept: 'تیزر هیجانی با ریتم تند و زوایای سینمایی جهت جلب توجه اولیه',
        goal: 'کنجکاوی مخاطب و ورود به صفحه محصول',
        targetFormat: format,
        estimatedPoints: format === 'REEL' ? 4 : format === 'STORY' ? 2 : 5,
        scenes: [
          {
            sceneNumber: 1,
            durationSec: 3,
            visualPrompt: `نمای کلوزآپ تاریک با نورپردازی بنفش و فیروزه‌ای نئونی مینیمال که از گوشه محصول در ${cat} پرده‌برداری می‌کند. حرکتی نرم و اسرارآمیز.`,
            voiceoverText: `چیزی که مدت‌ها منتظرش بودید، بالاخره اینجاست...`,
            cameraMovement: 'زوم آرام به جلو (Slow Dolly In)',
            soundEffect: 'ضرباهنگ بم تعلیقی با افکت Whoosh',
          },
          {
            sceneNumber: 2,
            durationSec: 5,
            visualPrompt: `نمای روشن با نور استودیویی لوکس ۳۶۰ درجه از تنوع محصولات ${biz} با جزئیات بافت پارچه، بسته‌بندی پرمیوم و هویت برند.`,
            voiceoverText: `کیفیت بی‌نظیر، طراحی انحصاری، و هویتی که شایسته شماست.`,
            cameraMovement: 'چرخش مدور ۳۶۰ درجه در امتداد محصول',
            soundEffect: 'ملودی الکترونیک پرانرژی و مجلل',
          },
          {
            sceneNumber: 3,
            durationSec: 7,
            visualPrompt: `مدل یا مصرف‌کننده در حال استفاده با لبخند رضایت در محیطی مدرن و لوکس. نمایش نشان AIinALL و نام تجاری ${biz}.`,
            voiceoverText: `کالکشن جدید ${biz}، با شرایط ویژه برای سفارش‌های این هفته.`,
            cameraMovement: 'نمای متوسط باز همراه با حرکت کرین',
            soundEffect: 'افکت کلیک و شاتر دوربین عکاسی تبلیغاتی',
          },
        ],
        voiceoverFullScript: `چیزی که مدت‌ها منتظرش بودید، بالاخره اینجاست... کیفیت بی‌نظیر، طراحی انحصاری و هویتی که شایسته شماست. کالکشن جدید ${biz}، با شرایط ویژه برای سفارش‌های این هفته. لینک در بایو.`,
        caption: `✨ رونمایی رسمی از فصل جدید ${biz}!\n\nاگر به دنبال ترکیبی از اصالت، کیفیت تراز اول و استایلی متمایز هستید، این مجموعه دقیقاً برای شما آماده شده است.\n\n👇 همین حالا موجودی و قیمت‌ها را در سایت بررسی کنید.\n🔗 لینک مستقیم خرید در بایو قرار گرفت.`,
        hashtags: [
          `#${biz.replace(/\s+/g, '_')}`,
          `#${cat.replace(/\s+/g, '_')}`,
          '#تبلیغات_اینستاگرام',
          '#خرید_آنلاین',
          '#استایل_شیک',
          '#کالکشن_جدید',
          '#AIinALL',
        ],
        cta: 'مشاهده کالکشن و ثبت سفارش در بایو',
      },
      {
        id: 'scenario-problem-solution',
        title: `حل چالش و راهکار هوشمند با ${biz}`,
        concept: 'بیان دغدغه واقعی مشتری و ارائه محصول به عنوان پاسخ قطعی و مطمئن',
        goal: 'اعتمادسازی و تبدیل مخاطب تردیدکننده به خریدار قطعی',
        targetFormat: format,
        estimatedPoints: format === 'REEL' ? 4 : format === 'STORY' ? 2 : 6,
        scenes: [
          {
            sceneNumber: 1,
            durationSec: 4,
            visualPrompt: `شخصی از گروه مخاطبان (${audience}) که به خاطر کیفیت پایین گزینه‌های معمول در بازار خسته شده است. ترکیب رنگ‌های خاکستری و گرفته.`,
            voiceoverText: `پیدا کردن گزینه‌ای که هم شیک باشه و هم خیالت از کیفیتش راحت باشه، همیشه ساده نیست...`,
            cameraMovement: 'نمای زوم سریع همراه با لرزش طبیعی',
            soundEffect: 'صدای تیک‌تاک ساعت و تعلیق',
          },
          {
            sceneNumber: 2,
            durationSec: 6,
            visualPrompt: `انفجار نور گرم و ورود باوقار محصول ${biz} با تاییدیه اصالت، بسته‌بندی فاخر و ظرافت‌های ساخت.`,
            voiceoverText: `اما با ${biz}، استاندارد جدیدی از اعتماد و راحتی رو تجربه می‌کنی.`,
            cameraMovement: 'حرکت نرم رو به بالا (Tilt Up) با افکت های‌لایت شیشه‌ای',
            soundEffect: 'ملودی مثبت و دلنشین آرامش‌بخش',
          },
          {
            sceneNumber: 3,
            durationSec: 5,
            visualPrompt: `نمایش آفر ویژه، ضمانت بازگشت وجه و نماد اعتماد آنلاین با طراحی گرافیکی بنفش-فیروزه‌ای AIinALL.`,
            voiceoverText: `با ضمانت کامل و ارسال فوری. فرصت جشنواره تخفیف رو از دست نده.`,
            cameraMovement: 'نمای مستقیم ثابت با انیمیشن ورود متن CTA',
            soundEffect: 'افکت صدای زنگ موفقیت (Success Chime)',
          },
        ],
        voiceoverFullScript: `پیدا کردن گزینه‌ای که هم شیک باشه و هم خیالت از کیفیتش راحت باشه، همیشه ساده نیست... اما با ${biz}، استاندارد جدیدی از اعتماد و راحتی رو تجربه می‌کنی. با ضمانت کامل و ارسال فوری. همین حالا دایرکت پیام بده.`,
        caption: `دیگه نیازی به ریسک کردن نیست! 🛡️\n\nتعهد ما در ${biz} ارائه بالاترین کیفیت ممکن با تضمین اصالت و ضمانت بازگشت کالاست.\n\n💬 کلمه «تخفیف» رو در کامنت‌ها بنویس تا لینک و کد ویژه اختصاصی برات ارسال بشه!`,
        hashtags: [
          `#${biz.replace(/\s+/g, '_')}`,
          '#ضمانت_کیفیت',
          '#ارسال_فوری',
          '#رضایت_مشتری',
          '#تخفیف_ویژه',
          '#AIinALL_Marketing',
        ],
        cta: 'ارسال پیام در دایرکت برای دریافت کد تخفیف',
      },
      {
        id: 'scenario-social-proof',
        title: `داستان تجربه مشتری و پشت‌صحنه تولید ${biz}`,
        concept: 'شواهد ملموس، پشت صحنه کنترل کیفیت و نظرات خریداران واقعی',
        goal: 'ایجاد پیوند عاطفی و وفادارسازی مشتریان',
        targetFormat: format === 'REEL' ? 'STORY' : format,
        estimatedPoints: format === 'STORY' ? 2 : 4,
        scenes: [
          {
            sceneNumber: 1,
            durationSec: 4,
            visualPrompt: `دست‌های متخصص در حال بررسی دقیق خطوط دوخت یا جزئیات ساخت محصول در آتلیه ${biz}.`,
            voiceoverText: `پشت هر محصولی که به دستت می‌رسه، ساعت‌ها ظرافت و دقت نهفته است.`,
            cameraMovement: 'نمای ماکرو با فوکوس متغیر (Rack Focus)',
            soundEffect: 'صدای محیطی کارگاه تمیز و لوکس',
          },
          {
            sceneNumber: 2,
            durationSec: 6,
            visualPrompt: `کلاژ از پیام‌های رضایت مشتریان و انباکسینگ خریداران خشنود به همراه تصویر محصول نهایی.`,
            voiceoverText: `بیش از هزاران مشتری راضی در سراسر کشور، گواه صداقت ما در این مسیرند.`,
            cameraMovement: 'اسکرول عمودی روان در قاب موبایل ۹:۱۶',
            soundEffect: 'موسیقی الهام‌بخش با پیانو و ویولن‌سل',
          },
        ],
        voiceoverFullScript: `پشت هر محصولی که به دستت می‌رسه، ساعت‌ها ظرافت و دقت نهفته است. بیش از هزاران مشتری راضی، گواه صداقت ما در این مسیرند. به خانواده مشتریان ${biz} بپیوندید.`,
        caption: `کیفیت اتفاقی نیست، حاصل دقت و انتخاب است. ❤️\n\nاز اعتمادی که به خانواده ${biz} دارید صمیمانه سپاسگزاریم.\n\n📌 هایلایت «رضایت شما» را ببینید تا با تجربه خریداران قبلی آشنا شوید.`,
        hashtags: [
          `#${biz.replace(/\s+/g, '_')}`,
          '#پشت_صحنه',
          '#رضایت_مشتریان',
          '#کیفیت_برتر',
          '#برند_محبوب',
          '#AIinALL',
        ],
        cta: 'مشاهده هایلایت رضایت مشتریان در پیج',
      },
    ];

    return {
      title: `کمپین جامع بازاریابی ${biz}`,
      briefSummary: `۳ سناریوی استراتژیک چندرسانه‌ای برای ${cat} با رویکرد رونمایی، حل چالش و اعتبارسنجی اجتماعی.`,
      scenarios,
    };
  }

  /**
   * Applies the branded AIinALL watermark overlay to an image SVG/Data-URL.
   */
  public stampWatermarkSvg(
    svgContent: string,
    options: WatermarkOptions,
  ): string {
    if (!options.enabled) {
      return svgContent;
    }

    const opacity = (Math.max(10, Math.min(100, options.opacityPercent)) / 100).toFixed(2);
    const text = options.text.trim() || 'AIinALL';

    // Placement coordinates for SVG viewbox (default 1080x1920 or 1000x1000)
    let x = '85%';
    let y = '95%';
    let textAnchor = 'end';

    switch (options.placement) {
      case 'BOTTOM_RIGHT':
        x = '90%';
        y = '95%';
        textAnchor = 'end';
        break;
      case 'BOTTOM_LEFT':
        x = '10%';
        y = '95%';
        textAnchor = 'start';
        break;
      case 'TOP_RIGHT':
        x = '90%';
        y = '8%';
        textAnchor = 'end';
        break;
      case 'TOP_LEFT':
        x = '10%';
        y = '8%';
        textAnchor = 'start';
        break;
      case 'CENTER':
        x = '50%';
        y = '50%';
        textAnchor = 'middle';
        break;
    }

    const watermarkBadge = `
  <!-- AIinALL Watermark Engine -->
  <g id="aiinall-watermark" opacity="${opacity}" style="pointer-events:none;">
    <rect x="${options.placement === 'CENTER' ? '35%' : options.placement.includes('LEFT') ? '6%' : '65%'}"
          y="${options.placement === 'CENTER' ? '46%' : options.placement.includes('TOP') ? '4%' : '91%'}"
          width="280" height="52" rx="12" fill="#0c1122" fill-opacity="0.75" stroke="#4a154b" stroke-width="1.5" />
    <circle cx="${options.placement === 'CENTER' ? '38%' : options.placement.includes('LEFT') ? '9%' : '68%'}"
            cy="${options.placement === 'CENTER' ? '48.5%' : options.placement.includes('TOP') ? '6.5%' : '93.5%'}"
            r="8" fill="#00d2ff" />
    <text x="${x}" y="${y}" fill="#ffffff" font-family="system-ui, sans-serif" font-size="22" font-weight="700" letter-spacing="1.5" text-anchor="${textAnchor}">
      ${text}
    </text>
  </g>
</svg>`;

    return svgContent.replace('</svg>', watermarkBadge);
  }

  /**
   * Generates a high-quality vertical 9:16 or 1:1 SVG commercial creative asset
   * with luxury gradients, typography, and optional AIinALL watermark.
   */
  public generateCommercialVisualSvg(params: {
    title: string;
    subtitle: string;
    businessName: string;
    aspectRatio: string;
    watermark: WatermarkOptions;
  }): { svgClean: string; svgWatermarked: string } {
    const is916 = params.aspectRatio === '9:16';
    const width = is916 ? 1080 : 1080;
    const height = is916 ? 1920 : 1080;

    const baseSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#070a14" />
      <stop offset="40%" stop-color="#11182c" />
      <stop offset="80%" stop-color="#1d1135" />
      <stop offset="100%" stop-color="#0a192f" />
    </linearGradient>
    <linearGradient id="glowGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#9333ea" stop-opacity="0.8" />
      <stop offset="50%" stop-color="#00d2ff" stop-opacity="0.9" />
      <stop offset="100%" stop-color="#c084fc" stop-opacity="0.8" />
    </linearGradient>
    <filter id="blurFilter" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="60" />
    </filter>
  </defs>

  <!-- Deep Midnight Navy Background -->
  <rect width="100%" height="100%" fill="url(#bgGrad)" />

  <!-- Ambient Glow Orbs -->
  <circle cx="200" cy="300" r="260" fill="#9333ea" opacity="0.25" filter="url(#blurFilter)" />
  <circle cx="${width - 150}" cy="${height - 400}" r="320" fill="#00d2ff" opacity="0.2" filter="url(#blurFilter)" />
  <circle cx="${width / 2}" cy="${height / 2}" r="220" fill="#7928ca" opacity="0.15" filter="url(#blurFilter)" />

  <!-- Fine Geometric Grid and Frame -->
  <rect x="40" y="40" width="${width - 80}" height="${height - 80}" rx="32" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="2" />
  <rect x="56" y="56" width="${width - 112}" height="${height - 112}" rx="24" fill="none" stroke="rgba(0,210,255,0.15)" stroke-width="1" stroke-dasharray="12 6" />

  <!-- Branded Badge Header -->
  <g transform="translate(${width / 2 - 140}, ${is916 ? 160 : 100})">
    <rect width="280" height="48" rx="24" fill="rgba(255,255,255,0.06)" stroke="url(#glowGrad)" stroke-width="1.5" />
    <text x="140" y="31" fill="#00d2ff" font-family="system-ui, sans-serif" font-size="18" font-weight="700" letter-spacing="2" text-anchor="middle">
      ${params.businessName.toUpperCase()}
    </text>
  </g>

  <!-- Central Visual Container / Glass Surface -->
  <g transform="translate(100, ${is916 ? 380 : 220})">
    <rect width="${width - 200}" height="${is916 ? 840 : 540}" rx="28" fill="#141c33" fill-opacity="0.65" stroke="rgba(255,255,255,0.12)" stroke-width="1.5" />
    
    <!-- Abstract 3D Cylinder / Hologram Emblem -->
    <circle cx="${(width - 200) / 2}" cy="${is916 ? 320 : 200}" r="140" fill="none" stroke="url(#glowGrad)" stroke-width="6" opacity="0.8" />
    <circle cx="${(width - 200) / 2}" cy="${is916 ? 320 : 200}" r="90" fill="rgba(0,210,255,0.1)" stroke="#00d2ff" stroke-width="2" />
    <polygon points="${(width - 200) / 2},${is916 ? 240 : 130} ${(width - 200) / 2 + 70},${is916 ? 360 : 240} ${(width - 200) / 2 - 70},${is916 ? 360 : 240}"
             fill="none" stroke="#c084fc" stroke-width="3" />

    <!-- Content Title & Persian Typography -->
    <text x="${(width - 200) / 2}" y="${is916 ? 560 : 360}" fill="#ffffff" font-family="'Vazirmatn', system-ui, sans-serif" font-size="${is916 ? 42 : 36}" font-weight="800" text-anchor="middle">
      ${params.title}
    </text>

    <!-- Subtitle -->
    <text x="${(width - 200) / 2}" y="${is916 ? 630 : 420}" fill="#94a3b8" font-family="'Vazirmatn', system-ui, sans-serif" font-size="${is916 ? 24 : 20}" font-weight="500" text-anchor="middle">
      ${params.subtitle}
    </text>
  </g>

  <!-- Call to Action Banner -->
  <g transform="translate(140, ${is916 ? 1420 : 860})">
    <rect width="${width - 280}" height="76" rx="38" fill="url(#glowGrad)" />
    <text x="${(width - 280) / 2}" y="48" fill="#070a14" font-family="'Vazirmatn', system-ui, sans-serif" font-size="24" font-weight="800" text-anchor="middle">
      مشاهده کالکشن و ثبت سفارش فوری
    </text>
  </g>
</svg>`;

    const svgWatermarked = this.stampWatermarkSvg(baseSvg, params.watermark);

    return {
      svgClean: `data:image/svg+xml;utf8,${encodeURIComponent(baseSvg)}`,
      svgWatermarked: `data:image/svg+xml;utf8,${encodeURIComponent(svgWatermarked)}`,
    };
  }

  /**
   * Generates a multi-scene sequenced video storyboard descriptor with ffmpeg-ready timecodes.
   */
  public sequenceVideoScenes(params: {
    totalDurationSec: number;
    scenes: MarketingCampaignScenarioScene[];
  }): {
    totalDurationSec: number;
    clipCount: number;
    timeline: Array<{
      clipIndex: number;
      startSec: number;
      endSec: number;
      durationSec: number;
      visualPrompt: string;
      voiceoverText: string;
    }>;
  } {
    const targetTotal = Math.max(5, Math.min(300, params.totalDurationSec));
    const rawScenes = params.scenes.length > 0 ? params.scenes : [{
      sceneNumber: 1,
      durationSec: targetTotal,
      visualPrompt: 'نمای معرف و معرفی محصول',
      voiceoverText: '',
    }];

    let currentSec = 0;
    const timeline = rawScenes.map((sc, idx) => {
      const dur = Math.max(3, sc.durationSec);
      const start = currentSec;
      const end = Math.min(targetTotal, start + dur);
      currentSec = end;
      return {
        clipIndex: idx + 1,
        startSec: start,
        endSec: end,
        durationSec: end - start,
        visualPrompt: sc.visualPrompt,
        voiceoverText: sc.voiceoverText,
      };
    });

    // If remaining duration exists, stretch or add closing scene
    if (currentSec < targetTotal) {
      timeline.push({
        clipIndex: timeline.length + 1,
        startSec: currentSec,
        endSec: targetTotal,
        durationSec: targetTotal - currentSec,
        visualPrompt: 'نمای پایانی همراه با نمایش لوگوی AIinALL و راه ارتباطی خرید',
        voiceoverText: 'همین حالا برای اطلاعات بیشتر تماس بگیرید یا به وب‌سایت مراجعه کنید.',
      });
    }

    return {
      totalDurationSec: targetTotal,
      clipCount: timeline.length,
      timeline,
    };
  }
}

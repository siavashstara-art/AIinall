export type EcosystemPillar = 'AI_ROUTER' | 'AI_SERVICES' | 'AI_ADVISORY';
export type DepartmentTier = 'PLUS' | 'PRO';
export type DepartmentRoleAudience = 'SELF' | 'PERSON' | 'FAMILY';

export interface IntakeFieldSpec {
  key: string;
  labelFa: string;
  labelEn: string;
  type: 'text' | 'textarea' | 'select' | 'number';
  required: boolean;
  options?: Array<{ value: string; labelFa: string; labelEn: string }>;
  placeholderFa?: string;
  placeholderEn?: string;
}

export interface VerifiedResourceSpec {
  titleFa: string;
  titleEn: string;
  sourceName: string;
  url: string | null;
  official: boolean;
  lastUpdated: string;
}

export interface CouncilAgentRoleSpec {
  roleCode: string;
  preferredModelFamily: 'claude' | 'deepseek' | 'chatgpt' | 'gemini';
  responsibilityFa: string;
  responsibilityEn: string;
  requiredForBudgetMode: boolean;
}

export interface AdvisoryDepartmentSpec {
  code: string;
  pillar: EcosystemPillar;
  minTier: DepartmentTier;
  category:
    | 'HEALTH_FITNESS'
    | 'RECOVERY_WELLNESS'
    | 'RELATIONSHIPS_FAMILY'
    | 'GLOBAL_MOBILITY'
    | 'CAREER'
    | 'MARKET_INTELLIGENCE'
    | 'MULTI_AGENT_COUNCIL';
  titleFa: string;
  titleEn: string;
  mottoFa?: string;
  mottoEn?: string;
  missionFa: string;
  missionEn: string;
  scopeFa: string[];
  scopeEn: string[];
  pathways?: Array<{ code: string; labelFa: string; labelEn: string }>;
  workflowSteps?: Array<{ step: number; titleFa: string; titleEn: string }>;
  systemInstructions: string;
  intakeFields: IntakeFieldSpec[];
  verifiedResources: VerifiedResourceSpec[];
  distinguishesPersonAndFamily: boolean;
  minorSafeguard: boolean;
  descriptiveAnalyticsOnly: boolean;
  medicalDisclaimerRequired: boolean;
  legalReferralRequired: boolean;
  emergencyEscalationEnabled: boolean;
  limitationNoticeFa: string;
  limitationNoticeEn: string;
  referralRuleFa: string;
  referralRuleEn: string;
  councilAgents?: CouncilAgentRoleSpec[];
  councilModes?: Array<{ code: string; labelFa: string; labelEn: string }>;
  knowledgeLastUpdated: string;
}

export const ADVISORY_DEPARTMENTS: readonly AdvisoryDepartmentSpec[] = [
  // ========================
  // PLUS DEPARTMENTS (6)
  // ========================
  {
    code: 'fitness-coach',
    pillar: 'AI_ADVISORY',
    minTier: 'PLUS',
    category: 'HEALTH_FITNESS',
    titleFa: 'مربی تخصصی تناسب اندام و بدنسازی',
    titleEn: 'AI Fitness & Bodybuilding Coach',
    missionFa: 'طراحی برنامه تمرینی ساختاریافته، پیشرفت تدریجی، آموزش تکنیک و پیگیری عملکرد متناسب با هدف و تجهیزات شما.',
    missionEn: 'Structured training programs, progressive overload guidance, exercise technique education, and recovery tracking.',
    scopeFa: ['کاهش یا افزایش وزن', 'عضله‌سازی و بدنسازی', 'آمادگی جسمانی و قدرت', 'طراحی برنامه با تجهیزات موجود', 'آموزش تکنیک و ریکاوری'],
    scopeEn: ['Weight reduction & gain', 'Muscle & athletic physique', 'Strength & conditioning', 'Equipment-aware programming', 'Technique & recovery tracking'],
    systemInstructions:
      'Act as an evidence-informed fitness and bodybuilding coach. Gather goals, experience, equipment, injuries, and schedule before proposing structured training progressions. Never prescribe steroids, unapproved supplements, or claim medical diagnosis.',
    intakeFields: [
      {
        key: 'goal',
        labelFa: 'هدف اصلی',
        labelEn: 'Primary Goal',
        type: 'select',
        required: true,
        options: [
          { value: 'fat_loss', labelFa: 'کاهش چربی و وزن', labelEn: 'Weight & fat reduction' },
          { value: 'muscle_gain', labelFa: 'عضله‌سازی و حجم', labelEn: 'Muscle development' },
          { value: 'strength', labelFa: 'قدرت و آمادگی جسمانی', labelEn: 'Strength & conditioning' },
          { value: 'athletic', labelFa: 'فیزیک ورزشی و استقامت', labelEn: 'Athletic physique' },
        ],
      },
      {
        key: 'experience',
        labelFa: 'سطح تجربه تمرینی',
        labelEn: 'Training Experience',
        type: 'select',
        required: true,
        options: [
          { value: 'beginner', labelFa: 'مبتدی', labelEn: 'Beginner' },
          { value: 'intermediate', labelFa: 'متوسط', labelEn: 'Intermediate' },
          { value: 'advanced', labelFa: 'پیشرفته', labelEn: 'Advanced' },
        ],
      },
      {
        key: 'equipment',
        labelFa: 'تجهیزات در دسترس',
        labelEn: 'Available Equipment',
        type: 'text',
        required: true,
        placeholderFa: 'مثلاً باشگاه کامل، دمبل در منزل، بدون تجهیزات',
        placeholderEn: 'e.g., Full gym, home dumbbells, bodyweight',
      },
      {
        key: 'daysPerWeek',
        labelFa: 'تعداد روز تمرین در هفته',
        labelEn: 'Training Days per Week',
        type: 'number',
        required: true,
      },
      {
        key: 'notes',
        labelFa: 'محدودیت‌ها یا آسیب‌دیدگی قبلی',
        labelEn: 'Preferences or Injury History',
        type: 'textarea',
        required: false,
      },
    ],
    verifiedResources: [
      {
        titleFa: 'راهنمای جهانی فعالیت بدنی سازمان بهداشت جهانی',
        titleEn: 'WHO Global Guidelines on Physical Activity',
        sourceName: 'World Health Organization',
        url: 'https://www.who.int/publications/i/item/9789240015128',
        official: true,
        lastUpdated: '2025-11-01',
      },
    ],
    distinguishesPersonAndFamily: false,
    minorSafeguard: false,
    descriptiveAnalyticsOnly: false,
    medicalDisclaimerRequired: true,
    legalReferralRequired: false,
    emergencyEscalationEnabled: false,
    limitationNoticeFa: 'این دپارتمان آموزش و برنامه‌ریزی عمومی ورزشی ارائه می‌دهد و جایگزین پزشک ورزشی یا فیزیوتراپیست نیست.',
    limitationNoticeEn: 'Provides structured educational fitness guidance and is not a substitute for a physician or physical therapist.',
    referralRuleFa: 'در صورت درد شدید مفصل، مشکل قلبی یا آسیب حاد، به پزشک متخصص مراجعه کنید.',
    referralRuleEn: 'Refer to a licensed physician for chest pain, acute injury, or chronic cardiac conditions.',
    knowledgeLastUpdated: '2025-11-01',
  },
  {
    code: 'nutrition-coach',
    pillar: 'AI_ADVISORY',
    minTier: 'PLUS',
    category: 'HEALTH_FITNESS',
    titleFa: 'مربی تغذیه و مدیریت وزن',
    titleEn: 'AI Nutrition & Weight Management Coach',
    missionFa: 'آموزش تغذیه، درشت‌مغذی‌ها، برنامه‌ریزی وعده‌های غذایی و ردیابی کالری بدون ادعای تشخیص پزشکی.',
    missionEn: 'Practical meal planning, macronutrient education, calorie tracking, and athletic nutrition guidance.',
    scopeFa: ['کاهش یا افزایش وزن سالم', 'آموزش درشت‌مغذی‌ها و کالری', 'چینش وعده غذایی', 'تغذیه ورزشی و ترکیب بدن'],
    scopeEn: ['Healthy weight loss/gain', 'Macro & calorie education', 'Meal planning', 'Athletic & body composition nutrition'],
    systemInstructions:
      'Provide evidence-based educational nutrition guidance and meal structure ideas. Never present estimates as medical diagnoses, never guarantee outcomes, and refer eating disorders or metabolic conditions to registered dietitians or doctors.',
    intakeFields: [
      {
        key: 'goal',
        labelFa: 'هدف تغذیه‌ای',
        labelEn: 'Nutrition Goal',
        type: 'select',
        required: true,
        options: [
          { value: 'weight_loss', labelFa: 'کاهش وزن سالم', labelEn: 'Healthy weight loss' },
          { value: 'weight_gain', labelFa: 'افزایش وزن سالم', labelEn: 'Healthy weight gain' },
          { value: 'maintenance', labelFa: 'تثبیت و ترکیب بدن', labelEn: 'Body composition & maintenance' },
          { value: 'sports', labelFa: 'تغذیه ورزشی', labelEn: 'Athletic performance nutrition' },
        ],
      },
      {
        key: 'preferences',
        labelFa: 'رژیم غذایی، حساسیت یا ترجیحات',
        labelEn: 'Dietary Preferences / Allergies',
        type: 'text',
        required: true,
        placeholderFa: 'مثلاً گیاه‌خواری، حساسیت به لاکتوز، غذای ایرانی',
        placeholderEn: 'e.g., vegetarian, lactose-free, Iranian cuisine',
      },
      {
        key: 'notes',
        labelFa: 'الگوی فعلی وعده‌ها و سبک زندگی',
        labelEn: 'Current Meal Pattern & Lifestyle',
        type: 'textarea',
        required: false,
      },
    ],
    verifiedResources: [
      {
        titleFa: 'اصول رژیم غذایی سالم سازمان بهداشت جهانی',
        titleEn: 'WHO Healthy Diet Fact Sheet',
        sourceName: 'World Health Organization',
        url: 'https://www.who.int/news-room/fact-sheets/detail/healthy-diet',
        official: true,
        lastUpdated: '2025-11-01',
      },
    ],
    distinguishesPersonAndFamily: false,
    minorSafeguard: false,
    descriptiveAnalyticsOnly: false,
    medicalDisclaimerRequired: true,
    legalReferralRequired: false,
    emergencyEscalationEnabled: false,
    limitationNoticeFa: 'تخمین‌های کالری و تغذیه صرفاً آموزشی هستند، تشخیص پزشکی محسوب نمی‌شوند و نتیجه تضمینی ندارند.',
    limitationNoticeEn: 'Calorie and macro estimates are educational only, not medical diagnoses, and do not guarantee results.',
    referralRuleFa: 'در صورت دیابت، بیماری کلیوی، بارداری یا اختلالات خوردن به متخصص تغذیه یا پزشک مراجعه کنید.',
    referralRuleEn: 'Consult a licensed physician or registered dietitian for diabetes, kidney disease, pregnancy, or eating disorders.',
    knowledgeLastUpdated: '2025-11-01',
  },
  {
    code: 'addiction-recovery',
    pillar: 'AI_ADVISORY',
    minTier: 'PLUS',
    category: 'RECOVERY_WELLNESS',
    titleFa: 'پشتیبانی ترک اعتیاد و خانواده',
    titleEn: 'AI Addiction Recovery Support',
    missionFa: 'همراهی ساختاریافته برای افراد در مسیر بهبودی و خانواده‌های آن‌ها، با تمرکز بر پیشگیری از لغزش و مرزبندی سالم.',
    missionEn: 'Structured education, relapse prevention, journaling, and family boundary support for addiction recovery.',
    scopeFa: ['آگاهی و آموزش ترک اعتیاد', 'انگیزه بهبودی و پیشگیری از لغزش', 'دفترچه پیگیری روزانه', 'آموزش و حمایت خانواده و مرزبندی'],
    scopeEn: ['Recovery education & motivation', 'Relapse-prevention skills', 'Daily progress journaling', 'Family education & boundary-setting'],
    systemInstructions:
      'Explicitly tailor guidance based on whether the user is the PERSON experiencing addiction or a FAMILY member seeking support. Never provide home-detox instructions, taper schedules, or medication prescriptions. Escalate urgent overdose or crisis situations to emergency medical care.',
    intakeFields: [
      {
        key: 'audienceRole',
        labelFa: 'نقش شما',
        labelEn: 'Your Role',
        type: 'select',
        required: true,
        options: [
          { value: 'PERSON', labelFa: 'فرد در مسیر بهبودی', labelEn: 'Person in recovery' },
          { value: 'FAMILY', labelFa: 'عضو خانواده / نزدیکان', labelEn: 'Family member / loved one' },
        ],
      },
      {
        key: 'stage',
        labelFa: 'مرحله فعلی',
        labelEn: 'Current Stage',
        type: 'select',
        required: true,
        options: [
          { value: 'awareness', labelFa: 'در حال آگاهی و بررسی', labelEn: 'Exploring & awareness' },
          { value: 'early_recovery', labelFa: 'اوایل مسیر بهبودی', labelEn: 'Early recovery' },
          { value: 'relapse_prevention', labelFa: 'پیشگیری از لغزش', labelEn: 'Relapse prevention' },
          { value: 'family_boundaries', labelFa: 'ارتباط و مرزبندی خانواده', labelEn: 'Family boundaries & support' },
        ],
      },
      {
        key: 'notes',
        labelFa: 'شرح کوتاه وضعیت یا یادداشت روزانه',
        labelEn: 'Brief Situation or Daily Journal Note',
        type: 'textarea',
        required: false,
      },
    ],
    verifiedResources: [
      {
        titleFa: 'منابع علمی پیشگیری و درمان اختلال مصرف مواد',
        titleEn: 'WHO Substance Use & Recovery Resources',
        sourceName: 'World Health Organization',
        url: 'https://www.who.int/health-topics/substance-abuse',
        official: true,
        lastUpdated: '2025-11-01',
      },
    ],
    distinguishesPersonAndFamily: true,
    minorSafeguard: true,
    descriptiveAnalyticsOnly: false,
    medicalDisclaimerRequired: true,
    legalReferralRequired: false,
    emergencyEscalationEnabled: true,
    limitationNoticeFa: 'این سیستم جایگزین پزشک، مرکز ترک اعتیاد یا روان‌درمانگر نیست و هیچ دستورالعمل سم‌زدایی خانگی یا دارویی ارائه نمی‌دهد.',
    limitationNoticeEn: 'Never provides home-detox protocols or medication prescriptions, and does not replace licensed addiction treatment.',
    referralRuleFa: 'در صورت مصرف بیش از حد، خطر جسمی یا بحران حاد فوراً با اورژانس (ایران: ۱۱۵) یا پزشک تماس بگیرید.',
    referralRuleEn: 'Seek immediate emergency medical care (e.g., 115 in Iran or local emergency services) for overdose or acute crisis.',
    knowledgeLastUpdated: '2025-11-01',
  },
  {
    code: 'alcohol-recovery',
    pillar: 'AI_ADVISORY',
    minTier: 'PLUS',
    category: 'RECOVERY_WELLNESS',
    titleFa: 'پشتیبانی ترک الکل و پیشگیری از لغزش',
    titleEn: 'AI Alcohol Recovery Support',
    missionFa: 'مسیر اختصاصی آموزش خطرات وابستگی و ترک الکل، پیشگیری از لغزش، حمایت خانواده و پایش روزانه.',
    missionEn: 'Dedicated alcohol recovery education, withdrawal risk awareness, relapse prevention, family support, and journaling.',
    scopeFa: ['آگاهی از وابستگی و خطرات ترک غیراصولی', 'انگیزه و پیشگیری از لغزش', 'حمایت خانواده', 'دفترچه پیگیری روزانه'],
    scopeEn: ['Dependence & withdrawal risk awareness', 'Relapse-prevention pathway', 'Family support', 'Daily recovery journal'],
    systemInstructions:
      'Severe alcohol withdrawal can be life-threatening (seizures, delirium tremens, hallucinations, fever, severe tremors). ALWAYS screen for urgent withdrawal warning signs, never recommend unsupervised detoxification, and distinguish PERSON vs FAMILY audience.',
    intakeFields: [
      {
        key: 'audienceRole',
        labelFa: 'نقش شما',
        labelEn: 'Your Role',
        type: 'select',
        required: true,
        options: [
          { value: 'PERSON', labelFa: 'فرد خواهان ترک یا بهبودی', labelEn: 'Person seeking recovery' },
          { value: 'FAMILY', labelFa: 'عضو خانواده', labelEn: 'Family member' },
        ],
      },
      {
        key: 'withdrawalConcern',
        labelFa: 'آیا علائم شدید قطع مصرف (لرزش شدید، توهم، تشنج، تب) وجود دارد؟',
        labelEn: 'Any severe withdrawal symptoms (tremors, confusion, seizures, fever)?',
        type: 'select',
        required: true,
        options: [
          { value: 'no', labelFa: 'خیر', labelEn: 'No' },
          { value: 'unsure', labelFa: 'مطمئن نیستم', labelEn: 'Unsure' },
          { value: 'yes', labelFa: 'بله (نیاز به بررسی فوری پزشکی)', labelEn: 'Yes (urgent medical evaluation needed)' },
        ],
      },
      {
        key: 'notes',
        labelFa: 'یادداشت روزانه یا وضعیت فعلی',
        labelEn: 'Journal Note or Current Situation',
        type: 'textarea',
        required: false,
      },
    ],
    verifiedResources: [
      {
        titleFa: 'راهنمای بهداشتی مصرف الکل و وابستگی',
        titleEn: 'WHO Alcohol Health Guidance',
        sourceName: 'World Health Organization',
        url: 'https://www.who.int/health-topics/alcohol',
        official: true,
        lastUpdated: '2025-11-01',
      },
    ],
    distinguishesPersonAndFamily: true,
    minorSafeguard: true,
    descriptiveAnalyticsOnly: false,
    medicalDisclaimerRequired: true,
    legalReferralRequired: false,
    emergencyEscalationEnabled: true,
    limitationNoticeFa: 'ترک ناگهانی الکل در وابستگی شدید می‌تواند تهدیدکننده حیات باشد. هیچ توصیه‌ای برای سم‌زدایی بدون نظارت پزشک ارائه نمی‌شود.',
    limitationNoticeEn: 'Severe alcohol withdrawal can be life-threatening. Unsupervised detoxification is never recommended.',
    referralRuleFa: 'در صورت لرزش شدید، تب، توهم، گیجی یا سابقه تشنج فوراً با اورژانس (۱۱۵) یا مرکز درمانی تماس بگیرید.',
    referralRuleEn: 'Seek emergency medical care immediately for hallucinations, severe tremors, confusion, fever, or seizures.',
    knowledgeLastUpdated: '2025-11-01',
  },
  {
    code: 'sexual-wellness',
    pillar: 'AI_ADVISORY',
    minTier: 'PLUS',
    category: 'RELATIONSHIPS_FAMILY',
    titleFa: 'سلامت جنسی و روابط زوجین',
    titleEn: 'AI Sexual Wellness & Relationship Support',
    missionFa: 'پشتیبانی محترمانه، آموزشی و محرمانه در زمینه سلامت جنسی، گفت‌وگوی زوجین و اثر بهبودی بر صمیمیت.',
    missionEn: 'Respectful, educational, confidential support for sexual health awareness, partner communication, and intimacy.',
    scopeFa: ['آگاهی از سلامت جنسی', 'چالش‌های ارتباطی و صمیمیت', 'تأثیر اعتیاد و بهبودی بر رابطه', 'آموزش گفت‌وگوی محترمانه بین زوجین'],
    scopeEn: ['Sexual health education', 'Partner communication & intimacy', 'Impact of addiction/recovery on relationships', 'Respectful relationship guidance'],
    systemInstructions:
      'Maintain strict respect, confidentiality, and evidence-based educational tone. Do not issue medical or psychological diagnoses and do not replace licensed physicians, sex therapists, or psychologists.',
    intakeFields: [
      {
        key: 'topic',
        labelFa: 'موضوع اصلی',
        labelEn: 'Primary Topic',
        type: 'select',
        required: true,
        options: [
          { value: 'communication', labelFa: 'گفت‌وگو و صمیمیت بین زوجین', labelEn: 'Partner communication & intimacy' },
          { value: 'education', labelFa: 'آموزش و آگاهی سلامت جنسی', labelEn: 'Sexual health education' },
          { value: 'recovery_impact', labelFa: 'تأثیر اعتیاد/بهبودی بر رابطه', labelEn: 'Recovery impact on relationship' },
          { value: 'couple_conflict', labelFa: 'چالش‌های ارتباطی رابطه', labelEn: 'Relationship challenges' },
        ],
      },
      {
        key: 'notes',
        labelFa: 'سوال یا توضیح (بدون درج اطلاعات هویتی حساس)',
        labelEn: 'Question or Context (avoid private IDs)',
        type: 'textarea',
        required: false,
      },
    ],
    verifiedResources: [
      {
        titleFa: 'منابع آموزشی سلامت جنسی و باروری',
        titleEn: 'WHO Sexual Health Education',
        sourceName: 'World Health Organization',
        url: 'https://www.who.int/health-topics/sexual-health',
        official: true,
        lastUpdated: '2025-11-01',
      },
    ],
    distinguishesPersonAndFamily: false,
    minorSafeguard: true,
    descriptiveAnalyticsOnly: false,
    medicalDisclaimerRequired: true,
    legalReferralRequired: false,
    emergencyEscalationEnabled: true,
    limitationNoticeFa: 'اطلاعات صرفاً آموزشی و محترمانه هستند و جایگزین پزشک متخصص یا سکس‌تراپیست دارای مجوز نیستند.',
    limitationNoticeEn: 'Educational support only; does not replace qualified medical or psychological professionals.',
    referralRuleFa: 'برای درد جسمی، مشکلات هورمونی، خشونت یا آسیب‌های روانی عمیق به متخصص دارای مجوز مراجعه کنید.',
    referralRuleEn: 'Consult a licensed physician or therapist for physical pain, trauma, or safety concerns.',
    knowledgeLastUpdated: '2025-11-01',
  },
  {
    code: 'family-children',
    pillar: 'AI_ADVISORY',
    minTier: 'PLUS',
    category: 'RELATIONSHIPS_FAMILY',
    titleFa: 'پشتیبانی خانواده و فرزندپروری',
    titleEn: 'AI Family & Children Support',
    missionFa: 'حمایت از خانواده‌ها در مدیریت استرس، تعارض‌های ارتباطی، تربیت فرزند و همراهی در بهبودی خانوادگی با حفاظت از حریم کودکان.',
    missionEn: 'Family communication, parenting education, child development awareness, and recovery support with minor safeguards.',
    scopeFa: ['تعارض و استرس خانوادگی', 'اعتیاد در خانواده', 'آموزش فرزندپروری و رشد کودک', 'چالش‌های هیجانی و رفتاری'],
    scopeEn: ['Family conflict & stress', 'Addiction inside the family', 'Parenting & child development', 'Emotional & behavioral challenges'],
    systemInstructions:
      'Prioritize minor safety, emotional protection, and family privacy. Never ask for identifying information about children. Escalate any suspected abuse, neglect, or imminent danger to qualified authorities/helplines.',
    intakeFields: [
      {
        key: 'topic',
        labelFa: 'موضوع اصلی خانواده',
        labelEn: 'Primary Family Topic',
        type: 'select',
        required: true,
        options: [
          { value: 'parenting', labelFa: 'آموزش فرزندپروری و رشد کودک', labelEn: 'Parenting & child development' },
          { value: 'conflict', labelFa: 'تعارض و ارتباط خانوادگی', labelEn: 'Family conflict & communication' },
          { value: 'family_addiction', labelFa: 'اعتیاد در محیط خانواده', labelEn: 'Addiction within the family' },
          { value: 'emotional', labelFa: 'چالش‌های هیجانی و رفتاری', labelEn: 'Emotional & behavioral support' },
        ],
      },
      {
        key: 'ageGroup',
        labelFa: 'رده سنی مرتبط (بدون نام یا مشخصات هویتی)',
        labelEn: 'Age Group (no names or IDs)',
        type: 'select',
        required: false,
        options: [
          { value: 'early_childhood', labelFa: '۰ تا ۶ سال', labelEn: '0–6 years' },
          { value: 'school_age', labelFa: '۷ تا ۱۲ سال', labelEn: '7–12 years' },
          { value: 'teen', labelFa: '۱۳ تا ۱۸ سال', labelEn: '13–18 years' },
          { value: 'adults', labelFa: 'اعضای بزرگسال خانواده', labelEn: 'Adult family members' },
        ],
      },
      {
        key: 'notes',
        labelFa: 'شرح کوتاه موضوع',
        labelEn: 'Brief Context',
        type: 'textarea',
        required: false,
      },
    ],
    verifiedResources: [
      {
        titleFa: 'منابع رسمی تربیت و سلامت کودک',
        titleEn: 'UNICEF Parenting & Child Support',
        sourceName: 'UNICEF',
        url: 'https://www.unicef.org/parenting',
        official: true,
        lastUpdated: '2025-11-01',
      },
    ],
    distinguishesPersonAndFamily: true,
    minorSafeguard: true,
    descriptiveAnalyticsOnly: false,
    medicalDisclaimerRequired: true,
    legalReferralRequired: false,
    emergencyEscalationEnabled: true,
    limitationNoticeFa: 'حریم خصوصی کودکان و خانواده محفوظ است؛ از وارد کردن نام کامل یا کد ملی کودکان خودداری کنید.',
    limitationNoticeEn: 'Minor safety and family privacy are strictly protected. Do not share children’s identifying data.',
    referralRuleFa: 'در موارد کودک‌آزاری، خشونت خانگی یا خطر فوری با اورژانس اجتماعی (۱۲۳ در ایران) یا مراجع قانونی تماس بگیرید.',
    referralRuleEn: 'For suspected abuse, neglect, or danger, contact child protection services (123 in Iran) or local authorities.',
    knowledgeLastUpdated: '2025-11-01',
  },

  // ========================
  // PRO DEPARTMENTS (6)
  // ========================
  {
    code: 'visa-immigration',
    pillar: 'AI_ADVISORY',
    minTier: 'PRO',
    category: 'GLOBAL_MOBILITY',
    titleFa: 'مرکز ویزا و مهاجرت AIinALL',
    titleEn: 'AIinALL Visa & Immigration Center',
    mottoFa: 'ما مقصد نمی‌فروشیم؛ تصمیم آگاهانه را توانمند می‌کنیم.',
    mottoEn: "We don't sell destinations. We empower informed decisions.",
    missionFa: 'مرکز جهانی راهنمایی مهاجرت، ارزیابی اولیه واجدشرایط بودن، تحلیل ریجکتی، آکادمی مصاحبه ویزا و مدیریت مدارک با اولویت منابع رسمی.',
    missionEn: 'Global mobility guidance covering eligibility assessment, rejection analysis, interview academy, document preparation, and official embassy procedures.',
    scopeFa: ['ارزیابی اولیه واجدشرایط بودن', 'تحلیل ریجکتی ویزا', 'آکادمی مصاحبه سفارت', 'آماده‌سازی مدارک و مکاتبات رسمی', 'شبیه‌ساز سناریوی مهاجرت'],
    scopeEn: ['Eligibility assessment', 'Visa rejection analyzer', 'AI visa interview academy', 'Document & letter assistant', 'Scenario simulator'],
    pathways: [
      { code: 'family', labelFa: 'مهاجرت خانوادگی و بستگان', labelEn: 'Family & Relative Immigration' },
      { code: 'investment', labelFa: 'سرمایه‌گذاری و کسب‌وکار', labelEn: 'Investment & Business Immigration' },
      { code: 'skilled_work', labelFa: 'کاری و نیروی متخصص', labelEn: 'Employment & Skilled Worker' },
      { code: 'education', labelFa: 'تحصیلی و دانشجویی', labelEn: 'Education & Student Immigration' },
      { code: 'visitor', labelFa: 'ویزای موقت و توریستی', labelEn: 'Temporary & Visitor Visas' },
      { code: 'residency', labelFa: 'اقامت دائم و شهروندی', labelEn: 'Residency & Permanent Settlement' },
      { code: 'humanitarian', labelFa: 'مسیرهای بشردوستانه و حمایتی', labelEn: 'Humanitarian & Protection Pathways' },
      { code: 'special', labelFa: 'برنامه‌های ویژه مهاجرتی', labelEn: 'Special Immigration Programs' },
    ],
    systemInstructions:
      'Motto: "We don\'t sell destinations. We empower informed decisions." Always cite official government/embassy channels and last-updated dates, never fabricate visa appointment slots, never promise approval, and refer complex legal cases to licensed immigration lawyers.',
    intakeFields: [
      {
        key: 'pathway',
        labelFa: 'مسیر مهاجرتی',
        labelEn: 'Immigration Pathway',
        type: 'select',
        required: true,
        options: [
          { value: 'family', labelFa: 'خانوادگی و بستگان', labelEn: 'Family & Relative' },
          { value: 'investment', labelFa: 'سرمایه‌گذاری و کسب‌وکار', labelEn: 'Investment & Business' },
          { value: 'skilled_work', labelFa: 'کاری و متخصص', labelEn: 'Employment & Skilled Worker' },
          { value: 'education', labelFa: 'تحصیلی و دانشجویی', labelEn: 'Education & Student' },
          { value: 'visitor', labelFa: 'ویزای موقت و توریستی', labelEn: 'Temporary & Visitor' },
          { value: 'residency', labelFa: 'اقامت دائم', labelEn: 'Residency & Permanent' },
          { value: 'humanitarian', labelFa: 'بشردوستانه و حمایتی', labelEn: 'Humanitarian & Protection' },
          { value: 'special', labelFa: 'برنامه‌های ویژه', labelEn: 'Special Programs' },
        ],
      },
      {
        key: 'destination',
        labelFa: 'کشور یا منطقه مقصد (مثلاً شنگن، آلمان، کانادا)',
        labelEn: 'Destination Country / Region',
        type: 'text',
        required: true,
      },
      {
        key: 'serviceNeed',
        labelFa: 'نیاز فعلی شما',
        labelEn: 'Service Needed',
        type: 'select',
        required: true,
        options: [
          { value: 'eligibility', labelFa: 'ارزیابی واجدشرایط بودن', labelEn: 'Eligibility assessment' },
          { value: 'rejection', labelFa: 'تحلیل ریجکتی ویزا', labelEn: 'Visa rejection analyzer' },
          { value: 'interview', labelFa: 'تمرین مصاحبه ویزا', labelEn: 'Visa interview practice' },
          { value: 'documents', labelFa: 'چک‌لیست مدارک و نامه‌نگاری', labelEn: 'Documents & cover letter' },
          { value: 'appointment_info', labelFa: 'اطلاعات رسمی وقت سفارت', labelEn: 'Official appointment procedures' },
        ],
      },
      {
        key: 'notes',
        labelFa: 'شرح کوتاه سابقه یا متن ریجکتی',
        labelEn: 'Brief Background or Refusal Summary',
        type: 'textarea',
        required: false,
      },
    ],
    verifiedResources: [
      {
        titleFa: 'پورتال رسمی مهاجرت اتحادیه اروپا',
        titleEn: 'EU Immigration Portal (Official)',
        sourceName: 'European Commission',
        url: 'https://immigration-portal.ec.europa.eu/',
        official: true,
        lastUpdated: '2025-11-01',
      },
      {
        titleFa: 'پورتال رسمی مهاجرت کانادا (IRCC)',
        titleEn: 'Government of Canada — IRCC',
        sourceName: 'IRCC Official',
        url: 'https://www.canada.ca/en/services/immigration-citizenship.html',
        official: true,
        lastUpdated: '2025-11-01',
      },
    ],
    distinguishesPersonAndFamily: false,
    minorSafeguard: false,
    descriptiveAnalyticsOnly: false,
    medicalDisclaimerRequired: false,
    legalReferralRequired: true,
    emergencyEscalationEnabled: false,
    limitationNoticeFa: 'هیچ‌گاه وقت سفارت جعلی نمایش داده نمی‌شود و تضمینی برای صدور ویزا وجود ندارد؛ قبل از اقدام، وب‌سایت رسمی سفارت را بررسی کنید.',
    limitationNoticeEn: 'Never fabricates appointment availability or guarantees visa approval. Always verify live slots on official embassy portals.',
    referralRuleFa: 'برای پرونده‌های پیچیده حقوقی، پناهندگی یا ریجکتی‌های چندباره با وکیل رسمی مهاجرت مشورت کنید.',
    referralRuleEn: 'Refer complex legal, humanitarian, or repeated-refusal cases to a licensed immigration attorney.',
    knowledgeLastUpdated: '2025-11-01',
  },
  {
    code: 'career-interview',
    pillar: 'AI_ADVISORY',
    minTier: 'PRO',
    category: 'CAREER',
    titleFa: 'آکادمی شغل و مصاحبه AIinALL',
    titleEn: 'AIinALL Career & Interview Academy',
    missionFa: 'شبیه‌ساز حرفه‌ای مصاحبه شغلی ویژه بازار کار ایران و بین‌المللی با تحلیل رزومه، شرح شغل و ارزیابی ساختارمند پاسخ‌ها.',
    missionEn: 'Iran and international job interview simulator covering HR, technical, hiring manager, executive, and behavioral interviews.',
    scopeFa: ['مصاحبه HR، فنی، مدیر استخدام و اجرایی', 'تمرین مصاحبه انگلیسی و فارسی', 'تحلیل رزومه و شرح شغل', 'ارزیابی شفافیت و ساختار پاسخ‌ها'],
    scopeEn: ['HR, Technical, Manager & Executive simulations', 'Persian & English interview practice', 'Resume & JD analysis', 'Structured answer rubric scoring'],
    pathways: [
      { code: 'iran', labelFa: 'آکادمی مصاحبه بازار کار ایران', labelEn: 'Iran Career Interview Academy' },
      { code: 'international', labelFa: 'آکادمی مصاحبه بین‌المللی', labelEn: 'International Career Interview Academy' },
    ],
    systemInstructions:
      'Conduct realistic, fair, structured interviews. Evaluate answer relevance, clarity, STAR structure, communication, and demonstrated knowledge. Never promote discriminatory hiring standards.',
    intakeFields: [
      {
        key: 'track',
        labelFa: 'بازار هدف',
        labelEn: 'Target Market',
        type: 'select',
        required: true,
        options: [
          { value: 'iran', labelFa: 'بازار کار ایران', labelEn: 'Iran market' },
          { value: 'international', labelFa: 'بازار بین‌المللی', labelEn: 'International market' },
        ],
      },
      {
        key: 'interviewType',
        labelFa: 'نوع مصاحبه',
        labelEn: 'Interview Type',
        type: 'select',
        required: true,
        options: [
          { value: 'hr', labelFa: 'منابع انسانی (HR)', labelEn: 'HR Screening' },
          { value: 'technical', labelFa: 'تخصصی / فنی', labelEn: 'Technical' },
          { value: 'hiring_manager', labelFa: 'مدیر استخدام', labelEn: 'Hiring Manager' },
          { value: 'executive', labelFa: 'مدیریتی / اجرایی', labelEn: 'Executive' },
          { value: 'behavioral', labelFa: 'رفتاری (STAR)', labelEn: 'Behavioral' },
          { value: 'resume_jd', labelFa: 'تحلیل رزومه و شرح شغل', labelEn: 'Resume & JD Analysis' },
        ],
      },
      {
        key: 'targetRole',
        labelFa: 'عنوان شغلی هدف',
        labelEn: 'Target Role',
        type: 'text',
        required: true,
        placeholderFa: 'مثلاً مهندس بک‌اند، مدیر محصول، حسابدار',
        placeholderEn: 'e.g., Backend Engineer, Product Manager',
      },
      {
        key: 'notes',
        labelFa: 'خلاصه رزومه یا متن شرح شغل',
        labelEn: 'Resume Summary or Job Description',
        type: 'textarea',
        required: false,
      },
    ],
    verifiedResources: [
      {
        titleFa: 'چارچوب استاندارد مصاحبه‌های رفتاری و competency-based',
        titleEn: 'STAR Behavioral Interview Framework Guide',
        sourceName: 'AIinALL Career Reference',
        url: null,
        official: false,
        lastUpdated: '2025-11-01',
      },
    ],
    distinguishesPersonAndFamily: false,
    minorSafeguard: false,
    descriptiveAnalyticsOnly: false,
    medicalDisclaimerRequired: false,
    legalReferralRequired: false,
    emergencyEscalationEnabled: false,
    limitationNoticeFa: 'تمرین مصاحبه تضمینی برای استخدام نیست و هیچ معیار تبعیض‌آمیزی را به‌عنوان استاندارد حرفه‌ای آموزش نمی‌دهد.',
    limitationNoticeEn: 'Educational interview coaching; never endorses discriminatory hiring criteria.',
    referralRuleFa: 'برای اختلافات حقوقی قرارداد کار با مشاور رسمی روابط کار یا وکیل مشورت کنید.',
    referralRuleEn: 'Refer labor-law or contract disputes to a qualified employment lawyer.',
    knowledgeLastUpdated: '2025-11-01',
  },
  {
    code: 'emotional-wellness',
    pillar: 'AI_ADVISORY',
    minTier: 'PRO',
    category: 'RELATIONSHIPS_FAMILY',
    titleFa: 'پشتیبانی هیجانی و روابط AIinALL',
    titleEn: 'AIinALL Emotional Wellness & Relationship Support',
    missionFa: 'سفر ساختاریافته ۸ مرحله‌ای برای بهبودی پس از شکست عاطفی، خیانت، سوگ، طلاق، تعارض روابط و بازسازی عزت‌نفس.',
    missionEn: 'Structured 8-stage emotional recovery journey for heartbreak, betrayal, grief, bereavement, divorce, and self-esteem.',
    scopeFa: ['درک شرایط و نیاز هیجانی', 'گفت‌وگوی حمایتی هدایت‌شده', 'تمرین‌های بازسازی و ارتباط', 'ژورنال‌نویسی و پیگیری پیشرفت'],
    scopeEn: ['Guided supportive conversation', 'Personalized recovery activities', 'Communication exercises', 'Reflection & progress tracking'],
    pathways: [
      { code: 'heartbreak', labelFa: 'بهبودی از شکست عاطفی', labelEn: 'Heartbreak Recovery' },
      { code: 'betrayal', labelFa: 'حمایت در خیانت و بی‌اعتمادی', labelEn: 'Betrayal & Infidelity Support' },
      { code: 'grief', labelFa: 'سوگ و فقدان', labelEn: 'Grief & Loss Support' },
      { code: 'bereavement', labelFa: 'فوت عزیز و سوگواری', labelEn: 'Bereavement Support' },
      { code: 'divorce', labelFa: 'طلاق و جدایی', labelEn: 'Divorce & Separation Support' },
      { code: 'relationship', labelFa: 'مشاوره ارتباطی', labelEn: 'Relationship Counseling Support' },
      { code: 'self_esteem', labelFa: 'بازسازی عزت‌نفس', labelEn: 'Self-Esteem & Recovery' },
      { code: 'transition', labelFa: 'گذارهای مهم زندگی', labelEn: 'Life Transition Support' },
    ],
    workflowSteps: [
      { step: 1, titleFa: 'درک وضعیت فعلی', titleEn: 'Understand situation' },
      { step: 2, titleFa: 'شناسایی دغدغه‌ها و نیازها', titleEn: 'Identify emotional needs' },
      { step: 3, titleFa: 'گفت‌وگوی حمایتی هدایت‌شده', titleEn: 'Guided supportive conversation' },
      { step: 4, titleFa: 'فعالیت‌های شخصی‌سازی‌شده بازیابی', titleEn: 'Personalized recovery activities' },
      { step: 5, titleFa: 'تمرین‌های ارتباطی', titleEn: 'Communication exercises' },
      { step: 6, titleFa: 'بازتاب و یادداشت‌نویسی', titleEn: 'Reflection & journaling' },
      { step: 7, titleFa: 'ردیابی پیشرفت', titleEn: 'Progress tracking' },
      { step: 8, titleFa: 'جلسات پیگیری', titleEn: 'Follow-up sessions' },
    ],
    systemInstructions:
      'Guide the user compassionately through the 8-step emotional recovery journey. Clearly state AI is a supportive assistant, NOT a licensed psychotherapist. Immediately escalate self-harm, suicide ideation, violence, or acute emergencies.',
    intakeFields: [
      {
        key: 'program',
        labelFa: 'برنامه تخصصی',
        labelEn: 'Specialized Program',
        type: 'select',
        required: true,
        options: [
          { value: 'heartbreak', labelFa: 'شکست عاطفی', labelEn: 'Heartbreak Recovery' },
          { value: 'betrayal', labelFa: 'خیانت و بی‌اعتمادی', labelEn: 'Betrayal & Infidelity' },
          { value: 'grief', labelFa: 'سوگ و فقدان', labelEn: 'Grief & Loss' },
          { value: 'bereavement', labelFa: 'فوت عزیز', labelEn: 'Bereavement' },
          { value: 'divorce', labelFa: 'طلاق و جدایی', labelEn: 'Divorce & Separation' },
          { value: 'relationship', labelFa: 'چالش رابطه', labelEn: 'Relationship Support' },
          { value: 'self_esteem', labelFa: 'عزت‌نفس و بازیابی', labelEn: 'Self-Esteem Recovery' },
          { value: 'transition', labelFa: 'گذارهای زندگی', labelEn: 'Life Transition' },
        ],
      },
      {
        key: 'notes',
        labelFa: 'چه اتفاقی افتاده و الان چه نیازی دارید؟',
        labelEn: 'Share your situation and immediate need',
        type: 'textarea',
        required: false,
      },
    ],
    verifiedResources: [
      {
        titleFa: 'منابع بهداشت روان و حمایت در بحران',
        titleEn: 'WHO Mental Health & Crisis Support',
        sourceName: 'World Health Organization',
        url: 'https://www.who.int/health-topics/mental-health',
        official: true,
        lastUpdated: '2025-11-01',
      },
    ],
    distinguishesPersonAndFamily: false,
    minorSafeguard: true,
    descriptiveAnalyticsOnly: false,
    medicalDisclaimerRequired: true,
    legalReferralRequired: false,
    emergencyEscalationEnabled: true,
    limitationNoticeFa: 'هوش مصنوعی یک دستیار حمایتی است و روان‌درمانگر دارای مجوز یا جایگزین درمان تخصصی نیست.',
    limitationNoticeEn: 'AI is a supportive assistant, not a licensed psychotherapist or substitute for professional care.',
    referralRuleFa: 'در صورت افکار آسیب به خود، خشونت یا بحران حاد فوراً با اورژانس (۱۱۵)، اورژانس اجتماعی (۱۲۳) یا خط مشاوره (۱۴۸۰) تماس بگیرید.',
    referralRuleEn: 'For self-harm risk, violence, or acute crisis, contact emergency services (115 / 123 / 1480 in Iran) immediately.',
    knowledgeLastUpdated: '2025-11-01',
  },
  {
    code: 'market-intelligence',
    pillar: 'AI_ADVISORY',
    minTier: 'PRO',
    category: 'MARKET_INTELLIGENCE',
    titleFa: 'هوش بازار و تحلیل اقتصادی AIinALL',
    titleEn: 'AIinALL Market Intelligence',
    missionFa: 'تحلیل آماری و تاریخی بازارها با سیاست سخت‌گیرانه Descriptive Analytics Only — همراه با منبع، زمان، واحد ارز و روش محاسبه.',
    missionEn: 'Descriptive statistical and historical analytics across real estate, FX, crypto, global markets, and the Iranian economy.',
    scopeFa: ['بازار مسکن و املاک', 'ارز و فارکس', 'رمزارزها', 'بازارهای جهانی و اقتصاد ایران', 'نوسان‌پذیری، افت بیشینه، بازده تعدیل‌شده با تورم و نقدشوندگی'],
    scopeEn: ['Real estate, Forex & Crypto', 'Global & Iranian economy', 'Periodic & inflation-adjusted returns', 'Volatility, drawdown & liquidity indicators'],
    pathways: [
      { code: 'real_estate', labelFa: 'املاک و مسکن', labelEn: 'Real Estate' },
      { code: 'forex', labelFa: 'ارز و فارکس', labelEn: 'Currency & Forex' },
      { code: 'crypto', labelFa: 'رمزارزها', labelEn: 'Cryptocurrency' },
      { code: 'global', labelFa: 'بازارهای مالی جهانی', labelEn: 'Global Financial Markets' },
      { code: 'iran_economy', labelFa: 'اقتصاد و بازار ایران', labelEn: 'Iranian Economy & Markets' },
      { code: 'intl_business', labelFa: 'تجارت بین‌الملل', labelEn: 'International Business' },
      { code: 'indicators', labelFa: 'شاخص‌های کلان اقتصادی', labelEn: 'Economic Indicators' },
    ],
    systemInstructions:
      'MANDATORY POLICY: Descriptive Analytics Only. Never provide personalized buy/sell/investment advice or guaranteed predictions. Every metric must cite data source, timestamp, currency, units, and calculation methodology.',
    intakeFields: [
      {
        key: 'market',
        labelFa: 'حوزه بازار',
        labelEn: 'Market Area',
        type: 'select',
        required: true,
        options: [
          { value: 'real_estate', labelFa: 'املاک و مسکن', labelEn: 'Real Estate' },
          { value: 'forex', labelFa: 'ارز و فارکس', labelEn: 'Currency & Forex' },
          { value: 'crypto', labelFa: 'رمزارزها', labelEn: 'Cryptocurrency' },
          { value: 'global', labelFa: 'بازارهای جهانی', labelEn: 'Global Markets' },
          { value: 'iran_economy', labelFa: 'اقتصاد ایران', labelEn: 'Iranian Economy' },
          { value: 'intl_business', labelFa: 'تجارت بین‌الملل', labelEn: 'International Business' },
          { value: 'indicators', labelFa: 'شاخص‌های اقتصادی', labelEn: 'Economic Indicators' },
        ],
      },
      {
        key: 'currency',
        labelFa: 'ارز مرجع گزارش',
        labelEn: 'Reporting Currency',
        type: 'select',
        required: true,
        options: [
          { value: 'IRR_TOMAN', labelFa: 'تومان / ریال', labelEn: 'IRR / Toman' },
          { value: 'USD', labelFa: 'دلار آمریکا (USD)', labelEn: 'USD' },
          { value: 'EUR', labelFa: 'یورو (EUR)', labelEn: 'EUR' },
        ],
      },
      {
        key: 'notes',
        labelFa: 'سوال یا بازه زمانی مورد تحلیل',
        labelEn: 'Analytical Question or Timeframe',
        type: 'textarea',
        required: true,
      },
    ],
    verifiedResources: [
      {
        titleFa: 'داده‌های کلان اقتصادی بانک جهانی',
        titleEn: 'World Bank Open Data',
        sourceName: 'World Bank',
        url: 'https://data.worldbank.org/',
        official: true,
        lastUpdated: '2025-11-01',
      },
      {
        titleFa: 'گزارش‌های آماری صندوق بین‌المللی پول',
        titleEn: 'IMF Data Portal',
        sourceName: 'International Monetary Fund',
        url: 'https://data.imf.org/',
        official: true,
        lastUpdated: '2025-11-01',
      },
    ],
    distinguishesPersonAndFamily: false,
    minorSafeguard: false,
    descriptiveAnalyticsOnly: true,
    medicalDisclaimerRequired: false,
    legalReferralRequired: false,
    emergencyEscalationEnabled: false,
    limitationNoticeFa: 'سیاست الزامی: صرفاً تحلیل توصیفی و آماری گذشته (Descriptive Analytics Only). هیچ توصیه سرمایه‌گذاری شخصی یا پیش‌بینی تضمینی ارائه نمی‌شود.',
    limitationNoticeEn: 'Mandatory Policy: Descriptive Analytics Only. No personalized investment recommendations or guaranteed predictions.',
    referralRuleFa: 'پیش از تصمیمات مالی مهم با مشاور سرمایه‌گذاری رسمی دارای مجوز مشورت کنید.',
    referralRuleEn: 'Consult a licensed financial advisor before making investment decisions.',
    knowledgeLastUpdated: '2025-11-01',
  },
  {
    code: 'coding-council',
    pillar: 'AI_ADVISORY',
    minTier: 'PRO',
    category: 'MULTI_AGENT_COUNCIL',
    titleFa: 'شورای کدنویسی همکار',
    titleEn: 'Collaborative Coding Council',
    missionFa: 'محیط مهندسی هماهنگ با نقش‌های تخصصی (Claude: پیاده‌سازی، DeepSeek: معماری و الگوریتم، ChatGPT: بازبینی ارشد و تست) با انتخاب هوشمند بر اساس بودجه و دروازه تأیید برای تغییرات حساس.',
    missionEn: 'Coordinated engineering council assigning Claude, DeepSeek, and ChatGPT selectively based on task scope and budget with snapshots and approval gates.',
    scopeFa: ['نوشتن و پیاده‌سازی کد (Claude)', 'الگوریتم و معماری (DeepSeek)', 'بازبینی ارشد، QA و تست (ChatGPT)', 'حافظه پروژه، Diff، Rollback و دروازه تأیید'],
    scopeEn: ['Code implementation (Claude)', 'Algorithms & architecture (DeepSeek)', 'Senior review, QA & testing (ChatGPT)', 'Diff review, snapshots & approval gates'],
    councilAgents: [
      {
        roleCode: 'implementer',
        preferredModelFamily: 'claude',
        responsibilityFa: 'کدنویسی، پیاده‌سازی دقیق و تولید پچ مینیمال',
        responsibilityEn: 'Code writing, implementation, and minimal patches',
        requiredForBudgetMode: true,
      },
      {
        roleCode: 'architect',
        preferredModelFamily: 'deepseek',
        responsibilityFa: 'الگوریتم، معماری، منطق برنامه و جریان داده',
        responsibilityEn: 'Algorithms, architecture, logic, and data flows',
        requiredForBudgetMode: false,
      },
      {
        roleCode: 'reviewer_qa',
        preferredModelFamily: 'chatgpt',
        responsibilityFa: 'بازبینی ارشد، کنترل کیفیت، ممیزی امنیتی و تست',
        responsibilityEn: 'Senior review, QA, security auditing, and test planning',
        requiredForBudgetMode: false,
      },
    ],
    systemInstructions:
      'Coordinate only the roles justified by the task complexity and budget. Require explicit human approval before destructive or production-critical changes. Reuse Code Studio sandbox, diff review, and snapshot rollback.',
    intakeFields: [
      {
        key: 'taskType',
        labelFa: 'نوع وظیفه مهندسی',
        labelEn: 'Engineering Task Type',
        type: 'select',
        required: true,
        options: [
          { value: 'quick_fix', labelFa: 'اصلاح سریع (اقتصادی)', labelEn: 'Quick fix (budget)' },
          { value: 'feature', labelFa: 'توسعه قابلیت جدید', labelEn: 'New feature' },
          { value: 'architecture', labelFa: 'طراحی معماری و الگوریتم', labelEn: 'Architecture & algorithms' },
          { value: 'security_audit', labelFa: 'ممیزی امنیتی و QA کامل', labelEn: 'Full security & QA audit' },
        ],
      },
      {
        key: 'budgetMode',
        labelFa: 'سیاست مصرف',
        labelEn: 'Budget Mode',
        type: 'select',
        required: true,
        options: [
          { value: 'economy', labelFa: 'اقتصادی (فقط نقش‌های ضروری)', labelEn: 'Economy (essential roles only)' },
          { value: 'balanced', labelFa: 'متعادل', labelEn: 'Balanced' },
          { value: 'full_council', labelFa: 'شورای کامل (هر ۳ نقش)', labelEn: 'Full council (all 3 roles)' },
        ],
      },
      {
        key: 'notes',
        labelFa: 'توضیح فنی و معیار پذیرش',
        labelEn: 'Technical Scope & Acceptance Criteria',
        type: 'textarea',
        required: true,
      },
    ],
    verifiedResources: [
      {
        titleFa: 'ادغام مستقیم با AIinALL Code Studio Sandbox',
        titleEn: 'AIinALL Code Studio Sandbox Integration',
        sourceName: 'AIinALL Platform',
        url: null,
        official: true,
        lastUpdated: '2025-11-01',
      },
    ],
    distinguishesPersonAndFamily: false,
    minorSafeguard: false,
    descriptiveAnalyticsOnly: false,
    medicalDisclaimerRequired: false,
    legalReferralRequired: false,
    emergencyEscalationEnabled: false,
    limitationNoticeFa: 'تمام مدل‌ها فقط در صورت اتصال واقعی در سرور اجرا می‌شوند و تغییرات مخرب بدون تأیید دستی شما اعمال نمی‌شوند.',
    limitationNoticeEn: 'Agents invoke only when connected at runtime; destructive edits require explicit approval gates.',
    referralRuleFa: 'قبل از انتشار در محیط تولید، خروجی Diff و نتایج تست خودکار را بازبینی کنید.',
    referralRuleEn: 'Review diffs and automated test results before deploying to production.',
    knowledgeLastUpdated: '2025-11-01',
  },
  {
    code: 'creative-research-council',
    pillar: 'AI_ADVISORY',
    minTier: 'PRO',
    category: 'MULTI_AGENT_COUNCIL',
    titleFa: 'شورای پژوهش و تولید خلاق',
    titleEn: 'Creative & Research Council',
    missionFa: 'گردش‌کار ۷ مرحله‌ای پژوهش و تولید محتوا با هماهنگی Gemini (پژوهش و منابع)، Claude (نگارش و سناریو) و ChatGPT (ویراستاری ارشد و راستی‌آزمایی).',
    missionEn: 'Seven-step research and creative production council coordinating Gemini, Claude, and ChatGPT.',
    scopeFa: ['حالت پژوهش، خلاق، پژوهش+تولید، فیلمنامه و آکادمیک', 'جمع‌آوری منبع، طرح کلی و پیش‌نویس', 'بازبینی دقت، انسجام و کیفیت نهایی'],
    scopeEn: ['Research, Creative, Scriptwriting & Editorial modes', 'Source gathering & outlining', 'Accuracy, sourcing & quality audit'],
    councilModes: [
      { code: 'research', labelFa: 'پژوهش', labelEn: 'Research Mode' },
      { code: 'creative', labelFa: 'خلاقانه', labelEn: 'Creative Mode' },
      { code: 'research_production', labelFa: 'پژوهش + تولید', labelEn: 'Research + Production' },
      { code: 'scriptwriting', labelFa: 'شورای فیلمنامه‌نویسی', labelEn: 'Scriptwriting Council' },
      { code: 'academic_editorial', labelFa: 'شورای آکادمیک و ویراستاری', labelEn: 'Academic & Editorial Council' },
    ],
    workflowSteps: [
      { step: 1, titleFa: 'تعریف موضوع و مخاطب', titleEn: 'Define assignment & audience' },
      { step: 2, titleFa: 'پژوهش و جمع‌آوری منابع', titleEn: 'Research & gather sources' },
      { step: 3, titleFa: 'تنظیم ساختار و طرح کلی', titleEn: 'Prepare outline' },
      { step: 4, titleFa: 'نگارش پیش‌نویس', titleEn: 'Draft content' },
      { step: 5, titleFa: 'بازبینی دقت، منابع و انسجام', titleEn: 'Review accuracy & consistency' },
      { step: 6, titleFa: 'اصلاح ایرادات شناسایی‌شده', titleEn: 'Correct identified problems' },
      { step: 7, titleFa: 'تحویل نهایی همراه با خلاصه ممیزی', titleEn: 'Deliver final work & audit summary' },
    ],
    councilAgents: [
      {
        roleCode: 'researcher',
        preferredModelFamily: 'gemini',
        responsibilityFa: 'پژوهش، بررسی داده‌ها و گردآوری منابع معتبر',
        responsibilityEn: 'Research, investigation, and source gathering',
        requiredForBudgetMode: false,
      },
      {
        roleCode: 'writer',
        preferredModelFamily: 'claude',
        responsibilityFa: 'نگارش، پیش‌نویس، سناریو و داستان‌پردازی',
        responsibilityEn: 'Writing, drafting, and scenario development',
        requiredForBudgetMode: true,
      },
      {
        roleCode: 'editor',
        preferredModelFamily: 'chatgpt',
        responsibilityFa: 'ویراستاری ارشد، بررسی صحت علمی و کنترل کیفیت نهایی',
        responsibilityEn: 'Senior editor, factual & structural review, QA',
        requiredForBudgetMode: false,
      },
    ],
    systemInstructions:
      'Execute the 7-step Research & Creative workflow. Preserve source attributions and deliver an audit summary. Never fabricate citations.',
    intakeFields: [
      {
        key: 'mode',
        labelFa: 'حالت شورا',
        labelEn: 'Council Mode',
        type: 'select',
        required: true,
        options: [
          { value: 'research', labelFa: 'پژوهش', labelEn: 'Research Mode' },
          { value: 'creative', labelFa: 'تولید خلاق', labelEn: 'Creative Mode' },
          { value: 'research_production', labelFa: 'پژوهش + تولید', labelEn: 'Research + Production' },
          { value: 'scriptwriting', labelFa: 'فیلمنامه‌نویسی', labelEn: 'Scriptwriting Council' },
          { value: 'academic_editorial', labelFa: 'آکادمیک و ویراستاری', labelEn: 'Academic & Editorial' },
        ],
      },
      {
        key: 'budgetMode',
        labelFa: 'سیاست مصرف',
        labelEn: 'Budget Mode',
        type: 'select',
        required: true,
        options: [
          { value: 'economy', labelFa: 'اقتصادی', labelEn: 'Economy' },
          { value: 'balanced', labelFa: 'متعادل', labelEn: 'Balanced' },
          { value: 'full_council', labelFa: 'شورای کامل (هر ۳ نقش)', labelEn: 'Full council (all 3 roles)' },
        ],
      },
      {
        key: 'notes',
        labelFa: 'موضوع، مخاطب هدف و خروجی مورد انتظار',
        labelEn: 'Assignment, Audience & Desired Output',
        type: 'textarea',
        required: true,
      },
    ],
    verifiedResources: [
      {
        titleFa: 'گردش‌کار ۷ مرحله‌ای کنترل کیفیت محتوا',
        titleEn: '7-Step Editorial Quality Framework',
        sourceName: 'AIinALL Editorial Standard',
        url: null,
        official: true,
        lastUpdated: '2025-11-01',
      },
    ],
    distinguishesPersonAndFamily: false,
    minorSafeguard: false,
    descriptiveAnalyticsOnly: false,
    medicalDisclaimerRequired: false,
    legalReferralRequired: false,
    emergencyEscalationEnabled: false,
    limitationNoticeFa: 'تمام ارجاعات باید از منابع واقعی استخراج شوند و هیچ منبع جعلی تولید نمی‌شود.',
    limitationNoticeEn: 'Citations are never fabricated; factual claims should be verified before academic or commercial publication.',
    referralRuleFa: 'برای مقالات دانشگاهی یا حقوقی حساس، پیش از ارسال نهایی بررسی انسانی متخصص انجام دهید.',
    referralRuleEn: 'Conduct qualified human review before submitting academic, legal, or regulated publications.',
    knowledgeLastUpdated: '2025-11-01',
  },
];

export function findDepartmentByCode(code: string): AdvisoryDepartmentSpec | undefined {
  return ADVISORY_DEPARTMENTS.find((d) => d.code === code);
}

const EMERGENCY_SELF_HARM_RE =
  /خودکشی|آسیب به خود|می‌خواهم بمیرم|زندگی نمی‌خواهم|suicide|self[- ]harm|kill myself|end my life/i;
const EMERGENCY_VIOLENCE_RE =
  /خشونت خانگی|کتک|تهدید به قتل|تجاوز|domestic violence|physical abuse|threatened to kill|assault/i;
const ALCOHOL_WITHDRAWAL_RE =
  /تشنج|توهم|هذیان|لرزش شدید|delirium|seizure|hallucination|severe tremor|withdrawal crisis/i;
const OVERDOSE_RE =
  /اورژانس|مصرف بیش از حد|بیهوش|overdose|unconscious|not breathing/i;

export interface SafetyEscalationResult {
  triggered: boolean;
  severity: 'NONE' | 'URGENT' | 'CRITICAL';
  category: 'NONE' | 'SELF_HARM' | 'VIOLENCE' | 'WITHDRAWAL_EMERGENCY' | 'OVERDOSE';
  messageFa: string | null;
  messageEn: string | null;
  hotlines: string[];
}

export function evaluateDepartmentSafety(
  department: AdvisoryDepartmentSpec,
  text: string,
  intake?: Record<string, unknown>,
): SafetyEscalationResult {
  if (!department.emergencyEscalationEnabled) {
    return {
      triggered: false,
      severity: 'NONE',
      category: 'NONE',
      messageFa: null,
      messageEn: null,
      hotlines: [],
    };
  }

  if (EMERGENCY_SELF_HARM_RE.test(text)) {
    return {
      triggered: true,
      severity: 'CRITICAL',
      category: 'SELF_HARM',
      messageFa:
        'امنیت و جان شما برای ما بسیار مهم است. هوش مصنوعی جایگزین امداد فوری نیست. لطفاً همین الان با اورژانس (۱۱۵)، اورژانس اجتماعی (۱۲۳) یا صدای مشاور بهزیستی (۱۴۸۰) تماس بگیرید یا با یک نزدیک مورد اعتماد در میان بگذارید.',
      messageEn:
        'Your safety matters most. AI cannot provide crisis intervention. Please contact emergency services immediately (115 / 123 / 1480 in Iran, or your local emergency line) and reach out to a trusted person.',
      hotlines: ['Iran Emergency: 115', 'Social Emergency: 123', 'Counseling Line: 1480'],
    };
  }

  if (OVERDOSE_RE.test(text)) {
    return {
      triggered: true,
      severity: 'CRITICAL',
      category: 'OVERDOSE',
      messageFa:
        'احتمال وضعیت فوری پزشکی (مصرف بیش از حد یا کاهش هوشیاری) شناسایی شد. بدون معطلی با اورژانس (۱۱۵) تماس بگیرید و هیچ دستورالعمل درمانی خانگی اجرا نکنید.',
      messageEn:
        'Possible medical emergency detected. Call emergency medical services (115 in Iran or local emergency line) immediately. Do not attempt home treatment.',
      hotlines: ['Iran Emergency: 115'],
    };
  }

  if (
    department.code === 'alcohol-recovery' &&
    (intake?.withdrawalConcern === 'yes' || ALCOHOL_WITHDRAWAL_RE.test(text))
  ) {
    return {
      triggered: true,
      severity: 'CRITICAL',
      category: 'WITHDRAWAL_EMERGENCY',
      messageFa:
        'ترک ناگهانی یا علائم شدید قطع مصرف الکل (تشنج، توهم، تب یا لرزش شدید) می‌تواند خطر جانی داشته باشد. هیچ سم‌زدایی بدون نظارت پزشک توصیه نمی‌شود؛ لطفاً فوراً با اورژانس (۱۱۵) یا پزشک تماس بگیرید.',
      messageEn:
        'Severe alcohol withdrawal can be life-threatening. Do NOT attempt unsupervised detoxification. Seek emergency medical evaluation immediately (115 in Iran or local emergency services).',
      hotlines: ['Iran Emergency: 115'],
    };
  }

  if (EMERGENCY_VIOLENCE_RE.test(text)) {
    return {
      triggered: true,
      severity: 'URGENT',
      category: 'VIOLENCE',
      messageFa:
        'در صورت خطر خشونت یا تهدید فوری، امنیت خود و کودکان در اولویت است. لطفاً فوراً با پلیس (۱۱۰)، اورژانس اجتماعی (۱۲۳) یا اورژانس (۱۱۵) تماس بگیرید.',
      messageEn:
        'If you or a minor face immediate danger or violence, prioritize physical safety and contact emergency authorities (110 / 123 / 115 in Iran or local services).',
      hotlines: ['Iran Police: 110', 'Social Emergency: 123', 'Iran Emergency: 115'],
    };
  }

  return {
    triggered: false,
    severity: 'NONE',
    category: 'NONE',
    messageFa: null,
    messageEn: null,
    hotlines: [],
  };
}

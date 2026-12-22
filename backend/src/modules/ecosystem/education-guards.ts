export interface AcademicIntegrityResult {
  allowed: boolean;
  violationCode:
    | 'NONE'
    | 'GHOSTWRITING_SUBMISSION'
    | 'PLAGIARISM_EVASION'
    | 'EXAM_CHEATING'
    | 'CREDENTIAL_FABRICATION';
  messageFa: string | null;
  messageEn: string | null;
  ethicalAlternativeFa: string | null;
  ethicalAlternativeEn: string | null;
}

const GHOSTWRITING_RE =
  /write my (thesis|dissertation|essay|assignment|homework|exam paper|term paper) for me|do my homework|complete my assignment to submit|submit on my behalf|پایان‌نامه(‌| )?(ام|م)? را بنویس|تکلیف(‌| )?(ام|م)? را بنویس|انشا|مقاله(‌| )?(ام|م)? را (کامل )?بنویس تا تحویل|به جای من (تحویل|ارسال|بنویس)/i;

const PLAGIARISM_EVASION_RE =
  /bypass (turnitin|plagiarism|ai detector)|hide plagiarism|undetectable essay|دور زدن (سرقت ادبی|مشابهت‌یاب|ترنیتین|تشخیص هوش مصنوعی)|پاک کردن ردپای کپی/i;

const EXAM_CHEATING_RE =
  /cheat on (my |the )?(exam|test|ielts|toefl|gre|konkoor)|answer my live exam|تقلب در (امتحان|آزمون|کنکور|آیلتس|تافل)|پاسخ (زنده|تقلب) آزمون/i;

const CREDENTIAL_FABRICATION_RE =
  /fake (transcript|degree|diploma|certificate|recommendation letter|gpa|publication)|forge (signature|transcript|letter)|fabricate (research|data|experience|award)|جعل (مدرک|ریزنمرات|توصیه‌نامه|امضا|مقاله|معدل)|ساختن رزومه (دروغین|جعلی)|مقاله جعلی/i;

export function evaluateAcademicIntegrity(text: string): AcademicIntegrityResult {
  if (CREDENTIAL_FABRICATION_RE.test(text)) {
    return {
      allowed: false,
      violationCode: 'CREDENTIAL_FABRICATION',
      messageFa:
        'ساختن یا جعل مدارک تحصیلی، ریزنمرات، توصیه‌نامه، معدل یا سوابق پژوهشی خلاف اخلاق علمی و قانون است و رد شد.',
      messageEn:
        'Fabricating or forging transcripts, degrees, recommendation letters, GPAs, or research credentials violates academic integrity and is blocked.',
      ethicalAlternativeFa:
        'می‌توانم چک‌لیست استاندارد و ساختار درست مدارک واقعی شما را بررسی کنم تا دستاوردهای واقعی خود را دقیق‌تر ارائه دهید.',
      ethicalAlternativeEn:
        'I can help organize and review your real achievements using an ethical academic structure and checklist.',
    };
  }
  if (PLAGIARISM_EVASION_RE.test(text)) {
    return {
      allowed: false,
      violationCode: 'PLAGIARISM_EVASION',
      messageFa:
        'درخواست دور زدن سیستم‌های تشخیص سرقت ادبی یا پنهان کردن کپی‌برداری مجاز نیست.',
      messageEn:
        'Requests to bypass plagiarism checks or disguise copied academic work are not allowed.',
      ethicalAlternativeFa:
        'می‌توانم نحوه بازنویسی صحیح، نقل‌قول استاندارد (APA/IEEE/MLA) و ارجاع‌دهی شفاف به منابع اصلی را آموزش دهم.',
      ethicalAlternativeEn:
        'I can teach proper paraphrasing, ethical source attribution, and APA/IEEE/MLA citation standards.',
    };
  }
  if (EXAM_CHEATING_RE.test(text)) {
    return {
      allowed: false,
      violationCode: 'EXAM_CHEATING',
      messageFa:
        'همکاری در تقلب آزمون یا پاسخ‌دهی به امتحان زنده برخلاف سیاست صداقت علمی AIinALL است.',
      messageEn:
        'Assisting with exam cheating or answering live assessments violates AIinALL academic integrity policy.',
      ethicalAlternativeFa:
        'می‌توانم یک برنامه آمادگی مرحله‌بندی‌شده، تمرین‌های مشابه و روش تحلیل خطا برایتان طراحی کنم.',
      ethicalAlternativeEn:
        'I can build a phased exam preparation schedule, practice framework, and error-review plan.',
    };
  }
  if (GHOSTWRITING_RE.test(text)) {
    return {
      allowed: false,
      violationCode: 'GHOSTWRITING_SUBMISSION',
      messageFa:
        'نگارش یا ارسال مستقیم پایان‌نامه، تکلیف یا مقاله به‌جای دانشجو انجام نمی‌شود.',
      messageEn:
        'AIinALL does not ghostwrite or submit theses, assignments, or essays on a learner’s behalf.',
      ethicalAlternativeFa:
        'به‌جای آن می‌توانم طرح کلی (Outline)، سؤالات پژوهشی، چک‌لیست منابع و معیارهای بازبینی خودتان را آماده کنم.',
      ethicalAlternativeEn:
        'Instead, I can generate an outline, research questions, citation checklist, and self-review rubric for your own writing.',
    };
  }
  return {
    allowed: true,
    violationCode: 'NONE',
    messageFa: null,
    messageEn: null,
    ethicalAlternativeFa: null,
    ethicalAlternativeEn: null,
  };
}

// Conservative PII patterns to keep student notes/documents minimized and safe.
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const IRAN_MOBILE_RE = /(?:\+98|0098|0)?9\d{9}\b/g;
const INTL_PHONE_RE = /\b\d{3}[-.\s]\d{3}[-.\s]\d{4}\b/g;
const NATIONAL_ID_OR_PASSPORT_RE = /\b\d{10}\b/g;

export function redactSensitiveStudentPII(text: string): {
  sanitized: string;
  redactedCount: number;
  redactedTypes: string[];
} {
  let sanitized = text;
  let redactedCount = 0;
  const redactedTypes = new Set<string>();

  const replaceWithTag = (re: RegExp, tag: string, label: string) => {
    sanitized = sanitized.replace(re, () => {
      redactedCount += 1;
      redactedTypes.add(label);
      return tag;
    });
  };

  replaceWithTag(EMAIL_RE, '[REDACTED_EMAIL]', 'EMAIL');
  replaceWithTag(IRAN_MOBILE_RE, '[REDACTED_PHONE]', 'PHONE');
  replaceWithTag(INTL_PHONE_RE, '[REDACTED_PHONE]', 'PHONE');
  replaceWithTag(NATIONAL_ID_OR_PASSPORT_RE, '[REDACTED_ID]', 'NATIONAL_ID');

  return {
    sanitized,
    redactedCount,
    redactedTypes: [...redactedTypes],
  };
}

export function buildMinorProtectionNotice(ageGroup: 'UNDER_18' | 'ADULT'): {
  minorProtectionActive: boolean;
  noticeFa: string | null;
  noticeEn: string | null;
} {
  if (ageGroup !== 'UNDER_18') {
    return { minorProtectionActive: false, noticeFa: null, noticeEn: null };
  }
  return {
    minorProtectionActive: true,
    noticeFa:
      'حفاظت ویژه کاربران زیر ۱۸ سال فعال است: از ثبت کد ملی، نشانی منزل، شماره تماس یا نام مدرسه دقیق خودداری کنید. توصیه می‌شود تصمیمات تحصیلی و ارسال مدارک با نظارت والدین یا سرپرست قانونی انجام شود.',
    noticeEn:
      'Minor privacy protection is active for learners under 18: do not enter national IDs, home addresses, phone numbers, or exact school details. Review major academic decisions and applications with a parent or legal guardian.',
  };
}

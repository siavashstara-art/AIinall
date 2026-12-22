import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  ExternalLink,
  GraduationCap,
  Heart,
  LifeBuoy,
  Lock,
  Plane,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { apiClient, ApiClientError } from '../../lib/apiClient';
import type { Locale } from '../../types/tavana';

interface FlagshipDepartmentsPanelProps {
  locale: Locale;
  userTier: string;
  onNavigateToWallet: () => void;
}

type DeptSwitch = 'dept01' | 'dept02' | 'dept03' | 'dept10' | 'dept11' | 'dept12';

export const FlagshipDepartmentsPanel: React.FC<FlagshipDepartmentsPanelProps> = ({
  locale,
  userTier,
  onNavigateToWallet,
}) => {
  const isFa = locale === 'fa';
  const [selected, setSelected] = useState<DeptSwitch>('dept01');
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  // Overviews
  const [careerOverview, setCareerOverview] = useState<Record<string, any> | null>(null);
  const [businessOverview, setBusinessOverview] = useState<Record<string, any> | null>(null);
  const [educationOverview, setEducationOverview] = useState<Record<string, any> | null>(null);
  const [visaOverview, setVisaOverview] = useState<Record<string, any> | null>(null);
  const [immigrationOverview, setImmigrationOverview] = useState<Record<string, any> | null>(null);
  const [addictionOverview, setAddictionOverview] = useState<Record<string, any> | null>(null);
  const [majors, setMajors] = useState<Array<Record<string, any>>>([]);

  // Dept 01 Career interactive states
  const [jdText, setJdText] = useState('');
  const [userSkillsInput, setUserSkillsInput] = useState('TypeScript, SQL, Git');
  const [jdResult, setJdResult] = useState<Record<string, any> | null>(null);
  const [resumeName, setResumeName] = useState('');
  const [resumeHeadline, setResumeHeadline] = useState('');
  const [resumeSummary, setResumeSummary] = useState('');
  const [resumes, setResumes] = useState<Array<Record<string, any>>>([]);

  // Dept 02 Business interactive states
  const [unitPrice, setUnitPrice] = useState('500000');
  const [varCost, setVarCost] = useState('300000');
  const [fixedCost, setFixedCost] = useState('20000000');
  const [expectedUnits, setExpectedUnits] = useState('150');
  const [unitEconResult, setUnitEconResult] = useState<Record<string, any> | null>(null);
  const [scenarioResult, setScenarioResult] = useState<Record<string, any> | null>(null);

  // Dept 03 Education interactive states
  const [studyTitle, setStudyTitle] = useState(isFa ? 'برنامه ۴ هفته‌ای آیلتس و دروس پایه' : '4-Week IELTS & Core Study Plan');
  const [studySubjects, setStudySubjects] = useState('English Reading, English Writing, Statistics');
  const [hoursPerDay, setHoursPerDay] = useState('2');
  const [daysPerWeek, setDaysPerWeek] = useState('5');
  const [horizonWeeks, setHorizonWeeks] = useState('4');
  const [studyPlanResult, setStudyPlanResult] = useState<Record<string, any> | null>(null);
  const [ageGroup, setAgeGroup] = useState<'ADULT' | 'UNDER_18'>('ADULT');
  const [scholarships, setScholarships] = useState<Array<Record<string, any>> | null>(null);

  // Dept 10 Visa interactive states
  const [visaQuestions, setVisaQuestions] = useState<Array<Record<string, any>>>([]);
  const [selectedQuestionId, setSelectedQuestionId] = useState('us-f1-intent');
  const [interviewAnswer, setInterviewAnswer] = useState('');
  const [interviewResult, setInterviewResult] = useState<Record<string, any> | null>(null);
  const [refusalClauseCode, setRefusalClauseCode] = useState('US_INA_214B');
  const [refusalResult, setRefusalResult] = useState<Record<string, any> | null>(null);

  // Dept 11 Immigration interactive states
  const [scamText, setScamText] = useState('ویزای تضمینی ۱۰۰٪ کانادا با وقت سفارت فوری و پرداخت به حساب شخصی بدون نیاز به مدرک زبان');
  const [scamResult, setScamResult] = useState<Record<string, any> | null>(null);
  const [providerCountry, setProviderCountry] = useState('Canada');
  const [providerName, setProviderName] = useState('Apex Global Visa Services');
  const [providerLicense, setProviderLicense] = useState('R514892');
  const [providerCheckResult, setProviderCheckResult] = useState<Record<string, any> | null>(null);
  const [checklist, setChecklist] = useState<Record<string, any> | null>(null);

  // Dept 12 Addiction interactive states
  const [selectedSubstance, setSelectedSubstance] = useState('alcohol');
  const [substanceDetail, setSubstanceDetail] = useState<Record<string, any> | null>(null);
  const [goalTitle, setGoalTitle] = useState(isFa ? 'شرکت در جلسه آنلاین حمایتی هفتگی' : 'Attend weekly peer support group');
  const [goalCategory, setGoalCategory] = useState('SUPPORT_MEETING');
  const [goalsList, setGoalsList] = useState<Array<Record<string, any>>>([]);
  const [journalMood, setJournalMood] = useState(3);
  const [journalStress, setJournalStress] = useState(2);
  const [journalReflection, setJournalReflection] = useState('');
  const [journalSavedMsg, setJournalSavedMsg] = useState<string | null>(null);

  const loadOverviews = useCallback(async () => {
    setLoading(true);
    try {
      const [c, b, e, m, v, imm, add] = await Promise.all([
        apiClient.getCareerOverview().catch(() => null),
        apiClient.getBusinessOverview().catch(() => null),
        apiClient.getEducationOverview().catch(() => null),
        apiClient.listEducationMajors().catch(() => ({ majors: [] })),
        apiClient.getVisaOverview().catch(() => null),
        apiClient.getImmigrationOverview().catch(() => null),
        apiClient.getAddictionOverview().catch(() => null),
      ]);
      setCareerOverview(c);
      setBusinessOverview(b);
      setEducationOverview(e);
      setVisaOverview(v);
      setImmigrationOverview(imm);
      setAddictionOverview(add);
      setMajors(m.majors);

      const [r, vq, chk, g] = await Promise.all([
        apiClient.listCareerResumes().catch(() => ({ count: 0, resumes: [] })),
        apiClient.getVisaQuestions().catch(() => ({ count: 0, questions: [] })),
        apiClient.getImmigrationChecklist().catch(() => null),
        apiClient.listAddictionGoals().catch(() => ({ count: 0, goals: [] })),
      ]);
      setResumes(r.resumes);
      setVisaQuestions(vq.questions);
      if (vq.questions.length > 0) setSelectedQuestionId(vq.questions[0].id);
      setChecklist(chk);
      setGoalsList(g.goals);
    } catch (err) {
      setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to load departments.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverviews();
  }, [loadOverviews]);

  const reportError = (err: unknown) => {
    setStatusMsg({
      kind: 'err',
      text: err instanceof ApiClientError ? err.message : err instanceof Error ? err.message : 'Request failed.',
    });
  };

  // Career handlers
  const handleAnalyzeJd = async () => {
    setStatusMsg(null);
    try {
      const skills = userSkillsInput.split(',').map((s) => s.trim()).filter(Boolean);
      const res = await apiClient.analyzeJobDescription({
        jobDescription: jdText,
        userSkills: skills,
        detailed: userTier === 'PRO',
      });
      setJdResult(res);
      setStatusMsg({ kind: 'ok', text: isFa ? 'تحلیل شرح شغل انجام شد.' : 'Job description analyzed.' });
    } catch (err) {
      reportError(err);
    }
  };

  const handleCreateResume = async () => {
    setStatusMsg(null);
    try {
      const res = await apiClient.createCareerResume({
        versionLabel: `v${resumes.length + 1}-${isFa ? 'fa' : 'en'}`,
        language: isFa ? 'fa' : 'en',
        fullName: resumeName,
        headline: resumeHeadline,
        email: '',
        location: '',
        summary: resumeSummary,
        skills: userSkillsInput.split(',').map((s) => s.trim()).filter(Boolean),
        experiences: [],
        education: [],
      });
      setResumes((prev) => [res.resume, ...prev]);
      setStatusMsg({
        kind: 'ok',
        text: isFa ? 'رزومه واقعی ذخیره شد و آماده خروجی Markdown/TXT است.' : 'Resume saved and ready for Markdown/TXT export.',
      });
    } catch (err) {
      reportError(err);
    }
  };

  const handleExportResume = async (resumeId: string, label: string, format: 'md' | 'txt' | 'json' = 'md') => {
    setStatusMsg(null);
    try {
      const token = apiClient.getSessionToken();
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(
        `/api/v1/ecosystem/career/resumes/${encodeURIComponent(resumeId)}/export?format=${format}`,
        { headers, credentials: 'include' },
      );
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${label.replace(/[^a-zA-Z0-9_-]/g, '_') || 'resume'}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      reportError(err);
    }
  };

  // Business handlers
  const handleCalcUnitEcon = async () => {
    setStatusMsg(null);
    try {
      const res = await apiClient.calculateUnitEconomics({
        unitPrice: Number(unitPrice),
        variableCostPerUnit: Number(varCost),
        fixedMonthlyCosts: Number(fixedCost),
        expectedMonthlyUnits: Number(expectedUnits),
        currency: isFa ? 'IRR_TOMAN' : 'USD',
      });
      setUnitEconResult(res);
      setStatusMsg({ kind: 'ok', text: isFa ? 'محاسبه دقیق نقطه سربه‌سر انجام شد.' : 'Exact break-even calculation complete.' });
    } catch (err) {
      reportError(err);
    }
  };

  const handleRunScenarios = async () => {
    setStatusMsg(null);
    try {
      const res = await apiClient.runBusinessScenarios({
        unitPrice: Number(unitPrice),
        variableCostPerUnit: Number(varCost),
        fixedMonthlyCosts: Number(fixedCost),
        baseMonthlyUnits: Number(expectedUnits),
        currency: isFa ? 'IRR_TOMAN' : 'USD',
      });
      setScenarioResult(res);
      setStatusMsg({ kind: 'ok', text: isFa ? 'تحلیل سناریوهای Pro محاسبه شد.' : 'Pro scenario analysis complete.' });
    } catch (err) {
      reportError(err);
    }
  };

  // Education handlers
  const handleGenerateStudyPlan = async () => {
    setStatusMsg(null);
    try {
      const subjects = studySubjects.split(',').map((s) => s.trim()).filter(Boolean);
      const res = await apiClient.createEducationStudyPlan({
        title: studyTitle,
        subjects,
        hoursPerDay: Number(hoursPerDay),
        daysPerWeek: Number(daysPerWeek),
        horizonWeeks: Number(horizonWeeks),
        language: isFa ? 'fa' : 'en',
      });
      setStudyPlanResult(res.plan);
      setStatusMsg({ kind: 'ok', text: isFa ? 'برنامه مطالعاتی هفتگی ایجاد و ذخیره شد.' : 'Weekly study plan generated and saved.' });
    } catch (err) {
      reportError(err);
    }
  };

  const handleSaveEduProfile = async () => {
    setStatusMsg(null);
    try {
      const res = await apiClient.saveEducationProfile({
        ageGroup,
        educationLevel: ageGroup === 'UNDER_18' ? 'HIGH_SCHOOL' : 'BACHELOR',
        currentField: studySubjects.split(',')[0]?.trim() || 'General',
        interests: [],
        targetCountries: [],
        preferredLanguage: isFa ? 'fa' : 'en',
      });
      setStatusMsg({
        kind: 'ok',
        text: res.profile.minorProtectionActive
          ? isFa
            ? 'پروفایل ذخیره شد — حفاظت ویژه افراد زیر ۱۸ سال فعال است.'
            : 'Profile saved — minor privacy safeguards enabled.'
          : isFa
            ? 'پروفایل تحصیلی ذخیره شد.'
            : 'Academic profile saved.',
      });
    } catch (err) {
      reportError(err);
    }
  };

  const handleLoadScholarships = async () => {
    setStatusMsg(null);
    try {
      const res = await apiClient.getEducationScholarships();
      setScholarships(res.sources);
    } catch (err) {
      reportError(err);
    }
  };

  // Visa handlers (Dept 10)
  const handleEvaluateInterview = async () => {
    setStatusMsg(null);
    try {
      const res = await apiClient.evaluateVisaInterview({
        destinationCountry: 'United States',
        visaCategory: 'student_academic',
        questionId: selectedQuestionId,
        userAnswer: interviewAnswer,
      });
      setInterviewResult(res.session);
      setStatusMsg({ kind: 'ok', text: isFa ? 'ارزیابی مصاحبه کنسولی انجام شد.' : 'Consular interview evaluated.' });
    } catch (err) {
      reportError(err);
    }
  };

  const handleAnalyzeRefusal = async () => {
    setStatusMsg(null);
    try {
      const res = await apiClient.analyzeVisaRefusal({
        destinationCountry: 'United States',
        visaCategory: 'tourist_visitor',
        refusalClauseCode,
      });
      setRefusalResult(res.analysis);
      setStatusMsg({ kind: 'ok', text: isFa ? 'تحلیل بند ریجکتی آماده شد.' : 'Refusal clause analysis ready.' });
    } catch (err) {
      reportError(err);
    }
  };

  // Immigration handlers (Dept 11)
  const handleScanScam = async () => {
    setStatusMsg(null);
    try {
      const res = await apiClient.analyzeImmigrationScam({ textToAnalyze: scamText });
      setScamResult(res);
      setStatusMsg({ kind: 'ok', text: isFa ? 'غربالگری نشانه‌های کلاهبرداری انجام شد.' : 'Scam screening complete.' });
    } catch (err) {
      reportError(err);
    }
  };

  const handleVerifyProvider = async () => {
    setStatusMsg(null);
    try {
      const res = await apiClient.verifyImmigrationProvider({
        country: providerCountry,
        providerName,
        claimedLicenseNumber: providerLicense,
      });
      setProviderCheckResult(res.verification);
      setStatusMsg({ kind: 'ok', text: isFa ? 'استعلام در پایگاه رسمی انجام شد.' : 'Official registry check performed.' });
    } catch (err) {
      reportError(err);
    }
  };

  // Addiction handlers (Dept 12)
  const handleInspectSubstance = async (code: string) => {
    setSelectedSubstance(code);
    setStatusMsg(null);
    try {
      const res = await apiClient.getSubstanceDetail(code);
      setSubstanceDetail(res.substance);
    } catch (err) {
      reportError(err);
    }
  };

  const handleCreateRecoveryGoal = async () => {
    setStatusMsg(null);
    try {
      const res = await apiClient.createAddictionGoal({
        title: goalTitle,
        category: goalCategory,
        targetDays: 30,
      });
      setGoalsList((prev) => [res.goal, ...prev]);
      setStatusMsg({ kind: 'ok', text: isFa ? 'هدف بهبودی با موفقیت ثبت شد.' : 'Recovery goal registered.' });
    } catch (err) {
      reportError(err);
    }
  };

  const handleLogJournal = async () => {
    setStatusMsg(null);
    setJournalSavedMsg(null);
    try {
      const res = await apiClient.logAddictionJournal({
        audienceRole: 'PERSON',
        moodScale: journalMood,
        cravingsOrStressScale: journalStress,
        reflectionNotes: journalReflection,
      });
      setJournalSavedMsg(
        isFa
          ? `ژورنال ذخیره شد (${res.entry.piiRedactedCount} قلم اطلاعات حساس فیلتر شد).`
          : `Journal logged (${res.entry.piiRedactedCount} sensitive PII items redacted).`,
      );
      setJournalReflection('');
    } catch (err) {
      reportError(err);
    }
  };

  return (
    <div className="space-y-6">
      {/* Flagship Department Nav Bar */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {(
          [
            { id: 'dept01', num: '01', fa: 'راهنمایی شغلی', en: 'Career Dev', Icon: Briefcase },
            { id: 'dept02', num: '02', fa: 'تجارت و سرمایه', en: 'Business & Trade', Icon: TrendingUp },
            { id: 'dept03', num: '03', fa: 'تحصیلی و دانشگاهی', en: 'Education', Icon: GraduationCap },
            { id: 'dept10', num: '10', fa: 'مصاحبه سفارت و ویزا', en: 'Visa Interview', Icon: Plane },
            { id: 'dept11', num: '11', fa: 'مهاجرت و ضد کلاهبرداری', en: 'Anti-Fraud Imm', Icon: ShieldAlert },
            { id: 'dept12', num: '12', fa: 'همراهی بهبودی و خانواده', en: 'Recovery Companion', Icon: LifeBuoy },
          ] as const
        ).map(({ id, num, fa, en, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setSelected(id);
              setStatusMsg(null);
            }}
            className={`flex items-start gap-2.5 rounded-xl border p-3 text-start transition-colors cursor-pointer ${
              selected === id
                ? 'border-[#7C5CFF]/60 bg-[#7C5CFF]/15 text-white shadow-sm'
                : 'border-white/[0.08] bg-white/[0.02] text-[#C6D2EA] hover:bg-white/[0.05]'
            }`}
          >
            <Icon className="h-4 w-4 shrink-0 text-[#A78BFA] mt-0.5" />
            <div>
              <p className="text-[10px] font-semibold text-[#A78BFA]">
                {isFa ? `دپارتمان ${num}` : `Dept ${num}`}
              </p>
              <p className="text-xs font-semibold line-clamp-1">{isFa ? fa : en}</p>
            </div>
          </button>
        ))}
      </div>

      {statusMsg && (
        <div
          className={`rounded-xl border p-3.5 text-xs ${
            statusMsg.kind === 'ok'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-100'
              : 'border-amber-500/30 bg-amber-500/10 text-amber-100'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* ============================================================== */}
      {/* DEPARTMENT 01: CAREER GUIDANCE & PROFESSIONAL DEVELOPMENT     */}
      {/* ============================================================== */}
      {selected === 'dept01' && careerOverview && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="inline-block rounded-md bg-[#7C5CFF]/20 px-2 py-0.5 text-[11px] font-semibold text-[#C4B5FD]">
                  {isFa ? 'دپارتمان ۰۱: تخصصی' : 'Department 01: Flagship'}
                </span>
                <h2 className="text-lg font-bold text-white mt-1">
                  {isFa ? careerOverview.department.titleFa : careerOverview.department.titleEn}
                </h2>
                <p className="text-xs text-[#9BA9C6] mt-1 max-w-2xl">
                  {isFa ? careerOverview.department.missionFa : careerOverview.department.missionEn}
                </p>
              </div>
              <div className="text-end text-xs">
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-emerald-300">
                  {careerOverview.aiGatewayStatus === 'LIVE'
                    ? isFa ? 'درگاه مدل‌ها: فعال' : 'AI Models: LIVE'
                    : isFa ? 'محاسبات قطعی محلی فعال' : 'Deterministic Engine Active'}
                </span>
              </div>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-5 space-y-4">
              <h3 className="text-sm font-semibold text-white">
                {isFa ? 'تحلیلگر شرح شغل (JD Analyzer)' : 'Job Description Analyzer'}
              </h3>
              <textarea
                rows={4}
                value={jdText}
                onChange={(e) => setJdText(e.target.value)}
                placeholder={isFa ? 'متن آگهی شغلی را وارد کنید...' : 'Paste Job Description...'}
                className="w-full rounded-lg border border-white/[0.1] bg-[#0B1220] p-3 text-xs text-white"
              />
              <input
                type="text"
                value={userSkillsInput}
                onChange={(e) => setUserSkillsInput(e.target.value)}
                placeholder={isFa ? 'مهارت‌های شما (با کاما جدا کنید)' : 'Your skills (comma separated)'}
                className="w-full rounded-lg border border-white/[0.1] bg-[#0B1220] p-3 text-xs text-white"
              />
              <button
                type="button"
                onClick={handleAnalyzeJd}
                disabled={!jdText.trim()}
                className="min-h-[38px] rounded-lg bg-[#7C5CFF] px-4 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
              >
                {isFa ? 'تحلیل تطبیق مهارت‌ها' : 'Analyze Match'}
              </button>
              {jdResult && (
                <div className="space-y-2 rounded-lg border border-white/[0.08] bg-[#0B1220] p-4 text-xs text-[#C6D2EA]">
                  <p className="font-semibold text-white">
                    {isFa ? `درصد تطبیق: ${jdResult.matchScore}%` : `Match Score: ${jdResult.matchScore}%`}
                  </p>
                  <p className="text-[11px] text-[#9BA9C6]">{jdResult.summary}</p>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-5 space-y-4">
              <h3 className="text-sm font-semibold text-white">
                {isFa ? 'استودیوی رزومه دوزبانه (خروجی واقعی MD / TXT)' : 'Bilingual Resume Studio'}
              </h3>
              <input
                type="text"
                value={resumeName}
                onChange={(e) => setResumeName(e.target.value)}
                placeholder={isFa ? 'نام و نام خانوادگی' : 'Full Name'}
                className="w-full rounded-lg border border-white/[0.1] bg-[#0B1220] p-2.5 text-xs text-white"
              />
              <input
                type="text"
                value={resumeHeadline}
                onChange={(e) => setResumeHeadline(e.target.value)}
                placeholder={isFa ? 'عنوان شغلی (مثلاً مهندس نرم‌افزار ارشد)' : 'Headline'}
                className="w-full rounded-lg border border-white/[0.1] bg-[#0B1220] p-2.5 text-xs text-white"
              />
              <textarea
                rows={2}
                value={resumeSummary}
                onChange={(e) => setResumeSummary(e.target.value)}
                placeholder={isFa ? 'خلاصه حرفه‌ای...' : 'Professional Summary...'}
                className="w-full rounded-lg border border-white/[0.1] bg-[#0B1220] p-2.5 text-xs text-white"
              />
              <button
                type="button"
                onClick={handleCreateResume}
                disabled={!resumeName.trim()}
                className="min-h-[38px] rounded-lg bg-[#7C5CFF] px-4 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
              >
                {isFa ? 'ایجاد نسخه رزومه' : 'Save Resume'}
              </button>
              {resumes.length > 0 && (
                <div className="space-y-2 border-t border-white/[0.08] pt-3 text-xs">
                  {resumes.slice(0, 3).map((r) => (
                    <div key={r.id} className="flex items-center justify-between rounded-lg bg-white/[0.02] p-2.5">
                      <span className="text-[#C6D2EA]">{r.fullName || r.versionLabel}</span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleExportResume(r.id, r.versionLabel, 'md')}
                          className="text-[11px] text-[#A78BFA] underline cursor-pointer"
                        >
                          Markdown
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportResume(r.id, r.versionLabel, 'txt')}
                          className="text-[11px] text-[#A78BFA] underline cursor-pointer"
                        >
                          Text
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* DEPARTMENT 02: BUSINESS, TRADE & INVESTMENT INTELLIGENCE       */}
      {/* ============================================================== */}
      {selected === 'dept02' && businessOverview && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5">
            <span className="inline-block rounded-md bg-[#7C5CFF]/20 px-2 py-0.5 text-[11px] font-semibold text-[#C4B5FD]">
              {isFa ? 'دپارتمان ۰۲: محاسبات اقتصادی قطعی' : 'Department 02: Deterministic Business'}
            </span>
            <h2 className="text-lg font-bold text-white mt-1">
              {isFa ? businessOverview.department.titleFa : businessOverview.department.titleEn}
            </h2>
            <p className="text-xs text-[#9BA9C6] mt-1 max-w-2xl">
              {isFa ? businessOverview.department.missionFa : businessOverview.department.missionEn}
            </p>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-5 space-y-4">
              <h3 className="text-sm font-semibold text-white">
                {isFa ? 'محاسبه ریاضی نقطه سربه‌سر و حاشیه سود' : 'Break-Even & Unit Economics'}
              </h3>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="text-[#9BA9C6]">{isFa ? 'قیمت فروش واحد (تومان)' : 'Unit Price'}</label>
                  <input type="number" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} className="w-full mt-1 rounded-lg border border-white/[0.1] bg-[#0B1220] p-2 text-white" />
                </div>
                <div>
                  <label className="text-[#9BA9C6]">{isFa ? 'هزینه متغیر هر واحد' : 'Variable Cost'}</label>
                  <input type="number" value={varCost} onChange={(e) => setVarCost(e.target.value)} className="w-full mt-1 rounded-lg border border-white/[0.1] bg-[#0B1220] p-2 text-white" />
                </div>
                <div>
                  <label className="text-[#9BA9C6]">{isFa ? 'هزینه ثابت ماهانه' : 'Monthly Fixed Costs'}</label>
                  <input type="number" value={fixedCost} onChange={(e) => setFixedCost(e.target.value)} className="w-full mt-1 rounded-lg border border-white/[0.1] bg-[#0B1220] p-2 text-white" />
                </div>
                <div>
                  <label className="text-[#9BA9C6]">{isFa ? 'پیش‌بینی فروش ماهانه' : 'Expected Units'}</label>
                  <input type="number" value={expectedUnits} onChange={(e) => setExpectedUnits(e.target.value)} className="w-full mt-1 rounded-lg border border-white/[0.1] bg-[#0B1220] p-2 text-white" />
                </div>
              </div>
              <div className="flex gap-3">
                <button type="button" onClick={handleCalcUnitEcon} className="min-h-[38px] rounded-lg bg-[#7C5CFF] px-4 text-xs font-semibold text-white cursor-pointer">
                  {isFa ? 'محاسبه نقطه سربه‌سر' : 'Calculate Break-Even'}
                </button>
                <button type="button" onClick={handleRunScenarios} className="min-h-[38px] inline-flex items-center gap-1 rounded-lg border border-[#7C5CFF]/60 px-4 text-xs font-semibold text-[#C4B5FD] cursor-pointer">
                  {userTier !== 'PRO' && <Lock className="h-3.5 w-3.5" />}
                  {isFa ? 'سناریوهای سه‌گانه (Pro)' : 'Run Scenarios (Pro)'}
                </button>
              </div>
              {unitEconResult && (
                <div className="space-y-2 rounded-lg border border-white/[0.08] bg-[#0B1220] p-4 text-xs text-[#C6D2EA]">
                  <p className="font-semibold text-white">
                    {isFa ? `نقطه سربه‌سر: ${unitEconResult.breakEvenUnits} واحد` : `Break-Even: ${unitEconResult.breakEvenUnits} units`}
                  </p>
                  <p>{isFa ? `حاشیه مشارکت: ${unitEconResult.contributionMarginPct}%` : `Contribution Margin: ${unitEconResult.contributionMarginPct}%`}</p>
                  <p>{isFa ? `سود/زیان ماهانه: ${unitEconResult.estimatedMonthlyProfit.toLocaleString()} تومان` : `Net Monthly Profit: ${unitEconResult.estimatedMonthlyProfit}`}</p>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-5 space-y-3">
              <h3 className="text-sm font-semibold text-white">
                {isFa ? 'منابع رسمی تجارت بین‌الملل' : 'Official Trade Resources'}
              </h3>
              <div className="space-y-2 text-xs">
                {(businessOverview.officialTradeResources ?? []).map((r: any) => (
                  <div key={r.id} className="flex items-center justify-between border-b border-white/[0.05] py-2 text-[#C6D2EA]">
                    <span>{isFa ? r.titleFa : r.titleEn}</span>
                    <a href={r.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#A78BFA] underline">
                      <span>{r.sourceName}</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* DEPARTMENT 03: EDUCATION & ACADEMIC GUIDANCE                   */}
      {/* ============================================================== */}
      {selected === 'dept03' && educationOverview && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5">
            <span className="inline-block rounded-md bg-[#7C5CFF]/20 px-2 py-0.5 text-[11px] font-semibold text-[#C4B5FD]">
              {isFa ? 'دپارتمان ۰۳: راهنمایی تحصیلی و پژوهشی' : 'Department 03: Academic Guidance'}
            </span>
            <h2 className="text-lg font-bold text-white mt-1">
              {isFa ? educationOverview.department.titleFa : educationOverview.department.titleEn}
            </h2>
            <p className="text-xs text-[#9BA9C6] mt-1 max-w-2xl">
              {isFa ? educationOverview.department.missionFa : educationOverview.department.missionEn}
            </p>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-white">
              {isFa ? 'تولیدکننده برنامه مطالعاتی' : 'Study Plan Generator'}
            </h3>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
              <input value={studyTitle} onChange={(e) => setStudyTitle(e.target.value)} placeholder="Title" className="rounded-lg border border-white/[0.1] bg-[#0B1220] p-2 text-white" />
              <input value={studySubjects} onChange={(e) => setStudySubjects(e.target.value)} placeholder="Subjects" className="rounded-lg border border-white/[0.1] bg-[#0B1220] p-2 text-white" />
              <input type="number" value={hoursPerDay} onChange={(e) => setHoursPerDay(e.target.value)} placeholder="Hours/day" className="rounded-lg border border-white/[0.1] bg-[#0B1220] p-2 text-white" />
              <input type="number" value={horizonWeeks} onChange={(e) => setHorizonWeeks(e.target.value)} placeholder="Weeks" className="rounded-lg border border-white/[0.1] bg-[#0B1220] p-2 text-white" />
            </div>
            <button type="button" onClick={handleGenerateStudyPlan} className="min-h-[38px] rounded-lg bg-[#7C5CFF] px-4 text-xs font-semibold text-white cursor-pointer">
              {isFa ? 'تولید برنامه مطالعاتی' : 'Generate Study Plan'}
            </button>
            {studyPlanResult && (
              <div className="rounded-lg border border-white/[0.08] bg-[#0B1220] p-4 text-xs text-[#C6D2EA]">
                <p className="font-semibold text-white">{studyPlanResult.title} — {studyPlanResult.weeklyTotalHours} hrs/week ({studyPlanResult.planDepth})</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* DEPARTMENT 10: VISA INTERVIEW & APPLICATION SUPPORT            */}
      {/* ============================================================== */}
      {selected === 'dept10' && visaOverview && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="inline-block rounded-md bg-[#7C5CFF]/20 px-2 py-0.5 text-[11px] font-semibold text-[#C4B5FD]">
                  {isFa ? 'دپارتمان ۱۰: تخصصی' : 'Department 10: Flagship'}
                </span>
                <h2 className="text-lg font-bold text-white mt-1">
                  {isFa ? visaOverview.department.titleFa : visaOverview.department.titleEn}
                </h2>
                <p className="text-xs text-[#9BA9C6] mt-1 max-w-2xl">
                  {isFa ? visaOverview.department.missionFa : visaOverview.department.missionEn}
                </p>
              </div>
              <div className="text-end text-xs">
                <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 text-sky-300">
                  {isFa ? 'روادیدهای تحت پوشش: آمریکا، کانادا، شنگن، استرالیا' : 'Covered: US, Canada, Schengen, Australia'}
                </span>
              </div>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Consular Interview Simulator */}
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-5 space-y-4">
              <h3 className="text-sm font-semibold text-white">
                {isFa ? 'شبیه‌ساز مصاحبه کنسولی و ارزیابی پاسخ' : 'Consular Interview Simulator'}
              </h3>
              <label className="block text-xs text-[#9BA9C6]">
                {isFa ? 'انتخاب پرسش رسمی کنسولگری:' : 'Select Consular Question:'}
              </label>
              <select
                value={selectedQuestionId}
                onChange={(e) => setSelectedQuestionId(e.target.value)}
                className="w-full rounded-lg border border-white/[0.1] bg-[#0B1220] p-2.5 text-xs text-white"
              >
                {visaQuestions.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.country}: {isFa ? q.questionFa : q.questionEn}
                  </option>
                ))}
              </select>
              <label className="block text-xs text-[#9BA9C6]">
                {isFa ? 'پاسخ متقاضی (بدون شماره پاسپورت یا اطلاعات محرمانه):' : 'Your Spoken Response Draft:'}
              </label>
              <textarea
                rows={4}
                value={interviewAnswer}
                onChange={(e) => setInterviewAnswer(e.target.value)}
                placeholder={
                  isFa
                    ? 'پاسخ خود را بنویسید (تأکید بر صداقت، موجز بودن و اثبات وابستگی به کشور مبدأ)...'
                    : 'Enter your answer (focus on honesty, conciseness, and home ties)...'
                }
                className="w-full rounded-lg border border-white/[0.1] bg-[#0B1220] p-3 text-xs text-white"
              />
              <button
                type="button"
                onClick={handleEvaluateInterview}
                disabled={!interviewAnswer.trim()}
                className="min-h-[38px] rounded-lg bg-[#7C5CFF] px-4 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
              >
                {isFa ? 'ارزیابی حرفه‌ای پاسخ کنسولی' : 'Evaluate Consular Readiness'}
              </button>
              {interviewResult && (
                <div className="space-y-2 rounded-lg border border-white/[0.08] bg-[#0B1220] p-4 text-xs text-[#C6D2EA]">
                  <div className="flex justify-between items-center">
                    <span className="font-semibold text-white">
                      {isFa ? 'وضعیت آمادگی:' : 'Readiness:'} {interviewResult.evaluatedCriteria.overallReadiness}
                    </span>
                    <span className="text-[11px] text-[#A78BFA]">
                      {isFa ? `نمره پیوند با کشور: ${interviewResult.evaluatedCriteria.intentToReturnScore}/10` : `Home Ties: ${interviewResult.evaluatedCriteria.intentToReturnScore}/10`}
                    </span>
                  </div>
                  <ul className="list-disc list-inside space-y-1 text-[11px] text-[#9BA9C6] pt-1">
                    {(isFa ? interviewResult.actionableFeedbackFa : interviewResult.actionableFeedbackEn).map((f: string, i: number) => (
                      <li key={i}>{f}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* Refusal History Analyzer */}
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-5 space-y-4">
              <h3 className="text-sm font-semibold text-white">
                {isFa ? 'تحلیل دلایل ریجکتی و بندهای قانونی' : 'Visa Refusal Clause Analyzer'}
              </h3>
              <label className="block text-xs text-[#9BA9C6]">
                {isFa ? 'بند رد صادرشده در نامه سفارت:' : 'Refusal Clause from Consular Letter:'}
              </label>
              <select
                value={refusalClauseCode}
                onChange={(e) => setRefusalClauseCode(e.target.value)}
                className="w-full rounded-lg border border-white/[0.1] bg-[#0B1220] p-2.5 text-xs text-white"
              >
                {(visaOverview.refusalClausesSummary ?? []).map((c: any) => (
                  <option key={c.code} value={c.code}>
                    {c.country} — {isFa ? c.titleFa : c.titleEn}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleAnalyzeRefusal}
                className="min-h-[38px] rounded-lg bg-[#7C5CFF] px-4 text-xs font-semibold text-white cursor-pointer"
              >
                {isFa ? 'تحلیل ریشه‌ای و چک‌لیست اقدام مجدد' : 'Analyze Refusal & Checklist'}
              </button>
              {refusalResult && (
                <div className="space-y-3 rounded-lg border border-white/[0.08] bg-[#0B1220] p-4 text-xs text-[#C6D2EA]">
                  <p className="font-semibold text-white">{isFa ? refusalResult.statedReasonFa : refusalResult.statedReasonEn}</p>
                  <div>
                    <p className="text-[11px] font-semibold text-[#A78BFA]">{isFa ? 'توصیه‌های اقدام مجدد:' : 'Reapplication Checklist:'}</p>
                    <ul className="list-disc list-inside space-y-1 text-[11px] text-[#9BA9C6] pt-1">
                      {refusalResult.reapplicationChecklist.map((item: any, i: number) => (
                        <li key={i}>{isFa ? item.itemFa : item.itemEn}</li>
                      ))}
                    </ul>
                  </div>
                  <p className="text-[10px] text-amber-300/80 pt-2 border-t border-white/[0.06]">
                    {isFa ? refusalResult.reversalDisclaimerFa : refusalResult.reversalDisclaimerEn}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* DEPARTMENT 11: IMMIGRATION GUIDANCE & ANTI-FRAUD               */}
      {/* ============================================================== */}
      {selected === 'dept11' && immigrationOverview && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5">
            <span className="inline-block rounded-md bg-[#7C5CFF]/20 px-2 py-0.5 text-[11px] font-semibold text-[#C4B5FD]">
              {isFa ? 'دپارتمان ۱۱: حفاظت از حقوق متقاضی' : 'Department 11: Anti-Fraud & Verification'}
            </span>
            <h2 className="text-lg font-bold text-white mt-1">
              {isFa ? immigrationOverview.department.titleFa : immigrationOverview.department.titleEn}
            </h2>
            <p className="text-xs text-[#9BA9C6] mt-1 max-w-2xl">
              {isFa ? immigrationOverview.department.missionFa : immigrationOverview.department.missionEn}
            </p>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Scam Warning Detector */}
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-5 space-y-4">
              <h3 className="text-sm font-semibold text-white">
                {isFa ? 'آشکارساز ترفندهای کلاهبرداری مهاجرتی' : 'Scam Warning Detector'}
              </h3>
              <p className="text-xs text-[#9BA9C6]">
                {isFa
                  ? 'متن پیامک، چت یا آگهی مؤسسه را قرار دهید تا موارد مشکوک (ویزای تضمینی، حساب شخصی، وقت جعلی) اسکن شود:'
                  : 'Paste agency advertisement or proposal text to detect high-risk signals:'}
              </p>
              <textarea
                rows={3}
                value={scamText}
                onChange={(e) => setScamText(e.target.value)}
                className="w-full rounded-lg border border-white/[0.1] bg-[#0B1220] p-3 text-xs text-white"
              />
              <button
                type="button"
                onClick={handleScanScam}
                disabled={!scamText.trim()}
                className="min-h-[38px] rounded-lg bg-[#7C5CFF] px-4 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
              >
                {isFa ? 'غربالگری ریسک کلاهبرداری' : 'Scan for Red Flags'}
              </button>
              {scamResult && (
                <div className="space-y-2 rounded-lg border border-white/[0.08] bg-[#0B1220] p-4 text-xs text-[#C6D2EA]">
                  <div className="flex justify-between items-center">
                    <span className="font-semibold text-white">
                      {isFa ? 'سطح ریسک:' : 'Risk Level:'} {scamResult.overallRisk}
                    </span>
                    <span className="text-[11px] text-amber-300">
                      {isFa ? `امتیاز خطر: ${scamResult.riskScore}/100` : `Risk Score: ${scamResult.riskScore}/100`}
                    </span>
                  </div>
                  <div className="space-y-1.5 pt-2">
                    {scamResult.signals.map((sig: any) => (
                      <div key={sig.code} className="border-b border-white/[0.05] pb-1.5">
                        <p className="font-semibold text-rose-300 text-[11px]">{isFa ? sig.titleFa : sig.titleEn}</p>
                        <p className="text-[10px] text-[#9BA9C6]">{isFa ? sig.explanationFa : sig.explanationEn}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Service Provider Official Registry Check */}
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-5 space-y-4">
              <h3 className="text-sm font-semibold text-white">
                {isFa ? 'اعتبارسنجی پروانه در مراجع دولتی (CICC / OMARA / DOJ)' : 'Official Registry Check'}
              </h3>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="text-[#9BA9C6]">{isFa ? 'کشور مقصد' : 'Country'}</label>
                  <input type="text" value={providerCountry} onChange={(e) => setProviderCountry(e.target.value)} className="w-full mt-1 rounded-lg border border-white/[0.1] bg-[#0B1220] p-2 text-white" />
                </div>
                <div>
                  <label className="text-[#9BA9C6]">{isFa ? 'شماره پروانه ادعایی' : 'Claimed License'}</label>
                  <input type="text" value={providerLicense} onChange={(e) => setProviderLicense(e.target.value)} className="w-full mt-1 rounded-lg border border-white/[0.1] bg-[#0B1220] p-2 text-white" />
                </div>
              </div>
              <div>
                <label className="text-[#9BA9C6] text-xs">{isFa ? 'نام وکیل یا مؤسسه' : 'Provider/Lawyer Name'}</label>
                <input type="text" value={providerName} onChange={(e) => setProviderName(e.target.value)} className="w-full mt-1 rounded-lg border border-white/[0.1] bg-[#0B1220] p-2 text-xs text-white" />
              </div>
              <button
                type="button"
                onClick={handleVerifyProvider}
                className="min-h-[38px] rounded-lg bg-[#7C5CFF] px-4 text-xs font-semibold text-white cursor-pointer"
              >
                {isFa ? 'استعلام در پایگاه رسمی' : 'Verify License'}
              </button>
              {providerCheckResult && (
                <div className="space-y-2 rounded-lg border border-white/[0.08] bg-[#0B1220] p-4 text-xs text-[#C6D2EA]">
                  <p className="font-semibold text-white">{isFa ? providerCheckResult.statusNoteFa : providerCheckResult.statusNoteEn}</p>
                  {providerCheckResult.registryQueryUrl && (
                    <a
                      href={providerCheckResult.registryQueryUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[#A78BFA] underline text-[11px]"
                    >
                      <span>{isFa ? 'ورود مستقیم به پایگاه استعلام رسمی' : 'Search Directly on Official Portal'}</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* DEPARTMENT 12: ADDICTION RECOVERY & FAMILY SUPPORT             */}
      {/* ============================================================== */}
      {selected === 'dept12' && addictionOverview && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5">
            <span className="inline-block rounded-md bg-[#7C5CFF]/20 px-2 py-0.5 text-[11px] font-semibold text-[#C4B5FD]">
              {isFa ? 'دپارتمان ۱۲: همراهی دلسوزانه و علمی' : 'Department 12: Recovery & Family Companion'}
            </span>
            <h2 className="text-lg font-bold text-white mt-1">
              {isFa ? addictionOverview.department.titleFa : addictionOverview.department.titleEn}
            </h2>
            <p className="text-xs text-[#9BA9C6] mt-1 max-w-2xl">
              {isFa ? addictionOverview.department.missionFa : addictionOverview.department.missionEn}
            </p>
          </div>

          {/* Emergency Hotlines Banner */}
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-bold flex items-center gap-1.5 text-sm">
                <AlertTriangle className="h-4 w-4 text-rose-300" />
                {isFa ? 'خطوط رسمی اورژانس و مشاوره رایگان' : 'Emergency & Official Free Helplines'}
              </p>
              <p className="text-[11px] text-rose-200/90 mt-0.5">
                {isFa
                  ? 'اورژانس پزشکی ۱۱۵ (اوردوز و قطع ناگهانی) · خط ملی مشاوره اعتیاد بهزیستی ۰۹۶۲۸ · اورژانس اجتماعی ۱۲۳ · صدای مشاور ۱۴۸۰'
                  : 'Medical Emergency 115 · National Addiction Line 09628 · Social Emergency 123 · Psychological Counseling 1480'}
              </p>
            </div>
            <span className="rounded-lg bg-rose-500/20 px-3 py-1 font-semibold text-rose-200 text-xs">
              09628 / 115
            </span>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Substance Profile & Safety */}
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-5 space-y-4">
              <h3 className="text-sm font-semibold text-white">
                {isFa ? 'شناخت علمی مواد و خطرات قطع ناگهانی' : 'Substance Education & Withdrawal Safety'}
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {(addictionOverview.substancesCovered ?? []).map((s: any) => (
                  <button
                    key={s.code}
                    type="button"
                    onClick={() => handleInspectSubstance(s.code)}
                    className={`rounded-lg border p-2 text-start text-xs cursor-pointer ${
                      selectedSubstance === s.code
                        ? 'border-[#7C5CFF] bg-[#7C5CFF]/20 text-white'
                        : 'border-white/[0.08] bg-white/[0.02] text-[#9BA9C6]'
                    }`}
                  >
                    <p className="font-semibold line-clamp-1">{isFa ? s.nameFa : s.nameEn}</p>
                    <span className="text-[10px] text-amber-400">{s.abruptCessationRisk}</span>
                  </button>
                ))}
              </div>
              {substanceDetail && (
                <div className="space-y-2 rounded-lg border border-white/[0.08] bg-[#0B1220] p-4 text-xs text-[#C6D2EA]">
                  <p className="font-semibold text-white">{isFa ? substanceDetail.nameFa : substanceDetail.nameEn}</p>
                  <p className="text-[11px] text-[#9BA9C6]">{isFa ? substanceDetail.descriptionFa : substanceDetail.descriptionEn}</p>
                  <div className="p-2.5 rounded bg-amber-500/10 border border-amber-500/20 text-amber-200 text-[11px]">
                    <p className="font-bold">{isFa ? 'هشدار قطع ناگهانی:' : 'Abrupt Cessation Warning:'}</p>
                    <p>{isFa ? substanceDetail.commonWithdrawalWarningFa : substanceDetail.commonWithdrawalWarningEn}</p>
                  </div>
                </div>
              )}
            </div>

            {/* Daily Journal & Goals */}
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-5 space-y-4">
              <h3 className="text-sm font-semibold text-white">
                {isFa ? 'ژورنال روزانه با محافظت ویژه و فیلتر اطلاعات هویتی' : 'Private Daily Journal (PII-Filtered)'}
              </h3>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="text-[#9BA9C6]">{isFa ? 'سطح خلق امروز (۱ تا ۵)' : 'Mood (1-5)'}</label>
                  <input type="number" min="1" max="5" value={journalMood} onChange={(e) => setJournalMood(Number(e.target.value))} className="w-full mt-1 rounded-lg border border-white/[0.1] bg-[#0B1220] p-2 text-white" />
                </div>
                <div>
                  <label className="text-[#9BA9C6]">{isFa ? 'سطح وسوسه/استرس (۱ تا ۵)' : 'Craving/Stress (1-5)'}</label>
                  <input type="number" min="1" max="5" value={journalStress} onChange={(e) => setJournalStress(Number(e.target.value))} className="w-full mt-1 rounded-lg border border-white/[0.1] bg-[#0B1220] p-2 text-white" />
                </div>
              </div>
              <textarea
                rows={3}
                value={journalReflection}
                onChange={(e) => setJournalReflection(e.target.value)}
                placeholder={isFa ? 'یادداشت روزانه احساسات یا موفقیت‌ها...' : 'Daily reflections or trigger notes...'}
                className="w-full rounded-lg border border-white/[0.1] bg-[#0B1220] p-2.5 text-xs text-white"
              />
              <button
                type="button"
                onClick={handleLogJournal}
                className="min-h-[38px] rounded-lg bg-[#7C5CFF] px-4 text-xs font-semibold text-white cursor-pointer"
              >
                {isFa ? 'ثبت در ژورنال شخصی' : 'Log Journal Entry'}
              </button>
              {journalSavedMsg && (
                <p className="text-xs text-emerald-300 font-semibold">{journalSavedMsg}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

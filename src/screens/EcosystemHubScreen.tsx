import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  Clock,
  ExternalLink,
  Layers,
  Lock,
  MessageSquareText,
  Scale,
  ShieldCheck,
  Sparkles,
  Star,
} from 'lucide-react';
import { apiClient, ApiClientError } from '../lib/apiClient';
import { FlagshipDepartmentsPanel } from '../components/ecosystem/FlagshipDepartmentsPanel';
import type { Locale } from '../types/tavana';

interface EcosystemHubScreenProps {
  locale: Locale;
  onNavigateToWallet: () => void;
}

type HubTab = 'flagship' | 'departments' | 'creative' | 'reviews' | 'overview';

export const EcosystemHubScreen: React.FC<EcosystemHubScreenProps> = ({
  locale,
  onNavigateToWallet,
}) => {
  const isFa = locale === 'fa';
  const [activeTab, setActiveTab] = useState<HubTab>('departments');
  const [tierFilter, setTierFilter] = useState<'ALL' | 'PLUS' | 'PRO'>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [overview, setOverview] = useState<Record<string, any> | null>(null);
  const [departments, setDepartments] = useState<Array<Record<string, any>>>([]);
  const [creativeServices, setCreativeServices] = useState<Array<Record<string, any>>>([]);
  const [consultations, setConsultations] = useState<Array<Record<string, any>>>([]);
  const [userTier, setUserTier] = useState<string>('FREE');

  // Selected department workspace & dedicated public review page
  const [selectedDeptCode, setSelectedDeptCode] = useState<string>('visa-immigration');
  const [deptDetail, setDeptDetail] = useState<Record<string, any> | null>(null);
  const [reviewData, setReviewData] = useState<Record<string, any> | null>(null);
  const [intakeValues, setIntakeValues] = useState<Record<string, string>>({});
  const [actionMessage, setActionMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Council plan state
  const [councilBudget, setCouncilBudget] = useState<'economy' | 'balanced' | 'full_council'>('economy');
  const [councilPlan, setCouncilPlan] = useState<Record<string, any> | null>(null);

  // Verified review form state
  const [selectedConsultationId, setSelectedConsultationId] = useState('');
  const [chosenPublicName, setChosenPublicName] = useState('');
  const [rating, setRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewBody, setReviewBody] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, deptRes, crRes, cnsRes] = await Promise.all([
        apiClient.getEcosystemOverview(),
        apiClient.listEcosystemDepartments(),
        apiClient.getEcosystemCreativeServices(),
        apiClient.listEcosystemConsultations().catch(() => ({ count: 0, consultations: [] })),
      ]);
      setOverview(ov);
      setDepartments(deptRes.departments);
      setCreativeServices(crRes.services);
      setUserTier(crRes.userTier);
      setConsultations(cnsRes.consultations);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load ecosystem data.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadDepartmentDetail = useCallback(async (code: string) => {
    try {
      const res = await apiClient.getEcosystemDepartmentDetail(code);
      setDeptDetail(res.department);
      setReviewData(res.reviews);
      const defaults: Record<string, string> = {};
      for (const f of res.department.intakeFields ?? []) {
        if (f.type === 'select' && f.options?.[0]?.value) {
          defaults[f.key] = f.options[0].value;
        } else if (f.type === 'number') {
          defaults[f.key] = '3';
        } else {
          defaults[f.key] = '';
        }
      }
      setIntakeValues(defaults);
      setCouncilPlan(null);
    } catch (err) {
      setActionMessage({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to load department.',
      });
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (selectedDeptCode) {
      void loadDepartmentDetail(selectedDeptCode);
    }
  }, [selectedDeptCode, loadDepartmentDetail]);

  const filteredDepartments = useMemo(() => {
    if (tierFilter === 'ALL') return departments;
    return departments.filter((d) => d.minTier === tierFilter);
  }, [departments, tierFilter]);

  const completedConsultationsForSelectedDept = useMemo(
    () =>
      consultations.filter(
        (c) => c.departmentCode === selectedDeptCode && c.status === 'COMPLETED',
      ),
    [consultations, selectedDeptCode],
  );

  useEffect(() => {
    setSelectedConsultationId(completedConsultationsForSelectedDept[0]?.id ?? '');
  }, [completedConsultationsForSelectedDept]);

  const handleStartConsultation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deptDetail) return;
    setSubmitting(true);
    setActionMessage(null);
    try {
      const payload: Record<string, string | number> = {};
      for (const f of deptDetail.intakeFields ?? []) {
        const raw = intakeValues[f.key] ?? '';
        payload[f.key] = f.type === 'number' ? Number(raw || 0) : raw;
      }
      const res = await apiClient.startEcosystemConsultation({
        departmentCode: deptDetail.code,
        intakeData: payload,
      });
      setConsultations((prev) => [res.consultation, ...prev]);
      setActionMessage({
        kind: 'ok',
        text: isFa
          ? 'پرونده مشاوره ساختاریافته با موفقیت ثبت شد.'
          : 'Structured consultation record created.',
      });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setActionMessage({ kind: 'err', text: err.payload.message });
      } else {
        setActionMessage({
          kind: 'err',
          text: err instanceof Error ? err.message : 'Unable to start consultation.',
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCompleteConsultation = async (id: string) => {
    setSubmitting(true);
    setActionMessage(null);
    try {
      const res = await apiClient.completeEcosystemConsultation(id);
      setConsultations((prev) => prev.map((c) => (c.id === id ? res.consultation : c)));
      setActionMessage({
        kind: 'ok',
        text: isFa
          ? 'مشاوره تکمیل شد؛ اکنون می‌توانید نظر تاییدشده ۱۲ روزه خود را برای این دپارتمان ثبت کنید.'
          : 'Consultation completed. You are now eligible to submit a verified 12-day review for this department.',
      });
    } catch (err) {
      setActionMessage({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to complete consultation.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handlePlanCouncil = async () => {
    if (!deptDetail) return;
    setSubmitting(true);
    setActionMessage(null);
    try {
      const res = await apiClient.planEcosystemCouncil(deptDetail.code, {
        budgetMode: councilBudget,
        taskType: intakeValues.taskType || intakeValues.mode || 'quick_fix',
      });
      setCouncilPlan(res.plan);
    } catch (err) {
      setActionMessage({
        kind: 'err',
        text: err instanceof ApiClientError ? err.payload.message : 'Failed to plan council.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedConsultationId) return;
    setSubmitting(true);
    setActionMessage(null);
    try {
      await apiClient.submitEcosystemReview(selectedDeptCode, {
        consultationId: selectedConsultationId,
        chosenPublicName: chosenPublicName.trim() || null,
        rating,
        title: reviewTitle,
        body: reviewBody,
      });
      setReviewTitle('');
      setReviewBody('');
      await loadDepartmentDetail(selectedDeptCode);
      setActionMessage({
        kind: 'ok',
        text: isFa
          ? 'نظر تاییدشده شما با دوره انتشار شفاف ۱۲ روزه منتشر شد.'
          : 'Your verified review is now published for exactly 12 complete days.',
      });
    } catch (err) {
      setActionMessage({
        kind: 'err',
        text: err instanceof ApiClientError ? err.payload.message : 'Review submission rejected.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const stats = reviewData?.stats;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-white/[0.08] pb-5">
        <div className="space-y-1.5">
          <p className="text-xs font-medium tracking-wide text-[#A78BFA]">
            {isFa ? 'اکوسیستم یکپارچه AIinALL' : 'AIinALL Integrated Ecosystem'}
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            {isFa ? 'روتر + سرویس‌های خلاق + دپارتمان‌های مشاوره' : 'Router · Services · Advisory'}
          </h1>
          <p className="text-sm text-[#9BA9C6]">
            {isFa
              ? '۱۲ دپارتمان و شورای تخصصی با سهمیه‌بندی مرکزی سرور و نظرات کاملاً شفاف ۱۲ روزه.'
              : '12 specialized departments & councils with centralized quotas and immutable 12-day verified reviews.'}
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs text-[#C6D2EA]">
          <span>
            {isFa ? 'پلن فعلی:' : 'Current tier:'}{' '}
            <strong className="text-white">{userTier}</strong>
          </span>
          <button
            type="button"
            onClick={onNavigateToWallet}
            className="min-h-[40px] rounded-xl bg-[#7C5CFF] px-4 text-xs font-semibold text-white hover:bg-[#6D4CEB] transition-colors cursor-pointer"
          >
            {isFa ? 'مدیریت اشتراک و کیف پول' : 'Manage Plan & Wallet'}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-white/[0.07] pb-3">
        {(
          [
            { id: 'flagship', fa: 'دپارتمان‌های ۰۱، ۰۲ و ۰۳', en: 'Depts 01 · 02 · 03', Icon: Briefcase },
            { id: 'departments', fa: 'دپارتمان‌های تخصصی (۱۲)', en: 'Advisory Departments (12)', Icon: Layers },
            { id: 'creative', fa: 'سرویس‌های خلاقانه', en: 'Creative Services', Icon: Sparkles },
            { id: 'reviews', fa: 'نظرات شفاف ۱۲ روزه', en: '12-Day Verified Reviews', Icon: Scale },
            { id: 'overview', fa: 'سه ستون اکوسیستم', en: 'Ecosystem Pillars', Icon: ShieldCheck },
          ] as const
        ).map(({ id, fa, en, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === id
                ? 'bg-[#7C5CFF]/20 text-white border border-[#7C5CFF]/40'
                : 'text-[#9BA9C6] border border-white/[0.06] hover:bg-white/[0.04]'
            }`}
          >
            <Icon className="h-4 w-4 text-[#A78BFA]" />
            <span>{isFa ? fa : en}</span>
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">
          {error}
        </div>
      )}

      {actionMessage && (
        <div
          className={`rounded-xl border p-4 text-sm ${
            actionMessage.kind === 'ok'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-100'
              : 'border-amber-500/30 bg-amber-500/10 text-amber-100'
          }`}
        >
          {actionMessage.text}
        </div>
      )}

      {loading && (
        <p className="text-sm text-[#8A99BA]">
          {isFa ? 'در حال بارگذاری اطلاعات زنده از سرور…' : 'Loading live ecosystem data…'}
        </p>
      )}

      {/* TAB 0: FLAGSHIP DEPARTMENTS 01, 02, 03 */}
      {!loading && activeTab === 'flagship' && (
        <FlagshipDepartmentsPanel
          locale={locale}
          userTier={userTier}
          onNavigateToWallet={onNavigateToWallet}
        />
      )}

      {/* TAB 1: SPECIALIZED DEPARTMENTS */}
      {!loading && activeTab === 'departments' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-2">
            {(['ALL', 'PLUS', 'PRO'] as const).map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => setTierFilter(tier)}
                className={`min-h-[36px] rounded-lg px-3.5 text-xs font-medium cursor-pointer ${
                  tierFilter === tier
                    ? 'bg-white text-[#070B14]'
                    : 'bg-white/[0.05] text-[#C6D2EA] hover:bg-white/[0.1]'
                }`}
              >
                {tier === 'ALL' ? (isFa ? 'همه (۱۲)' : 'All (12)') : tier}
              </button>
            ))}
          </div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredDepartments.map((dept) => {
              const selected = dept.code === selectedDeptCode;
              const unlocked =
                dept.minTier === 'PLUS'
                  ? userTier === 'PLUS' || userTier === 'PRO'
                  : userTier === 'PRO';
              return (
                <button
                  key={dept.code}
                  type="button"
                  onClick={() => {
                    setSelectedDeptCode(dept.code);
                    setActionMessage(null);
                  }}
                  className={`flex flex-col justify-between gap-3 rounded-2xl border p-5 text-start transition-colors cursor-pointer ${
                    selected
                      ? 'border-[#7C5CFF] bg-[#7C5CFF]/12'
                      : 'border-white/[0.08] bg-[#0D1426] hover:border-white/[0.2]'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-semibold">
                      <span className={dept.minTier === 'PRO' ? 'text-[#A78BFA]' : 'text-emerald-300'}>
                        {dept.minTier}
                      </span>
                      {!unlocked && <Lock className="h-3.5 w-3.5 text-[#8A99BA]" />}
                    </div>
                    <h3 className="text-base font-semibold text-white">
                      {isFa ? dept.titleFa : dept.titleEn}
                    </h3>
                    <p className="text-xs leading-6 text-[#9BA9C6]">
                      {isFa ? dept.missionFa : dept.missionEn}
                    </p>
                  </div>
                  <div className="flex items-center justify-between border-t border-white/[0.06] pt-3 text-[11px] text-[#8A99BA]">
                    <span>
                      {dept.reviewStats?.activeCount ?? 0}{' '}
                      {isFa ? 'نظر فعال (۱۲ روزه)' : 'active 12d reviews'}
                    </span>
                    <span className="text-[#DCE6FA]">
                      {dept.reviewStats?.averageRating != null
                        ? `${dept.reviewStats.averageRating} / 5`
                        : isFa
                          ? 'بدون رأی'
                          : 'No ratings'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Dedicated Workspace Panel for Selected Department */}
          {deptDetail && (
            <section className="rounded-2xl border border-white/[0.1] bg-[#0D1426] p-6 space-y-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between border-b border-white/[0.08] pb-4">
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-[#A78BFA]">
                    {deptDetail.minTier} · {isFa ? 'دپارتمان تخصصی' : 'Specialized Department'}
                  </div>
                  <h2 className="text-xl font-bold text-white">
                    {isFa ? deptDetail.titleFa : deptDetail.titleEn}
                  </h2>
                  {(deptDetail.mottoFa || deptDetail.mottoEn) && (
                    <p className="text-xs italic text-[#C6D2EA]">
                      “{isFa ? deptDetail.mottoFa : deptDetail.mottoEn}”
                    </p>
                  )}
                  <p className="text-sm text-[#9BA9C6]">
                    {isFa ? deptDetail.missionFa : deptDetail.missionEn}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('reviews')}
                  className="shrink-0 min-h-[40px] rounded-xl border border-white/[0.12] px-4 text-xs font-medium text-[#DCE6FA] hover:bg-white/[0.05] cursor-pointer"
                >
                  {isFa ? 'صفحه نظرات شفاف این دپارتمان' : 'Public 12-Day Review Page'}
                </button>
              </div>

              {/* Mandatory Limitation / Safety Notice */}
              <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-4 space-y-1 text-xs leading-6 text-amber-100">
                <div className="flex items-center gap-2 font-semibold">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{isFa ? 'محدودیت و ارجاع تخصصی' : 'Scope Limitations & Professional Referral'}</span>
                </div>
                <p>{isFa ? deptDetail.limitationNoticeFa : deptDetail.limitationNoticeEn}</p>
                <p className="text-amber-200/90">{isFa ? deptDetail.referralRuleFa : deptDetail.referralRuleEn}</p>
              </div>

              {/* Official Sources */}
              {Array.isArray(deptDetail.verifiedResources) && deptDetail.verifiedResources.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-[#C6D2EA]">
                    {isFa ? 'منابع معتبر و آخرین به‌روزرسانی' : 'Verified Sources & Last Updated'}
                  </h3>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {deptDetail.verifiedResources.map((res: Record<string, any>, idx: number) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-[#070B14]/70 px-3.5 py-2.5 text-xs"
                      >
                        <div>
                          <div className="font-medium text-white">
                            {isFa ? res.titleFa : res.titleEn}
                          </div>
                          <div className="text-[11px] text-[#8A99BA]">
                            {res.sourceName} · {res.lastUpdated}
                          </div>
                        </div>
                        {res.url && (
                          <a
                            href={res.url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[#A78BFA] hover:text-white"
                            aria-label={res.sourceName}
                          >
                            <ExternalLink className="h-4 w-4" />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Council Selective Planner (if Council Department) */}
              {deptDetail.category === 'MULTI_AGENT_COUNCIL' && (
                <div className="rounded-xl border border-[#7C5CFF]/25 bg-[#7C5CFF]/8 p-4 space-y-3">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="text-xs text-[#DCE6FA]">
                      <strong className="text-white">
                        {isFa ? 'انتخاب هوشمند اعضای شورا بر اساس بودجه' : 'Budget-Aware Selective Council Planner'}
                      </strong>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {(['economy', 'balanced', 'full_council'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setCouncilBudget(m)}
                          className={`min-h-[34px] rounded-lg px-3 text-xs cursor-pointer ${
                            councilBudget === m ? 'bg-[#7C5CFF] text-white' : 'bg-white/[0.06] text-[#C6D2EA]'
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => void handlePlanCouncil()}
                        disabled={submitting}
                        className="min-h-[34px] rounded-lg bg-white px-3 text-xs font-semibold text-[#070B14] cursor-pointer"
                      >
                        {isFa ? 'چینش شورا' : 'Plan Council'}
                      </button>
                    </div>
                  </div>
                  {councilPlan && (
                    <div className="text-xs text-[#C6D2EA] space-y-1">
                      <p>
                        {isFa ? 'نقش‌های انتخاب‌شده:' : 'Selected roles:'}{' '}
                        {(councilPlan.selectedRoles ?? []).map((r: any) => `${r.roleCode} (${r.preferredModelFamily})`).join(' · ')}
                      </p>
                      <p className="text-[#8A99BA]">
                        {isFa ? 'نقش‌های حذف‌شده برای صرفه‌جویی:' : 'Skipped for budget:'} {councilPlan.skippedRolesCount}
                        {councilPlan.approvalGateRequired
                          ? isFa
                            ? ' · دروازه تأیید انسانی فعال است'
                            : ' · Human approval gate required'
                          : ''}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Structured Intake Form */}
              <form onSubmit={(e) => void handleStartConsultation(e)} className="space-y-4">
                <h3 className="text-sm font-semibold text-white">
                  {isFa ? 'فرم پذیرش ساختاریافته و شروع مشاوره' : 'Structured Intake & Start Consultation'}
                </h3>
                <div className="grid gap-4 md:grid-cols-2">
                  {(deptDetail.intakeFields ?? []).map((field: Record<string, any>) => (
                    <div
                      key={field.key}
                      className={field.type === 'textarea' ? 'md:col-span-2 space-y-1.5' : 'space-y-1.5'}
                    >
                      <label className="block text-xs font-medium text-[#C6D2EA]">
                        {isFa ? field.labelFa : field.labelEn}
                        {field.required && <span className="text-red-400"> *</span>}
                      </label>
                      {field.type === 'select' ? (
                        <select
                          value={intakeValues[field.key] ?? ''}
                          onChange={(e) =>
                            setIntakeValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                          }
                          className="w-full min-h-[44px] rounded-xl border border-white/[0.12] bg-[#070B14] px-3 text-sm text-white"
                        >
                          {(field.options ?? []).map((opt: Record<string, any>) => (
                            <option key={opt.value} value={opt.value}>
                              {isFa ? opt.labelFa : opt.labelEn}
                            </option>
                          ))}
                        </select>
                      ) : field.type === 'textarea' ? (
                        <textarea
                          rows={3}
                          value={intakeValues[field.key] ?? ''}
                          required={Boolean(field.required)}
                          placeholder={isFa ? field.placeholderFa : field.placeholderEn}
                          onChange={(e) =>
                            setIntakeValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                          }
                          className="w-full rounded-xl border border-white/[0.12] bg-[#070B14] p-3 text-sm text-white"
                        />
                      ) : (
                        <input
                          type={field.type === 'number' ? 'number' : 'text'}
                          min={field.type === 'number' ? 1 : undefined}
                          max={field.type === 'number' ? 7 : undefined}
                          required={Boolean(field.required)}
                          value={intakeValues[field.key] ?? ''}
                          placeholder={isFa ? field.placeholderFa : field.placeholderEn}
                          onChange={(e) =>
                            setIntakeValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                          }
                          className="w-full min-h-[44px] rounded-xl border border-white/[0.12] bg-[#070B14] px-3 text-sm text-white"
                        />
                      )}
                    </div>
                  ))}
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[46px] rounded-xl bg-[#7C5CFF] px-6 text-sm font-semibold text-white hover:bg-[#6D4CEB] transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isFa ? 'شروع مشاوره تخصصی' : 'Start Specialized Consultation'}
                </button>
              </form>

              {/* User's Consultations in This Department */}
              <div className="space-y-3 border-t border-white/[0.08] pt-5">
                <h3 className="text-sm font-semibold text-white">
                  {isFa ? 'سوابق مشاوره شما در این دپارتمان' : 'Your Consultation History in This Department'}
                </h3>
                {consultations.filter((c) => c.departmentCode === selectedDeptCode).length === 0 ? (
                  <p className="text-xs text-[#8A99BA]">
                    {isFa
                      ? 'هنوز مشاوره‌ای در این دپارتمان ثبت نکرده‌اید.'
                      : 'No consultations started in this department yet.'}
                  </p>
                ) : (
                  <div className="space-y-3">
                    {consultations
                      .filter((c) => c.departmentCode === selectedDeptCode)
                      .map((c) => (
                        <div
                          key={c.id}
                          className="rounded-xl border border-white/[0.08] bg-[#070B14]/70 p-4 space-y-2 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono text-[#DCE6FA]">{c.id}</span>
                            <span className={c.status === 'COMPLETED' ? 'text-emerald-300 font-semibold' : 'text-amber-300'}>
                              {c.status}
                            </span>
                          </div>
                          {(c.messages ?? []).map((m: Record<string, any>) => (
                            <p
                              key={m.id}
                              className={
                                m.role === 'system_safety'
                                  ? 'rounded-lg bg-red-500/15 border border-red-500/30 p-2.5 text-red-100 leading-6'
                                  : 'text-[#C6D2EA] leading-6'
                              }
                            >
                              {m.content}
                            </p>
                          ))}
                          {c.status === 'ACTIVE' && (
                            <button
                              type="button"
                              onClick={() => void handleCompleteConsultation(c.id)}
                              disabled={submitting}
                              className="min-h-[38px] rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3.5 text-xs font-medium text-emerald-100 cursor-pointer"
                            >
                              {isFa ? 'تکمیل مشاوره (فعال‌سازی حق ثبت نظر)' : 'Complete Consultation (Unlock Verified Review)'}
                            </button>
                          )}
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      )}

      {/* TAB 2: CREATIVE SERVICES */}
      {!loading && activeTab === 'creative' && (
        <div className="grid gap-4 md:grid-cols-2">
          {creativeServices.map((svc) => (
            <div
              key={svc.code}
              className="rounded-2xl border border-white/[0.08] bg-[#0D1426] p-5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#A78BFA]">{svc.minTier}</span>
                <span className="text-xs text-[#9BA9C6]">{svc.runtimeStatus}</span>
              </div>
              <h3 className="text-base font-semibold text-white">
                {isFa ? svc.titleFa : svc.titleEn}
              </h3>
              <p className="text-xs leading-6 text-[#9BA9C6]">
                {isFa ? svc.descriptionFa : svc.descriptionEn}
              </p>
              <p className="rounded-xl bg-[#070B14] border border-white/[0.06] p-3 text-xs text-[#DCE6FA]">
                {isFa ? svc.runtimeNoteFa : svc.runtimeNoteEn}
              </p>
              {svc.quotaLimit !== null && (
                <p className="text-xs text-[#8A99BA]">
                  {isFa ? 'سهمیه پلن شما:' : 'Your tier quota:'} <strong className="text-white">{svc.quotaLimit}</strong> {svc.quotaUnit}
                </p>
              )}
              {svc.consentRequired && (
                <p className="text-xs text-amber-200">
                  {isFa
                    ? 'حفظ هویت صوتی نیازمند تأیید صریح رضایت صاحب صدا است.'
                    : 'Explicit voice-owner consent is mandatory for voice identity preservation.'}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {/* TAB 3: PUBLIC 12-DAY VERIFIED REVIEWS */}
      {!loading && activeTab === 'reviews' && (
        <div className="space-y-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-white">
                {isFa ? 'صفحه عمومی نظرات تاییدشده (دقیقاً ۱۲ روز انتشار)' : 'Public Verified Reviews (Exact 12-Day Rule)'}
              </h2>
              <p className="text-xs text-[#9BA9C6]">
                {isFa
                  ? 'انتقاد تند، نارضایتی و کمترین امتیاز مجاز است. مدیران و ادمین‌ها اجازه حذف نظرات منفی یا کوتاه کردن دوره ۱۲ روزه را ندارند.'
                  : 'Harsh criticism and lowest ratings are fully allowed. Admins cannot delete negative reviews or shorten the 12-day window.'}
              </p>
            </div>
            <select
              value={selectedDeptCode}
              onChange={(e) => setSelectedDeptCode(e.target.value)}
              className="min-h-[44px] rounded-xl border border-white/[0.12] bg-[#0D1426] px-3 text-sm text-white"
            >
              {departments.map((d) => (
                <option key={d.code} value={d.code}>
                  {isFa ? d.titleFa : d.titleEn}
                </option>
              ))}
            </select>
          </div>

          {stats && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-white/[0.08] bg-[#0D1426] p-4">
                <p className="text-xs text-[#8A99BA]">{isFa ? 'نظرات فعال (۱۲ روز اخیر)' : 'Currently Visible (12d)'}</p>
                <p className="mt-1 text-2xl font-bold text-white">{stats.currentlyVisible.count}</p>
              </div>
              <div className="rounded-2xl border border-white/[0.08] bg-[#0D1426] p-4">
                <p className="text-xs text-[#8A99BA]">{isFa ? 'کل نظرات تاییدشده تاریخی' : 'Historical Total Verified'}</p>
                <p className="mt-1 text-2xl font-bold text-white">{stats.historicalAggregates.totalVerifiedPublished}</p>
              </div>
              <div className="rounded-2xl border border-white/[0.08] bg-[#0D1426] p-4">
                <p className="text-xs text-[#8A99BA]">{isFa ? 'میانگین امتیاز تاریخی' : 'Historical Avg Rating'}</p>
                <p className="mt-1 text-2xl font-bold text-white">
                  {stats.historicalAggregates.averageRating != null
                    ? `${stats.historicalAggregates.averageRating} / 5`
                    : '—'}
                </p>
              </div>
              <div className="rounded-2xl border border-white/[0.08] bg-[#0D1426] p-4">
                <p className="text-xs text-[#8A99BA]">{isFa ? 'مثبت / خنثی / منفی' : 'Positive / Neutral / Negative'}</p>
                <p className="mt-1 text-lg font-bold text-white">
                  {stats.historicalAggregates.positiveCount} / {stats.historicalAggregates.neutralCount} / {stats.historicalAggregates.negativeCount}
                </p>
              </div>
            </div>
          )}

          {stats && (
            <p className="text-xs text-amber-200">
              {isFa ? stats.historicalAggregates.sampleNoticeFa : stats.historicalAggregates.sampleNoticeEn}
            </p>
          )}

          {/* Active Visible Reviews */}
          <div className="space-y-3">
            {(reviewData?.reviews ?? []).length === 0 ? (
              <div className="rounded-2xl border border-white/[0.08] bg-[#0D1426] p-8 text-center text-sm text-[#8A99BA]">
                <MessageSquareText className="mx-auto mb-2 h-6 w-6 text-[#64748B]" />
                {isFa
                  ? 'در حال حاضر نظر فعالی در بازه ۱۲ روزه برای این دپارتمان ثبت نشده است (هیچ نظر ساختگی نمایش داده نمی‌شود).'
                  : 'No active reviews in the 12-day window yet. Zero fabricated reviews are displayed.'}
              </div>
            ) : (
              (reviewData?.reviews ?? []).map((r: Record<string, any>) => (
                <article
                  key={r.id}
                  className="rounded-2xl border border-white/[0.08] bg-[#0D1426] p-5 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 text-white font-semibold">
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      <span>{r.displayIdentity}</span>
                      <span className="text-[#FBBF24] flex items-center gap-0.5">
                        <Star className="h-3.5 w-3.5 fill-current" /> {r.rating}/5
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[#8A99BA]">
                      <Clock className="h-3.5 w-3.5" />
                      {r.remainingDays} {isFa ? 'روز باقی‌مانده' : 'days left'}
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-white">{r.title}</h3>
                  <p className="text-xs leading-6 text-[#C6D2EA]">{r.body}</p>
                </article>
              ))
            )}
          </div>

          {/* Verified Review Submission Form */}
          <section className="rounded-2xl border border-white/[0.1] bg-[#0D1426] p-6 space-y-4">
            <h3 className="text-base font-semibold text-white">
              {isFa ? 'ثبت نظر تاییدشده برای این دپارتمان' : 'Submit Verified Review for This Department'}
            </h3>
            {completedConsultationsForSelectedDept.length === 0 ? (
              <p className="text-xs leading-6 text-[#9BA9C6]">
                {isFa
                  ? 'داشتن اشتراک Plus یا Pro به‌تنهایی مجوز ثبت نظر نیست. برای ثبت نظر در این دپارتمان باید حداقل یک مشاوره تکمیل‌شده در همین دپارتمان داشته باشید.'
                  : 'Having Plus or Pro alone does not grant review eligibility. You must have a completed consultation record specifically in this department.'}
              </p>
            ) : (
              <form onSubmit={(e) => void handleSubmitReview(e)} className="space-y-4">
                <div className="grid gap-4 md:grid-cols-3">
                  <div className="space-y-1.5">
                    <label className="text-xs text-[#C6D2EA]">{isFa ? 'مشاوره تکمیل‌شده' : 'Completed Consultation'}</label>
                    <select
                      value={selectedConsultationId}
                      onChange={(e) => setSelectedConsultationId(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-white/[0.12] bg-[#070B14] px-3 text-xs text-white"
                    >
                      {completedConsultationsForSelectedDept.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.id}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs text-[#C6D2EA]">{isFa ? 'نام نمایشی عمومی (اختیاری)' : 'Public Display Name (optional)'}</label>
                    <input
                      type="text"
                      value={chosenPublicName}
                      onChange={(e) => setChosenPublicName(e.target.value)}
                      placeholder={isFa ? 'مثلاً کاربر تهران' : 'e.g., Alex M.'}
                      className="w-full min-h-[44px] rounded-xl border border-white/[0.12] bg-[#070B14] px-3 text-sm text-white"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs text-[#C6D2EA]">{isFa ? 'امتیاز (۱ تا ۵)' : 'Rating (1 to 5)'}</label>
                    <select
                      value={rating}
                      onChange={(e) => setRating(Number(e.target.value))}
                      className="w-full min-h-[44px] rounded-xl border border-white/[0.12] bg-[#070B14] px-3 text-sm text-white"
                    >
                      {[5, 4, 3, 2, 1].map((n) => (
                        <option key={n} value={n}>
                          {n} / 5
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={reviewTitle}
                  onChange={(e) => setReviewTitle(e.target.value)}
                  placeholder={isFa ? 'عنوان نظر (انتقاد یا رضایت)' : 'Review title (criticism or praise)'}
                  className="w-full min-h-[44px] rounded-xl border border-white/[0.12] bg-[#070B14] px-3 text-sm text-white"
                />
                <textarea
                  rows={3}
                  required
                  minLength={5}
                  value={reviewBody}
                  onChange={(e) => setReviewBody(e.target.value)}
                  placeholder={
                    isFa
                      ? 'تجربه واقعی خود را بنویسید (بدون توهین، تهدید یا درج ایمیل/شماره تماس).'
                      : 'Share your genuine experience (no slurs, threats, or private contact info).'
                  }
                  className="w-full rounded-xl border border-white/[0.12] bg-[#070B14] p-3 text-sm text-white"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[44px] rounded-xl bg-[#7C5CFF] px-6 text-sm font-semibold text-white cursor-pointer"
                >
                  {isFa ? 'انتشار نظر شفاف (۱۲ روز)' : 'Publish Verified Review (12 Days)'}
                </button>
              </form>
            )}
          </section>
        </div>
      )}

      {/* TAB 4: THREE PILLARS OVERVIEW */}
      {!loading && activeTab === 'overview' && overview && (
        <div className="space-y-5">
          <div className="grid gap-4 md:grid-cols-3">
            {(overview.pillars ?? []).map((pillar: Record<string, any>) => (
              <div
                key={pillar.code}
                className="rounded-2xl border border-white/[0.08] bg-[#0D1426] p-5 space-y-2"
              >
                <p className="text-xs font-semibold text-[#A78BFA]">{pillar.code}</p>
                <h3 className="text-lg font-bold text-white">
                  {isFa ? pillar.titleFa : pillar.titleEn}
                </h3>
                <p className="text-xs leading-6 text-[#9BA9C6]">
                  {isFa ? pillar.descriptionFa : pillar.descriptionEn}
                </p>
              </div>
            ))}
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-[#0D1426] p-5 text-xs leading-6 text-[#C6D2EA] space-y-1.5">
            <p className="font-semibold text-white">
              {isFa ? 'سیاست زبان‌ها و اصل صداقت محصول' : 'Language Policy & Product Transparency Principle'}
            </p>
            <p>
              {isFa ? 'زبان‌های فعال نسخه اول: فارسی و انگلیسی (عربی، اسپانیایی و فرانسوی در نقشه راه باقی می‌مانند).' : 'Active launch languages: Persian & English (Arabic, Spanish, and French remain in the planned architecture).'}
            </p>
            <p className="text-[#9BA9C6]">
              {isFa
                ? 'AIinALL انتخاب نمی‌کند چه نظراتی دیده شوند؛ مشتریان تاییدشده صادقانه نظر می‌دهند و پلتفرم از حق انتقاد آن‌ها محافظت می‌کند.'
                : 'AIinALL does not select which opinions the public is allowed to see. Verified customers speak honestly, and the platform protects their right to criticize.'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

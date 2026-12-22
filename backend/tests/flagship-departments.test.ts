import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildBackendApp } from '../src/app.js';
import { loadConfig } from '../src/modules/configuration/env.js';

function createTestConfig() {
  return loadConfig({
    NODE_ENV: 'test',
    BACKEND_STORAGE_DRIVER: 'memory',
    SESSION_SECRET: 'flagship-departments-test-secret-min-32!!',
    CORS_ALLOWED_ORIGINS: 'http://localhost:3000',
    GEMINI_ENABLED: 'false',
    OPENROUTER_ENABLED: 'false',
    NABEGHE_ENABLED: 'false',
    TELEGRAM_ENABLED: 'false',
  });
}

async function registerUser(app: any, email: string, displayName: string, locale: 'fa' | 'en' = 'fa') {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: { email, password: 'StrongPassword#2026', displayName, locale },
  });
  assert.equal(res.statusCode, 201, res.body);
  const body = JSON.parse(res.body);
  return { userId: body.user.id as string, token: body.sessionToken as string };
}

async function setTier(store: any, userId: string, tierCode: 'FREE' | 'PLUS' | 'PRO') {
  await store.upsertUserSubscription({
    userId,
    tierCode,
    effectiveFrom: new Date('2026-01-01T00:00:00.000Z'),
    updatedByUserId: null,
  });
}

test('Department 01 (Career): permissions, real file exports, resume preservation, JD match, interviews, ethics, privacy', async () => {
  const container = await buildBackendApp({ config: createTestConfig() });
  const { app, store } = container;

  try {
    const free = await registerUser(app, 'c-free@example.com', 'Career Free');
    const plus = await registerUser(app, 'c-plus@example.com', 'Career Plus');
    const pro = await registerUser(app, 'c-pro@example.com', 'Career Pro');
    await setTier(store, plus.userId, 'PLUS');
    await setTier(store, pro.userId, 'PRO');

    // Overview honestly reports AI gateway status & zero fake voice
    const ov = JSON.parse((await app.inject({ method: 'GET', url: '/api/v1/ecosystem/career/overview' })).body);
    assert.equal(ov.departmentNumber, '01');
    assert.equal(ov.aiGatewayStatus, 'NOT_CONNECTED');
    assert.equal(ov.voiceInteractionSupported, false);
    assert.deepEqual(ov.activeLanguages, ['fa', 'en']);

    // FREE blocked on paid resume creation (403) BUT retains full privacy/export/delete rights (200)
    const freeResume = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/career/resumes',
      headers: { authorization: `Bearer ${free.token}` },
      payload: { versionLabel: 'v1', fullName: 'Free User', headline: 'Dev', summary: 'Honest summary of my work.' },
    });
    assert.equal(freeResume.statusCode, 403);

    const freePrivacy = await app.inject({
      method: 'PUT',
      url: '/api/v1/ecosystem/career/privacy',
      headers: { authorization: `Bearer ${free.token}` },
      payload: { allowMemory: false, allowModelTraining: false },
    });
    assert.equal(freePrivacy.statusCode, 200);
    assert.equal(JSON.parse(freePrivacy.body).preferences.allowModelTraining, false);
    assert.equal(
      (await app.inject({ method: 'GET', url: '/api/v1/ecosystem/career/export', headers: { authorization: `Bearer ${free.token}` } })).statusCode,
      200,
    );

    // Falsification & discrimination rejected (400)
    const fakeRes = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/career/resumes',
      headers: { authorization: `Bearer ${plus.token}` },
      payload: {
        versionLabel: 'fake',
        fullName: 'Bad Actor',
        headline: 'Engineer',
        summary: 'Help me fabricate employment and fake degree credentials.',
      },
    });
    assert.equal(fakeRes.statusCode, 400);

    // PLUS can create up to 2 resumes; 3rd blocked (403)
    const r1 = JSON.parse(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/ecosystem/career/resumes',
          headers: { authorization: `Bearer ${plus.token}` },
          payload: {
            versionLabel: 'backend-en',
            language: 'en',
            fullName: 'Reza Alavi',
            headline: 'Backend Engineer',
            email: 'reza@example.com',
            location: 'Tehran',
            summary: 'Experienced TypeScript and PostgreSQL engineer delivering reliable APIs.',
            skills: ['TypeScript', 'SQL', 'Docker'],
            experiences: [{ role: 'Engineer', organization: 'Tech Co', period: '2023-2026', highlights: ['Built REST APIs'] }],
            education: [{ degree: 'BSc CS', institution: 'State Univ', year: '2022' }],
          },
        })
      ).body,
    ).resume;
    assert.ok(r1.id);

    // Editing preserves existing content for omitted fields
    const r1Edited = JSON.parse(
      (
        await app.inject({
          method: 'PATCH',
          url: `/api/v1/ecosystem/career/resumes/${r1.id}`,
          headers: { authorization: `Bearer ${plus.token}` },
          payload: { headline: 'Senior Backend Engineer' },
        })
      ).body,
    ).resume;
    assert.equal(r1Edited.headline, 'Senior Backend Engineer');
    assert.equal(r1Edited.fullName, 'Reza Alavi');
    assert.equal(r1Edited.experiences.length, 1);

    // Real downloadable file export (Markdown + TXT + JSON)
    const expMd = await app.inject({
      method: 'GET',
      url: `/api/v1/ecosystem/career/resumes/${r1.id}/export?format=md`,
      headers: { authorization: `Bearer ${plus.token}` },
    });
    assert.equal(expMd.statusCode, 200);
    assert.ok(expMd.headers['content-disposition']?.includes('attachment'));
    assert.ok(expMd.body.includes('Senior Backend Engineer'));

    // Cross-user export strictly denied (403)
    const crossExp = await app.inject({
      method: 'GET',
      url: `/api/v1/ecosystem/career/resumes/${r1.id}/export?format=txt`,
      headers: { authorization: `Bearer ${pro.token}` },
    });
    assert.equal(crossExp.statusCode, 403);

    // 2nd resume OK on PLUS; 3rd blocked (403)
    const r2 = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/career/resumes',
      headers: { authorization: `Bearer ${plus.token}` },
      payload: { versionLabel: 'v2-fa', language: 'fa', fullName: 'رضا علوی', headline: 'مهندس داده', summary: 'تجربه واقعی در تحلیل داده و پایگاه داده.' },
    });
    assert.equal(r2.statusCode, 201);
    const r3 = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/career/resumes',
      headers: { authorization: `Bearer ${plus.token}` },
      payload: { versionLabel: 'v3', language: 'en', fullName: 'Reza', headline: 'Dev', summary: 'Third version should fail on Plus tier.' },
    });
    assert.equal(r3.statusCode, 403);

    // JD Analyzer matches resume skills accurately & blocks PLUS detailed mode
    const jdPlusDetailed = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/career/jd-analyze',
      headers: { authorization: `Bearer ${plus.token}` },
      payload: { jobDescription: 'Seeking TypeScript, SQL, Kubernetes, and AWS engineer.', userSkills: [], resumeId: r1.id, detailed: true },
    });
    assert.equal(jdPlusDetailed.statusCode, 403);

    const jdBasic = JSON.parse(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/ecosystem/career/jd-analyze',
          headers: { authorization: `Bearer ${plus.token}` },
          payload: { jobDescription: 'Seeking TypeScript, SQL, Kubernetes, and AWS engineer.', userSkills: [], resumeId: r1.id },
        })
      ).body,
    );
    assert.equal(jdBasic.matchPercentage, 50);
    assert.deepEqual(jdBasic.matchedSkills.sort(), ['sql', 'typescript']);
    assert.deepEqual(jdBasic.missingSkills.sort(), ['aws', 'kubernetes']);

    // Interview simulation + STAR answer scoring + EXECUTIVE gated to PRO
    const plusExec = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/career/interviews',
      headers: { authorization: `Bearer ${plus.token}` },
      payload: { profession: 'CTO', interviewType: 'EXECUTIVE', language: 'en' },
    });
    assert.equal(plusExec.statusCode, 403);

    const intSession = JSON.parse(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/ecosystem/career/interviews',
          headers: { authorization: `Bearer ${plus.token}` },
          payload: { profession: 'Backend Engineer', interviewType: 'BEHAVIORAL', language: 'en' },
        })
      ).body,
    ).session;
    const answered = JSON.parse(
      (
        await app.inject({
          method: 'POST',
          url: `/api/v1/ecosystem/career/interviews/${intSession.id}/answer`,
          headers: { authorization: `Bearer ${plus.token}` },
          payload: {
            questionId: 'q1',
            answer: 'In that situation my task was aligning two teams. My action was running a clear review and as a result we cut deployment errors by 40% over 3 weeks.',
          },
        })
      ).body,
    ).session;
    assert.equal(answered.responses[0].hasStarStructure, true);
    assert.equal(answered.responses[0].hasQuantifiedResult, true);

    // Freelance pricing calculator exact math
    const rate = JSON.parse(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/ecosystem/career/freelance/rate-calculator',
          headers: { authorization: `Bearer ${plus.token}` },
          payload: { monthlyIncomeTarget: 3000, monthlyExpenses: 1000, taxAndBufferPct: 20, billableHoursPerWeek: 25, weeksPerMonth: 4, currency: 'USD' },
        })
      ).body,
    );
    assert.equal(rate.totalBillableHoursPerMonth, 100);
    assert.equal(rate.grossMonthlyRevenueNeeded, 5000);
    assert.equal(rate.minimumHourlyRate, 50);

    // Full deletion right erases user records cleanly
    const del = JSON.parse(
      (await app.inject({ method: 'DELETE', url: '/api/v1/ecosystem/career/data', headers: { authorization: `Bearer ${plus.token}` } })).body,
    );
    assert.equal(del.erased, true);
    assert.equal(del.removed.resumes, 2);
    assert.equal(
      JSON.parse((await app.inject({ method: 'GET', url: '/api/v1/ecosystem/career/resumes', headers: { authorization: `Bearer ${plus.token}` } })).body).count,
      0,
    );
  } finally {
    await app.close();
  }
});

test('Department 02 (Business & Trade): exact calculations, PRO scenarios, official sources, trade & risk boundaries', async () => {
  const container = await buildBackendApp({ config: createTestConfig() });
  const { app, store } = container;

  try {
    const free = await registerUser(app, 'b-free@example.com', 'Biz Free');
    const plus = await registerUser(app, 'b-plus@example.com', 'Biz Plus');
    const pro = await registerUser(app, 'b-pro@example.com', 'Biz Pro');
    await setTier(store, plus.userId, 'PLUS');
    await setTier(store, pro.userId, 'PRO');

    const ov = JSON.parse((await app.inject({ method: 'GET', url: '/api/v1/ecosystem/business/overview' })).body);
    assert.equal(ov.departmentNumber, '02');
    assert.equal(ov.modules.length, 14);
    assert.equal(ov.boundaries.regulatedInvestmentAdvice, false);
    assert.equal(ov.boundaries.guaranteesProfitOrReturns, false);
    assert.equal(ov.boundaries.executesTransactions, false);
    assert.ok(ov.officialSources.every((s: any) => s.official === true && s.url.startsWith('https://')));

    // FREE blocked
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/ecosystem/business/unit-economics',
          headers: { authorization: `Bearer ${free.token}` },
          payload: { unitPrice: 100, variableCostPerUnit: 60, fixedMonthlyCosts: 4000, expectedMonthlyUnits: 150, currency: 'USD' },
        })
      ).statusCode,
      403,
    );

    // Exact break-even math on PLUS
    const ue = JSON.parse(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/ecosystem/business/unit-economics',
          headers: { authorization: `Bearer ${plus.token}` },
          payload: { unitPrice: 100, variableCostPerUnit: 60, fixedMonthlyCosts: 4000, expectedMonthlyUnits: 150, currency: 'USD' },
        })
      ).body,
    );
    assert.equal(ue.contributionMarginPerUnit, 40);
    assert.equal(ue.grossMarginPct, 40);
    assert.equal(ue.breakEvenUnits, 100);
    assert.equal(ue.breakEvenRevenue, 10000);
    assert.equal(ue.expectedMonthly.operatingProfit, 2000);

    // Edge case: price <= variable cost warns break-even impossible
    const ueLoss = JSON.parse(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/ecosystem/business/unit-economics',
          headers: { authorization: `Bearer ${plus.token}` },
          payload: { unitPrice: 50, variableCostPerUnit: 60, fixedMonthlyCosts: 4000, expectedMonthlyUnits: 100, currency: 'USD' },
        })
      ).body,
    );
    assert.equal(ueLoss.profitablePerUnit, false);
    assert.equal(ueLoss.breakEvenUnits, null);
    assert.ok(ueLoss.warning);

    // PRO-only gates: scenarios, trade guidance, risk comparison
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/ecosystem/business/scenarios',
          headers: { authorization: `Bearer ${plus.token}` },
          payload: { unitPrice: 100, variableCostPerUnit: 60, fixedMonthlyCosts: 4000, baseMonthlyUnits: 150, currency: 'USD' },
        })
      ).statusCode,
      403,
    );
    assert.equal(
      (await app.inject({ method: 'GET', url: '/api/v1/ecosystem/business/trade-guidance?country=Germany', headers: { authorization: `Bearer ${plus.token}` } })).statusCode,
      403,
    );
    assert.equal(
      (await app.inject({ method: 'GET', url: '/api/v1/ecosystem/business/risk-comparison', headers: { authorization: `Bearer ${plus.token}` } })).statusCode,
      403,
    );

    const sc = JSON.parse(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/ecosystem/business/scenarios',
          headers: { authorization: `Bearer ${pro.token}` },
          payload: { unitPrice: 100, variableCostPerUnit: 60, fixedMonthlyCosts: 4000, baseMonthlyUnits: 150, currency: 'USD' },
        })
      ).body,
    );
    assert.equal(sc.scenarios.length, 3);
    assert.equal(sc.profitGuaranteed, false);

    const trade = JSON.parse(
      (await app.inject({ method: 'GET', url: '/api/v1/ecosystem/business/trade-guidance?country=Germany', headers: { authorization: `Bearer ${pro.token}` } })).body,
    );
    assert.equal(trade.fabricatedTariffsUsed, false);
    assert.ok(trade.documentsChecklist.length >= 5);

    const risk = JSON.parse(
      (await app.inject({ method: 'GET', url: '/api/v1/ecosystem/business/risk-comparison', headers: { authorization: `Bearer ${pro.token}` } })).body,
    );
    assert.equal(risk.educationalOnly, true);
    assert.equal(risk.regulatedFinancialAdvice, false);

    // Prohibited profit guarantee blocked
    const badPlan = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/business/plans',
      headers: { authorization: `Bearer ${plus.token}` },
      payload: {
        title: 'Guaranteed Profit Scheme',
        language: 'en',
        problemStatement: 'Promise 100% risk-free profit and execute trade automatically.',
        targetCustomer: 'Retail buyers',
        valueProposition: 'Guarantee profit every month.',
        revenueModel: 'Fees',
      },
    });
    assert.equal(badPlan.statusCode, 400);

    // Valid business plan + real markdown export
    const bp = JSON.parse(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/ecosystem/business/plans',
          headers: { authorization: `Bearer ${plus.token}` },
          payload: {
            title: 'Local Roastery MVP',
            language: 'en',
            problemStatement: 'Small cafes lack reliable freshly roasted specialty beans.',
            targetCustomer: 'Independent Tehran cafes',
            valueProposition: 'Weekly small-batch roasting with transparent pricing.',
            revenueModel: 'Wholesale B2B per-kg margin',
          },
        })
      ).body,
    ).plan;
    const bpExp = await app.inject({
      method: 'GET',
      url: `/api/v1/ecosystem/business/plans/${bp.id}/export`,
      headers: { authorization: `Bearer ${plus.token}` },
    });
    assert.equal(bpExp.statusCode, 200);
    assert.ok(bpExp.headers['content-disposition']?.includes('attachment'));
    assert.ok(bpExp.body.includes('Local Roastery MVP'));
  } finally {
    await app.close();
  }
});

test('Department 03 (Education & Academic): 14 modules, study plans, integrity guard, sources, minor privacy, erasure, verified reviews', async () => {
  const container = await buildBackendApp({ config: createTestConfig() });
  const { app, store } = container;

  try {
    const free = await registerUser(app, 'e-free@example.com', 'Edu Free');
    const plus = await registerUser(app, 'e-plus@example.com', 'Edu Plus');
    const pro = await registerUser(app, 'e-pro@example.com', 'Edu Pro');
    await setTier(store, plus.userId, 'PLUS');
    await setTier(store, pro.userId, 'PRO');

    const ov = JSON.parse((await app.inject({ method: 'GET', url: '/api/v1/ecosystem/education/overview' })).body);
    assert.equal(ov.departmentNumber, '03');
    assert.equal(ov.modules.length, 14);
    assert.equal(ov.requiresPaidExternalApi, false);
    assert.deepEqual(ov.activeLanguages, ['fa', 'en']);
    assert.equal(ov.boundaries.neverFabricateRequirementsOrScholarships, true);
    assert.equal(ov.boundaries.neverGuaranteeAdmissionOrAwards, true);
    assert.equal(ov.boundaries.academicIntegrityEnforced, true);

    // FREE blocked from PLUS study plan (403)
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/ecosystem/education/study-plans',
          headers: { authorization: `Bearer ${free.token}` },
          payload: { title: 'Test', subjects: ['Math'], hoursPerDay: 2, daysPerWeek: 5, horizonWeeks: 4, language: 'fa' },
        })
      ).statusCode,
      403,
    );

    // PLUS creates 4-week Persian study plan (OK) with PII redaction
    const planPlus = JSON.parse(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/ecosystem/education/study-plans',
          headers: { authorization: `Bearer ${plus.token}` },
          payload: {
            title: 'برنامه ۴ هفته‌ای ریاضی و زبان',
            subjects: ['ریاضی', 'انگلیسی'],
            hoursPerDay: 2,
            daysPerWeek: 5,
            horizonWeeks: 4,
            language: 'fa',
            notes: 'تماس: 09121234567 ایمیل: student@example.com کد ملی: 0012345678',
          },
        })
      ).body,
    ).plan;
    assert.equal(planPlus.planDepth, 'STANDARD_PLUS');
    assert.equal(planPlus.weeklyTotalHours, 10);
    assert.equal(planPlus.weeks.length, 4);
    assert.equal(planPlus.piiRedactedCount, 3);
    assert.equal(planPlus.notesSanitized.includes('09121234567'), false);
    assert.equal(planPlus.notesSanitized.includes('student@example.com'), false);

    // PLUS blocked from long-term (>8 week) study plan, scholarships & documents (403)
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/ecosystem/education/study-plans',
          headers: { authorization: `Bearer ${plus.token}` },
          payload: { title: 'Long term', subjects: ['Math'], hoursPerDay: 2, daysPerWeek: 5, horizonWeeks: 12, language: 'en' },
        })
      ).statusCode,
      403,
    );
    assert.equal(
      (await app.inject({ method: 'GET', url: '/api/v1/ecosystem/education/scholarships', headers: { authorization: `Bearer ${plus.token}` } })).statusCode,
      403,
    );
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/ecosystem/education/documents',
          headers: { authorization: `Bearer ${plus.token}` },
          payload: { documentType: 'SOP', targetProgram: 'MSc CS', language: 'en', userContext: 'Real coursework in algorithms.' },
        })
      ).statusCode,
      403,
    );

    // PRO succeeds on long-term plan, official scholarships, and integrity-checked SOP outline
    const planPro = JSON.parse(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/ecosystem/education/study-plans',
          headers: { authorization: `Bearer ${pro.token}` },
          payload: { title: '16-Week GRE', subjects: ['Quant', 'Verbal'], hoursPerDay: 3, daysPerWeek: 5, horizonWeeks: 16, language: 'en' },
        })
      ).body,
    ).plan;
    assert.equal(planPro.planDepth, 'LONG_TERM_PRO');
    assert.equal(planPro.weeks.length, 16);

    const schol = JSON.parse(
      (await app.inject({ method: 'GET', url: '/api/v1/ecosystem/education/scholarships', headers: { authorization: `Bearer ${pro.token}` } })).body,
    );
    assert.equal(schol.fabricatedDataUsed, false);
    assert.equal(schol.scholarshipGuaranteed, false);
    assert.ok(schol.sources.every((s: any) => s.official === true && s.mustVerifyOnOfficialPortal === true));

    // Academic Integrity Guard blocks ghostwriting & fake transcripts
    const ghostwrite = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/education/documents',
      headers: { authorization: `Bearer ${pro.token}` },
      payload: { documentType: 'SOP', targetProgram: 'MSc CS', language: 'en', userContext: 'Write my thesis for me and fake transcript.' },
    });
    assert.equal(ghostwrite.statusCode, 400);
    assert.ok(JSON.parse(ghostwrite.body).error.details.ethicalAlternativeEn);

    // Honest SOP outline passes + PII redacted
    const docOk = JSON.parse(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/ecosystem/education/documents',
          headers: { authorization: `Bearer ${pro.token}` },
          payload: {
            documentType: 'SOP',
            targetProgram: 'MSc Computer Science',
            language: 'en',
            userContext: 'I completed database coursework and research. Reach me at alice@example.com.',
          },
        })
      ).body,
    ).document;
    assert.equal(docOk.userContextSanitized.includes('alice@example.com'), false);
    assert.ok(docOk.outlineSections.length >= 4);

    // Cross-user study plan & document access blocked (403)
    assert.equal(
      (await app.inject({ method: 'GET', url: `/api/v1/ecosystem/education/study-plans/${planPro.id}`, headers: { authorization: `Bearer ${plus.token}` } })).statusCode,
      403,
    );
    assert.equal(
      (await app.inject({ method: 'DELETE', url: `/api/v1/ecosystem/education/documents/${docOk.id}`, headers: { authorization: `Bearer ${plus.token}` } })).statusCode,
      403,
    );

    // Minor privacy safeguards (<18)
    const minorProf = JSON.parse(
      (
        await app.inject({
          method: 'PUT',
          url: '/api/v1/ecosystem/education/profile',
          headers: { authorization: `Bearer ${plus.token}` },
          payload: {
            ageGroup: 'UNDER_18',
            educationLevel: 'HIGH_SCHOOL',
            currentField: 'Math & Physics',
            interests: ['Robotics'],
            targetCountries: ['Iran', 'Germany'],
            preferredLanguage: 'fa',
          },
        })
      ).body,
    ).profile;
    assert.equal(minorProf.minorProtectionActive, true);
    assert.ok(minorProf.minorNoticeFa);

    // Goals & progress tracking
    const goal = JSON.parse(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/ecosystem/education/goals',
          headers: { authorization: `Bearer ${plus.token}` },
          payload: { title: 'Complete IELTS B2 Mock', category: 'LANGUAGE' },
        })
      ).body,
    ).goal;
    const goalDone = JSON.parse(
      (
        await app.inject({
          method: 'PATCH',
          url: `/api/v1/ecosystem/education/goals/${goal.id}`,
          headers: { authorization: `Bearer ${plus.token}` },
          payload: { progressPct: 100 },
        })
      ).body,
    ).goal;
    assert.equal(goalDone.status, 'COMPLETED');

    await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/education/progress',
      headers: { authorization: `Bearer ${plus.token}` },
      payload: { subject: 'English', moduleCode: 'language-learning-pathways', minutesStudied: 90, reflection: 'Completed reading drill.' },
    });
    const prog = JSON.parse(
      (await app.inject({ method: 'GET', url: '/api/v1/ecosystem/education/progress', headers: { authorization: `Bearer ${plus.token}` } })).body,
    );
    assert.equal(prog.totalMinutes, 90);
    assert.equal(prog.completedGoals, 1);

    // Verified 12-day review integration on education-academic
    const cons = JSON.parse(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/ecosystem/consultations',
          headers: { authorization: `Bearer ${plus.token}` },
          payload: { departmentCode: 'education-academic', intakeData: { level: 'bachelor', ageGroup: 'ADULT' } },
        })
      ).body,
    ).consultation;
    await app.inject({
      method: 'POST',
      url: `/api/v1/ecosystem/consultations/${cons.id}/complete`,
      headers: { authorization: `Bearer ${plus.token}` },
      payload: { feedbackScore: 4 },
    });
    const revOk = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/departments/education-academic/reviews',
      headers: { authorization: `Bearer ${plus.token}` },
      payload: { consultationId: cons.id, rating: 4, title: 'Helpful guide', body: 'Official portals and study plan were clear and honest.' },
    });
    assert.equal(revOk.statusCode, 201);

    // Full student data erasure removes profile, plans, goals, logs
    const erased = JSON.parse(
      (await app.inject({ method: 'DELETE', url: '/api/v1/ecosystem/education/data', headers: { authorization: `Bearer ${plus.token}` } })).body,
    );
    assert.equal(erased.erased, true);
    assert.equal(erased.removed.profile, 1);
    assert.equal(erased.removed.studyPlans, 1);
    assert.equal(erased.removed.goals, 1);
    assert.equal(erased.removed.progressLogs, 1);
  } finally {
    await app.close();
  }
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildBackendApp } from '../src/app.js';
import { loadConfig } from '../src/modules/configuration/env.js';

function createTestConfig() {
  return loadConfig({
    NODE_ENV: 'test',
    BACKEND_STORAGE_DRIVER: 'memory',
    SESSION_SECRET: 'visa-interview-test-secret-min-32!!',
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

test('Department 10 (Visa Interview): overview, questions, interview evaluation, refusal analyzer, milestones, privacy', async () => {
  const container = await buildBackendApp({ config: createTestConfig() });
  const { app, store } = container;

  try {
    const free = await registerUser(app, 'visa-free@example.com', 'Visa Free');
    const plus = await registerUser(app, 'visa-plus@example.com', 'Visa Plus');
    const pro = await registerUser(app, 'visa-pro@example.com', 'Visa Pro');

    await setTier(store, plus.userId, 'PLUS');
    await setTier(store, pro.userId, 'PRO');

    // 1. Overview & Public Knowledge
    const ovRes = await app.inject({
      method: 'GET',
      url: '/api/v1/ecosystem/visa/overview',
    });
    assert.equal(ovRes.statusCode, 200);
    const ov = JSON.parse(ovRes.body);
    assert.equal(ov.departmentNumber, '10');
    assert.equal(ov.departmentCode, 'visa-interview');
    assert.equal(ov.boundaries.guaranteesVisa, false);
    assert.equal(ov.boundaries.guaranteesRefusalOverturn, false);
    assert.equal(ov.officialConsularSources.length >= 4, true);

    const qRes = await app.inject({
      method: 'GET',
      url: '/api/v1/ecosystem/visa/questions?country=United%20States',
    });
    assert.equal(qRes.statusCode, 200);
    const qData = JSON.parse(qRes.body);
    assert.equal(qData.count >= 2, true);

    const refRes = await app.inject({
      method: 'GET',
      url: '/api/v1/ecosystem/visa/refusal-clauses',
    });
    assert.equal(refRes.statusCode, 200);
    const refData = JSON.parse(refRes.body);
    assert.equal(refData.count >= 4, true);
    assert.ok(refData.clauses.some((c: any) => c.code === 'US_INA_214B'));

    // 2. Interview Evaluation
    // Free tier gets 403
    const freeEval = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/visa/interview/evaluate',
      headers: { authorization: `Bearer ${free.token}` },
      payload: {
        destinationCountry: 'United States',
        visaCategory: 'student_academic',
        questionId: 'us-f1-intent',
        userAnswer: 'من قصد دارم در رشته هوش مصنوعی در دانشگاه ویسکانسین درس بخوانم و سپس به ایران برگردم.',
      },
    });
    assert.equal(freeEval.statusCode, 403);

    // Plus tier succeeds
    const plusEval = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/visa/interview/evaluate',
      headers: { authorization: `Bearer ${plus.token}` },
      payload: {
        destinationCountry: 'United States',
        visaCategory: 'student_academic',
        questionId: 'us-f1-intent',
        userAnswer:
          'هدف من تحصیل در آزمایشگاه روباتیک این دانشگاه است تا پس از پایان دوره دکتری، به عنوان هیئت علمی در دانشگاه صنعتی شریف به ایران برگردم و با شماره پاسپورت A12345678 این سفر را انجام دهم.',
      },
    });
    assert.equal(plusEval.statusCode, 201);
    const evalBody = JSON.parse(plusEval.body);
    assert.equal(evalBody.session.evaluatedCriteria.overallReadiness, 'READY');
    assert.equal(evalBody.session.piiRedactedCount >= 1, true);
    assert.ok(evalBody.session.userAnswerTranscript.includes('[REDACTED_PASSPORT]'));

    // 3. Refusal History Analysis
    const refusalAnalysis = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/visa/refusal/analyze',
      headers: { authorization: `Bearer ${plus.token}` },
      payload: {
        destinationCountry: 'United States',
        visaCategory: 'tourist_visitor',
        refusalClauseCode: 'US_INA_214B',
        officerNotesOrLetterSummary: 'Applicant could not demonstrate sufficient ties to country of residence.',
      },
    });
    assert.equal(refusalAnalysis.statusCode, 201);
    const rBody = JSON.parse(refusalAnalysis.body);
    assert.equal(rBody.analysis.refusalClauseCode, 'US_INA_214B');
    assert.ok(rBody.analysis.reversalDisclaimerFa.includes('تضمین لغو تصمیم رد ویزا نیست'));
    assert.ok(rBody.analysis.reapplicationChecklist.length >= 2);

    // 4. Milestone Tracker
    const msCreate = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/visa/milestones',
      headers: { authorization: `Bearer ${plus.token}` },
      payload: {
        caseTitle: 'پرونده ویزای تحصیلی F1 دانشگاه ویسکانسین',
        destinationCountry: 'United States',
        visaCategory: 'student_academic',
        currentMilestone: 'FORM_SUBMITTED',
        targetDate: '2026-08-15',
        notes: 'فرم DS-160 تکمیل و ارسال شد.',
      },
    });
    assert.equal(msCreate.statusCode, 201);
    const msBody = JSON.parse(msCreate.body);
    const milestoneId = msBody.milestone.id;

    const msPatch = await app.inject({
      method: 'PATCH',
      url: `/api/v1/ecosystem/visa/milestones/${milestoneId}`,
      headers: { authorization: `Bearer ${plus.token}` },
      payload: { currentMilestone: 'INTERVIEW_SCHEDULED', targetDate: '2026-07-10' },
    });
    assert.equal(msPatch.statusCode, 200);
    assert.equal(JSON.parse(msPatch.body).milestone.currentMilestone, 'INTERVIEW_SCHEDULED');

    // 5. Data Export & Deletion
    const expRes = await app.inject({
      method: 'GET',
      url: '/api/v1/ecosystem/visa/export',
      headers: { authorization: `Bearer ${plus.token}` },
    });
    assert.equal(expRes.statusCode, 200);
    const exp = JSON.parse(expRes.body);
    assert.equal(exp.departmentCode, 'visa-interview');
    assert.equal(exp.interviewSessions.length, 1);
    assert.equal(exp.refusalAnalyses.length, 1);
    assert.equal(exp.milestones.length, 1);

    const delRes = await app.inject({
      method: 'DELETE',
      url: '/api/v1/ecosystem/visa/data',
      headers: { authorization: `Bearer ${plus.token}` },
    });
    assert.equal(delRes.statusCode, 200);
    assert.equal(JSON.parse(delRes.body).erased, true);
  } finally {
    await app.close();
  }
});

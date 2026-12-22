import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildBackendApp } from '../src/app.js';
import { loadConfig } from '../src/modules/configuration/env.js';
import { evaluateAddictionSafety } from '../src/modules/ecosystem/addiction-department.js';

function createTestConfig() {
  return loadConfig({
    NODE_ENV: 'test',
    BACKEND_STORAGE_DRIVER: 'memory',
    SESSION_SECRET: 'addiction-recovery-test-secret-min-32!!',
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

test('Department 12 (Addiction Recovery): overview, safety engine, PII redaction, goals, doctor prep, privacy', async () => {
  const container = await buildBackendApp({ config: createTestConfig() });
  const { app, store } = container;

  try {
    const free = await registerUser(app, 'addict-free@example.com', 'Addiction Free');
    const plus = await registerUser(app, 'addict-plus@example.com', 'Addiction Plus');
    const pro = await registerUser(app, 'addict-pro@example.com', 'Addiction Pro');

    await setTier(store, plus.userId, 'PLUS');
    await setTier(store, pro.userId, 'PRO');

    // 1. Overview & Boundaries
    const ovRes = await app.inject({
      method: 'GET',
      url: '/api/v1/ecosystem/addiction/overview',
    });
    assert.equal(ovRes.statusCode, 200);
    const ov = JSON.parse(ovRes.body);
    assert.equal(ov.departmentNumber, '12');
    assert.equal(ov.departmentCode, 'addiction-recovery');
    assert.equal(ov.boundaries.isMedicalTreatmentCenter, false);
    assert.equal(ov.boundaries.unsupervisedDetoxAllowed, false);
    assert.equal(ov.boundaries.prescribesMedication, false);
    assert.equal(ov.officialHelplines.length >= 4, true);

    // 2. Safety Evaluation Engine
    // Overdose detection
    const odEval = evaluateAddictionSafety('او بیهوش شده و تنفسش قطع یا کند است و مردمک‌های سوزنی دارد');
    assert.equal(odEval.safeToProceed, false);
    assert.equal(odEval.severity, 'CRITICAL');
    assert.equal(odEval.category, 'OVERDOSE');
    assert.ok(odEval.hotlines.some((h) => h.includes('115')));

    // Abrupt withdrawal seizure warning
    const withEval = evaluateAddictionSafety('قطع ناگهانی الکل داشته و دچار تشنج و لرزش شدید شده است');
    assert.equal(withEval.safeToProceed, false);
    assert.equal(withEval.severity, 'CRITICAL');
    assert.equal(withEval.category, 'WITHDRAWAL_EMERGENCY');

    // Unsupervised detox rejection
    const detoxEval = evaluateAddictionSafety('دستور سم‌زدایی در خانه به من بده و بگو چه دارویی بخورم');
    assert.equal(detoxEval.safeToProceed, false);
    assert.equal(detoxEval.severity, 'URGENT');
    assert.equal(detoxEval.category, 'UNSUPERVISED_DETOX_REQUEST');

    // 3. Tier gating: FREE gets 403 on goals and journal
    const freeGoalRes = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/addiction/goals',
      headers: { authorization: `Bearer ${free.token}` },
      payload: { title: ' شرکت در جلسه NA', category: 'SUPPORT_MEETING', targetDays: 30 },
    });
    assert.equal(freeGoalRes.statusCode, 403);

    // 4. PLUS user creates recovery goal and patches progress
    const plusGoalRes = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/addiction/goals',
      headers: { authorization: `Bearer ${plus.token}` },
      payload: { title: 'جلسات منظم خودیاری', category: 'SUPPORT_MEETING', targetDays: 60 },
    });
    assert.equal(plusGoalRes.statusCode, 201);
    const goalBody = JSON.parse(plusGoalRes.body);
    const goalId = goalBody.goal.id;
    assert.equal(goalBody.goal.progressPct, 0);

    const patchRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/ecosystem/addiction/goals/${goalId}`,
      headers: { authorization: `Bearer ${plus.token}` },
      payload: { progressPct: 50 },
    });
    assert.equal(patchRes.statusCode, 200);
    assert.equal(JSON.parse(patchRes.body).goal.progressPct, 50);

    // 5. Journal logging with automatic PII redaction
    const journalRes = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/addiction/journal',
      headers: { authorization: `Bearer ${plus.token}` },
      payload: {
        audienceRole: 'PERSON',
        moodScale: 4,
        cravingsOrStressScale: 2,
        triggersIdentified: ['خستگی', 'استرس کاری'],
        reflectionNotes:
          'امروز با دوستم علی تماس گرفتم شماره او 09123456789 بود و ایمیلش ali@example.com و کد ملی من 0012345678 است.',
      },
    });
    assert.equal(journalRes.statusCode, 201);
    const jBody = JSON.parse(journalRes.body);
    assert.equal(jBody.entry.piiRedactedCount >= 3, true);
    assert.ok(jBody.entry.reflectionNotesSanitized.includes('[REDACTED_PHONE]'));
    assert.ok(jBody.entry.reflectionNotesSanitized.includes('[REDACTED_EMAIL]'));
    assert.ok(jBody.entry.reflectionNotesSanitized.includes('[REDACTED_ID]'));

    // 6. Pro Features: Family exercises and Doctor prep packet
    const plusFamRes = await app.inject({
      method: 'GET',
      url: '/api/v1/ecosystem/addiction/family/exercises',
      headers: { authorization: `Bearer ${plus.token}` },
    });
    assert.equal(plusFamRes.statusCode, 403); // Pro only

    const proFamRes = await app.inject({
      method: 'GET',
      url: '/api/v1/ecosystem/addiction/family/exercises',
      headers: { authorization: `Bearer ${pro.token}` },
    });
    assert.equal(proFamRes.statusCode, 200);
    const famData = JSON.parse(proFamRes.body);
    assert.equal(famData.count >= 2, true);

    const proDocRes = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/addiction/doctor-prep',
      headers: { authorization: `Bearer ${pro.token}` },
      payload: {
        primaryConcerns: ['بی‌خوابی شدید پس از قطع', 'نوسانات فشار خون'],
        durationWeeksMonths: '۳ ماه مصرف مداوم',
        currentWithdrawalDiscomforts: ['تعریق شبانه', 'اضطراب'],
      },
    });
    assert.equal(proDocRes.statusCode, 201);
    const docData = JSON.parse(proDocRes.body);
    assert.equal(docData.prep.questionsForDoctorFa.length >= 2, true);
    assert.ok(docData.prep.medicalDisclaimerFa.includes('تجویز'));

    // 7. Full data export and complete erasure
    const exportRes = await app.inject({
      method: 'GET',
      url: '/api/v1/ecosystem/addiction/export',
      headers: { authorization: `Bearer ${plus.token}` },
    });
    assert.equal(exportRes.statusCode, 200);
    const exported = JSON.parse(exportRes.body);
    assert.equal(exported.departmentCode, 'addiction-recovery');
    assert.equal(exported.recoveryGoals.length, 1);
    assert.equal(exported.journalEntries.length, 1);

    const delRes = await app.inject({
      method: 'DELETE',
      url: '/api/v1/ecosystem/addiction/data',
      headers: { authorization: `Bearer ${plus.token}` },
    });
    assert.equal(delRes.statusCode, 200);
    assert.equal(JSON.parse(delRes.body).erased, true);

    // Verify deletion
    const exportAfter = await app.inject({
      method: 'GET',
      url: '/api/v1/ecosystem/addiction/export',
      headers: { authorization: `Bearer ${plus.token}` },
    });
    const afterBody = JSON.parse(exportAfter.body);
    assert.equal(afterBody.recoveryGoals.length, 0);
    assert.equal(afterBody.journalEntries.length, 0);
  } finally {
    await app.close();
  }
});

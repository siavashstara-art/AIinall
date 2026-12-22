import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildBackendApp } from '../src/app.js';
import { loadConfig } from '../src/modules/configuration/env.js';
import { detectScamSignals } from '../src/modules/ecosystem/immigration-department.js';

function createTestConfig() {
  return loadConfig({
    NODE_ENV: 'test',
    BACKEND_STORAGE_DRIVER: 'memory',
    SESSION_SECRET: 'immigration-protection-test-secret-min-32!!',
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

test('Department 11 (Immigration Protection): registries, scam detection, provider check, contracts, fraud report, privacy', async () => {
  const container = await buildBackendApp({ config: createTestConfig() });
  const { app, store } = container;

  try {
    const free = await registerUser(app, 'imm-free@example.com', 'Immigration Free');
    const plus = await registerUser(app, 'imm-plus@example.com', 'Immigration Plus');
    const pro = await registerUser(app, 'imm-pro@example.com', 'Immigration Pro');

    await setTier(store, plus.userId, 'PLUS');
    await setTier(store, pro.userId, 'PRO');

    // 1. Overview & Public Endpoints
    const ovRes = await app.inject({
      method: 'GET',
      url: '/api/v1/ecosystem/immigration/overview',
    });
    assert.equal(ovRes.statusCode, 200);
    const ov = JSON.parse(ovRes.body);
    assert.equal(ov.departmentNumber, '11');
    assert.equal(ov.departmentCode, 'immigration-protection');
    assert.equal(ov.boundaries.guaranteesVisaApproval, false);
    assert.equal(ov.boundaries.promisesFundRecovery, false);

    const regRes = await app.inject({
      method: 'GET',
      url: '/api/v1/ecosystem/immigration/registries',
    });
    assert.equal(regRes.statusCode, 200);
    const regs = JSON.parse(regRes.body);
    assert.equal(regs.count >= 5, true);
    assert.ok(regs.registries.some((r: any) => r.authorityNameEn.includes('CICC')));

    const chkRes = await app.inject({
      method: 'GET',
      url: '/api/v1/ecosystem/immigration/protection-checklist',
    });
    assert.equal(chkRes.statusCode, 200);
    const chk = JSON.parse(chkRes.body);
    assert.equal(chk.checklistItems.length >= 6, true);

    // 2. Scam Warning Engine
    const scamSignals = detectScamSignals(
      'ویزای تضمینی ۱۰۰٪ کانادا با وقت سفارت تضمینی، لطفاً به حساب شخصی کارت به کارت کنید و اصل پاسپورت را تحویل دهید و خرید lmia',
    );
    assert.equal(scamSignals.overallRisk, 'HIGH_RISK_SUSPECTED');
    assert.equal(scamSignals.riskScore >= 70, true);
    assert.ok(scamSignals.signals.some((s) => s.code === 'GUARANTEED_VISA'));
    assert.ok(scamSignals.signals.some((s) => s.code === 'PERSONAL_ACCOUNT_PAYMENT'));
    assert.ok(scamSignals.signals.some((s) => s.code === 'PASSPORT_RETENTION'));

    // 3. Service Provider Verification
    const freeVerify = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/immigration/verify-provider',
      headers: { authorization: `Bearer ${free.token}` },
      payload: { country: 'Canada', providerName: 'Apex Visa', claimedLicenseNumber: 'R512345' },
    });
    assert.equal(freeVerify.statusCode, 403); // Plus required

    const plusVerify = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/immigration/verify-provider',
      headers: { authorization: `Bearer ${plus.token}` },
      payload: { country: 'Canada', providerName: 'North Star Consulting', claimedLicenseNumber: 'R512345' },
    });
    assert.equal(plusVerify.statusCode, 201);
    const vBody = JSON.parse(plusVerify.body);
    assert.equal(vBody.verification.verificationStatus, 'REGISTRY_RECORD_FOUND');
    assert.ok(vBody.verification.registryQueryUrl.includes('college-ic.ca'));

    // 4. Contract & Payment Review (Pro only)
    const sampleContract = `
      قرارداد خدمات مهاجرت:
      مؤسسه قبولی قطعی ویزا را متعهد می‌شود.
      مبلغ فاکتور غیرقابل بازگشت تحت هیچ عنوان می‌باشد حتی در صورت رد شدن پرونده.
      پاسپورت شماره A12345678 متقاضی نزد دفتر باقی می‌ماند.
    `;

    const plusReview = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/immigration/contract-review',
      headers: { authorization: `Bearer ${plus.token}` },
      payload: { contractText: sampleContract },
    });
    assert.equal(plusReview.statusCode, 403); // Pro only

    const proReview = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/immigration/contract-review',
      headers: { authorization: `Bearer ${pro.token}` },
      payload: { contractText: sampleContract },
    });
    assert.equal(proReview.statusCode, 200);
    const revBody = JSON.parse(proReview.body);
    assert.equal(revBody.review.detectedClauses.containsIllegalGuarantee, true);
    assert.equal(revBody.review.detectedClauses.containsUnilateralTermination, true);
    assert.ok(revBody.review.identifiedRisks.length >= 2);

    // 5. Fraud Report Drafting
    const fraudRes = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/immigration/fraud-report',
      headers: { authorization: `Bearer ${plus.token}` },
      payload: {
        targetAgencyName: 'Fake Immigration Co',
        incidentType: 'Fake LMIA Job Offer',
        amountLostMinor: '500000000',
        currency: 'IRR_TOMAN',
        timelineNotes: 'واریز به شماره کارت 6037991812345678 با وعده جاب آفر غیرواقعی انجام شد.',
      },
    });
    assert.equal(fraudRes.statusCode, 201);
    const frBody = JSON.parse(fraudRes.body);
    assert.ok(frBody.report.timelineNotesSanitized.includes('[REDACTED_FINANCIAL_NO]'));
    assert.ok(frBody.report.noRecoveryPromiseFa.includes('هیچ تضمینی برای بازگشت وجه'));

    // 6. Data Export and Deletion
    const expRes = await app.inject({
      method: 'GET',
      url: '/api/v1/ecosystem/immigration/export',
      headers: { authorization: `Bearer ${plus.token}` },
    });
    assert.equal(expRes.statusCode, 200);
    const exp = JSON.parse(expRes.body);
    assert.equal(exp.departmentCode, 'immigration-protection');
    assert.equal(exp.providerChecks.length, 1);
    assert.equal(exp.fraudReports.length, 1);

    const delRes = await app.inject({
      method: 'DELETE',
      url: '/api/v1/ecosystem/immigration/data',
      headers: { authorization: `Bearer ${plus.token}` },
    });
    assert.equal(delRes.statusCode, 200);
    assert.equal(JSON.parse(delRes.body).erased, true);
  } finally {
    await app.close();
  }
});

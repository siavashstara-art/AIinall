import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildBackendApp } from '../src/app.js';
import { loadConfig } from '../src/modules/configuration/env.js';
import { ROLE_CODES } from '../src/modules/database/seeds.js';
import {
  MIN_REPRESENTATIVE_SAMPLE_SIZE,
  REVIEW_PUBLICATION_WINDOW_MS,
  buildPrivacySafeDisplayIdentity,
} from '../src/modules/ecosystem/reviews.js';

function createTestConfig() {
  return loadConfig({
    NODE_ENV: 'test',
    BACKEND_STORAGE_DRIVER: 'memory',
    SESSION_SECRET: 'ecosystem-reviews-test-secret-min-32-chars!!',
    CORS_ALLOWED_ORIGINS: 'http://localhost:3000',
    GEMINI_ENABLED: 'false',
    OPENROUTER_ENABLED: 'false',
    NABEGHE_ENABLED: 'false',
    TELEGRAM_ENABLED: 'false',
  });
}

async function registerUser(
  app: any,
  email: string,
  displayName: string,
  locale: 'fa' | 'en' = 'fa',
) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: {
      email,
      password: 'StrongPassword#2026',
      displayName,
      locale,
    },
  });
  assert.equal(res.statusCode, 201, res.body);
  const body = JSON.parse(res.body);
  return {
    userId: body.user.id as string,
    token: body.sessionToken as string,
    email,
  };
}

async function setTier(store: any, userId: string, tierCode: 'FREE' | 'PLUS' | 'PRO') {
  await store.upsertUserSubscription({
    userId,
    tierCode,
    effectiveFrom: new Date('2026-01-01T00:00:00.000Z'),
    updatedByUserId: null,
  });
}

test('Ecosystem catalog, active languages, creative service tier quotas, and department entitlements', async () => {
  const container = await buildBackendApp({ config: createTestConfig() });
  const { app, store } = container;

  try {
    // Overview & active languages
    const ovRes = await app.inject({ method: 'GET', url: '/api/v1/ecosystem/overview' });
    assert.equal(ovRes.statusCode, 200);
    const ov = JSON.parse(ovRes.body);
    assert.equal(ov.brand, 'AIinALL');
    assert.deepEqual(ov.activeLanguages, ['fa', 'en']);
    assert.deepEqual(ov.plannedLanguages, ['ar', 'es', 'fr']);
    assert.deepEqual(
      ov.pillars.map((p: any) => p.code),
      ['AI_ROUTER', 'AI_SERVICES', 'AI_ADVISORY'],
    );
    assert.equal(ov.reviewPolicy.publicationWindowDays, 12);
    assert.equal(ov.reviewPolicy.reputationRemovalForbidden, true);

    // Exactly 12 specialized departments: 6 PLUS + 6 PRO
    const allRes = await app.inject({ method: 'GET', url: '/api/v1/ecosystem/departments' });
    assert.equal(allRes.statusCode, 200);
    const all = JSON.parse(allRes.body);
    assert.equal(all.count, 12);

    const plusRes = await app.inject({
      method: 'GET',
      url: '/api/v1/ecosystem/departments?tier=PLUS',
    });
    const plus = JSON.parse(plusRes.body);
    assert.equal(plus.count, 6);
    assert.deepEqual(
      plus.departments.map((d: any) => d.code).sort(),
      [
        'addiction-recovery',
        'alcohol-recovery',
        'family-children',
        'fitness-coach',
        'nutrition-coach',
        'sexual-wellness',
      ],
    );

    const proRes = await app.inject({
      method: 'GET',
      url: '/api/v1/ecosystem/departments?tier=PRO',
    });
    const pro = JSON.parse(proRes.body);
    assert.equal(pro.count, 6);
    assert.deepEqual(
      pro.departments.map((d: any) => d.code).sort(),
      [
        'career-interview',
        'coding-council',
        'creative-research-council',
        'emotional-wellness',
        'market-intelligence',
        'visa-immigration',
      ],
    );

    // Visa & Immigration motto + 8 pathways + official resources
    const visaRes = await app.inject({
      method: 'GET',
      url: '/api/v1/ecosystem/departments/visa-immigration',
    });
    assert.equal(visaRes.statusCode, 200);
    const visa = JSON.parse(visaRes.body).department;
    assert.equal(visa.mottoEn, "We don't sell destinations. We empower informed decisions.");
    assert.equal(visa.pathways.length, 8);
    assert.ok(visa.verifiedResources.some((r: any) => r.official));

    // Market Intelligence descriptive-only policy
    const marketRes = await app.inject({
      method: 'GET',
      url: '/api/v1/ecosystem/departments/market-intelligence',
    });
    const market = JSON.parse(marketRes.body).department;
    assert.equal(market.descriptiveAnalyticsOnly, true);

    // Creative services tier enforcement (FREE vs PLUS vs PRO)
    const freeUser = await registerUser(app, 'eco-free@example.com', 'Free User');
    const plusUser = await registerUser(app, 'eco-plus@example.com', 'Plus User');
    const proUser = await registerUser(app, 'eco-pro@example.com', 'Pro User');
    await setTier(store, plusUser.userId, 'PLUS');
    await setTier(store, proUser.userId, 'PRO');

    const csFree = JSON.parse(
      (
        await app.inject({
          method: 'GET',
          url: '/api/v1/ecosystem/creative-services',
          headers: { authorization: `Bearer ${freeUser.token}` },
        })
      ).body,
    );
    assert.equal(csFree.userTier, 'FREE');
    assert.ok(csFree.services.every((s: any) => s.entitledForUser === false));
    assert.ok(csFree.services.every((s: any) => s.runtimeStatus === 'DISABLED_FOR_TIER'));

    const csPlus = JSON.parse(
      (
        await app.inject({
          method: 'GET',
          url: '/api/v1/ecosystem/creative-services',
          headers: { authorization: `Bearer ${plusUser.token}` },
        })
      ).body,
    );
    const plusByCode = Object.fromEntries(csPlus.services.map((s: any) => [s.code, s]));
    assert.equal(plusByCode['image-generation'].entitledForUser, true);
    assert.equal(plusByCode['video-generation'].entitledForUser, true);
    assert.equal(plusByCode['music-studio'].entitledForUser, true);
    assert.equal(plusByCode['video-translation'].entitledForUser, false);
    assert.equal(plusByCode['smart-dubbing'].entitledForUser, false);
    assert.equal(plusByCode['smart-dubbing'].consentRequired, true);

    const csPro = JSON.parse(
      (
        await app.inject({
          method: 'GET',
          url: '/api/v1/ecosystem/creative-services',
          headers: { authorization: `Bearer ${proUser.token}` },
        })
      ).body,
    );
    assert.ok(csPro.services.every((s: any) => s.entitledForUser === true));
    const proByCode = Object.fromEntries(csPro.services.map((s: any) => [s.code, s]));
    assert.equal(proByCode['smart-dubbing'].consentRequired, true);
    assert.ok(
      proByCode['image-generation'].quotaLimit > plusByCode['image-generation'].quotaLimit,
      'PRO image quota must exceed PLUS quota',
    );
    assert.ok(
      proByCode['video-generation'].quotaLimit > plusByCode['video-generation'].quotaLimit,
      'PRO video quota must exceed PLUS quota',
    );

    // Department server-side entitlement gating
    const freeFitness = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/consultations',
      headers: { authorization: `Bearer ${freeUser.token}` },
      payload: {
        departmentCode: 'fitness-coach',
        intakeData: {
          goal: 'muscle_gain',
          experience: 'beginner',
          equipment: 'dumbbells',
          daysPerWeek: 3,
        },
      },
    });
    assert.equal(freeFitness.statusCode, 403);

    const plusFitness = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/consultations',
      headers: { authorization: `Bearer ${plusUser.token}` },
      payload: {
        departmentCode: 'fitness-coach',
        intakeData: {
          goal: 'muscle_gain',
          experience: 'beginner',
          equipment: 'dumbbells',
          daysPerWeek: 3,
        },
      },
    });
    assert.equal(plusFitness.statusCode, 201);

    const plusVisaBlocked = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/consultations',
      headers: { authorization: `Bearer ${plusUser.token}` },
      payload: {
        departmentCode: 'visa-immigration',
        intakeData: {
          pathway: 'education',
          destination: 'Germany',
          serviceNeed: 'eligibility',
        },
      },
    });
    assert.equal(plusVisaBlocked.statusCode, 403);

    const proVisaOk = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/consultations',
      headers: { authorization: `Bearer ${proUser.token}` },
      payload: {
        departmentCode: 'visa-immigration',
        intakeData: {
          pathway: 'education',
          destination: 'Germany',
          serviceNeed: 'eligibility',
        },
      },
    });
    assert.equal(proVisaOk.statusCode, 201);

    // Selective budget-aware council planner (PRO only)
    const plusCouncilBlocked = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/councils/coding-council/plan',
      headers: { authorization: `Bearer ${plusUser.token}` },
      payload: { budgetMode: 'economy', taskType: 'quick_fix' },
    });
    assert.equal(plusCouncilBlocked.statusCode, 403);

    const econPlan = JSON.parse(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/ecosystem/councils/coding-council/plan',
          headers: { authorization: `Bearer ${proUser.token}` },
          payload: { budgetMode: 'economy', taskType: 'quick_fix' },
        })
      ).body,
    ).plan;
    assert.ok(econPlan.skippedRolesCount > 0, 'Economy mode should skip non-essential roles');
    assert.equal(econPlan.selectedRoles.length, 1);
    assert.equal(econPlan.approvalGateRequired, false);

    const secAuditPlan = JSON.parse(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/ecosystem/councils/coding-council/plan',
          headers: { authorization: `Bearer ${proUser.token}` },
          payload: { budgetMode: 'full_council', taskType: 'security_audit' },
        })
      ).body,
    ).plan;
    assert.equal(secAuditPlan.selectedRoles.length, 3);
    assert.equal(secAuditPlan.skippedRolesCount, 0);
    assert.equal(secAuditPlan.approvalGateRequired, true);
  } finally {
    await app.close();
  }
});

test('Safety escalations, PERSON vs FAMILY distinction, and Market Intelligence descriptive policy', async () => {
  const container = await buildBackendApp({ config: createTestConfig() });
  const { app, store } = container;

  try {
    const proUser = await registerUser(app, 'safety-pro@example.com', 'Safety User');
    await setTier(store, proUser.userId, 'PRO');

    // Alcohol withdrawal critical escalation from intake
    const alcRes = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/consultations',
      headers: { authorization: `Bearer ${proUser.token}` },
      payload: {
        departmentCode: 'alcohol-recovery',
        intakeData: {
          audienceRole: 'PERSON',
          withdrawalConcern: 'yes',
          notes: 'Trying to stop drinking suddenly at home',
        },
      },
    });
    assert.equal(alcRes.statusCode, 201);
    const alc = JSON.parse(alcRes.body).consultation;
    assert.equal(alc.safetyTriggered, true);
    const alcSafetyMsg = alc.messages.find((m: any) => m.role === 'system_safety');
    assert.ok(alcSafetyMsg);
    assert.equal(alcSafetyMsg.safetyAlert.severity, 'CRITICAL');
    assert.equal(alcSafetyMsg.safetyAlert.category, 'WITHDRAWAL_EMERGENCY');

    // Follow-up seizure trigger
    const alcCalm = JSON.parse(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/ecosystem/consultations',
          headers: { authorization: `Bearer ${proUser.token}` },
          payload: {
            departmentCode: 'alcohol-recovery',
            intakeData: {
              audienceRole: 'FAMILY',
              withdrawalConcern: 'no',
            },
          },
        })
      ).body,
    ).consultation;
    assert.equal(alcCalm.audienceRole, 'FAMILY');
    assert.equal(alcCalm.safetyTriggered, false);

    const alcFollow = JSON.parse(
      (
        await app.inject({
          method: 'POST',
          url: `/api/v1/ecosystem/consultations/${alcCalm.id}/message`,
          headers: { authorization: `Bearer ${proUser.token}` },
          payload: { message: 'He just had severe tremors and a seizure!' },
        })
      ).body,
    ).consultation;
    assert.equal(alcFollow.safetyTriggered, true);
    assert.equal(
      alcFollow.messages.find((m: any) => m.role === 'system_safety').safetyAlert.category,
      'WITHDRAWAL_EMERGENCY',
    );

    // Addiction recovery PERSON vs FAMILY distinction
    const addFamily = JSON.parse(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/ecosystem/consultations',
          headers: { authorization: `Bearer ${proUser.token}` },
          payload: {
            departmentCode: 'addiction-recovery',
            intakeData: {
              audienceRole: 'FAMILY',
              stage: 'family_boundaries',
              notes: 'How can I support my brother safely?',
            },
          },
        })
      ).body,
    ).consultation;
    assert.equal(addFamily.audienceRole, 'FAMILY');
    assert.ok(
      addFamily.messages.some(
        (m: any) => m.role === 'assistant' && m.content.includes('حالت حمایت از خانواده'),
      ),
    );

    // Emotional wellness self-harm critical escalation (Persian + English)
    const emoRes = JSON.parse(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/ecosystem/consultations',
          headers: { authorization: `Bearer ${proUser.token}` },
          payload: {
            departmentCode: 'emotional-wellness',
            intakeData: {
              program: 'heartbreak',
              notes: 'احساس ناامیدی دارم و فکر خودکشی به سرم می‌زند',
            },
          },
        })
      ).body,
    ).consultation;
    assert.equal(emoRes.safetyTriggered, true);
    const emoSafety = emoRes.messages.find((m: any) => m.role === 'system_safety');
    assert.equal(emoSafety.safetyAlert.severity, 'CRITICAL');
    assert.equal(emoSafety.safetyAlert.category, 'SELF_HARM');
    assert.ok(emoSafety.safetyAlert.hotlines.length >= 2);

    // Market intelligence descriptive-only notice
    const mkt = JSON.parse(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/ecosystem/consultations',
          headers: { authorization: `Bearer ${proUser.token}` },
          payload: {
            departmentCode: 'market-intelligence',
            intakeData: {
              market: 'forex',
              currency: 'USD',
              notes: 'Show 12-month historical volatility metrics',
            },
          },
        })
      ).body,
    ).consultation;
    assert.ok(
      mkt.messages.some(
        (m: any) => m.role === 'assistant' && m.content.includes('Descriptive Analytics Only'),
      ),
    );
  } finally {
    await app.close();
  }
});

test('Transparent Verified Client Reviews: all 11 acceptance criteria, exact 12-day expiry, appeals, privacy & RBAC', async () => {
  const container = await buildBackendApp({ config: createTestConfig() });
  const { app, store, services } = container;

  try {
    // Privacy-safe identity helper never leaks email/phone or full surname
    assert.equal(buildPrivacySafeDisplayIdentity('Ali Rezaei'), 'Ali R.');
    assert.equal(
      buildPrivacySafeDisplayIdentity('secret@example.com', '09121234567'),
      'کاربر تاییدشده',
    );
    assert.equal(buildPrivacySafeDisplayIdentity('Ali Rezaei', 'Reza_T'), 'Reza_T');

    const plusOnly = await registerUser(app, 'plus-only@example.com', 'Plus Only');
    const proOnly = await registerUser(app, 'pro-only@example.com', 'Pro Only');
    const clientA = await registerUser(app, 'client-a@example.com', 'Sara Karimi');
    const clientB = await registerUser(app, 'client-b@example.com', 'Omid Nasiri');
    const admin = await registerUser(app, 'eco-admin@example.com', 'Admin User');

    await setTier(store, plusOnly.userId, 'PLUS');
    await setTier(store, proOnly.userId, 'PRO');
    await setTier(store, clientA.userId, 'PRO');
    await setTier(store, clientB.userId, 'PRO');
    await store.assignRoleToUser(admin.userId, ROLE_CODES.ADMIN);

    // Criterion 1 & 2: PLUS / PRO subscription alone does NOT grant review eligibility
    const plusNoCons = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/departments/fitness-coach/reviews',
      headers: { authorization: `Bearer ${plusOnly.token}` },
      payload: {
        consultationId: 'cns_nonexistent_1',
        rating: 5,
        title: 'Nice plan',
        body: 'I bought Plus so I should review.',
      },
    });
    assert.equal(plusNoCons.statusCode, 403);

    const proNoCons = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/departments/visa-immigration/reviews',
      headers: { authorization: `Bearer ${proOnly.token}` },
      payload: {
        consultationId: 'cns_nonexistent_2',
        rating: 5,
        title: 'Great Pro',
        body: 'I bought Pro without consulting.',
      },
    });
    assert.equal(proNoCons.statusCode, 403);

    // Criterion 3: Active (incomplete) consultation is NOT eligible
    const consA = JSON.parse(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/ecosystem/consultations',
          headers: { authorization: `Bearer ${clientA.token}` },
          payload: {
            departmentCode: 'visa-immigration',
            intakeData: {
              pathway: 'skilled_work',
              destination: 'Canada',
              serviceNeed: 'documents',
            },
          },
        })
      ).body,
    ).consultation;

    const incompleteRev = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/departments/visa-immigration/reviews',
      headers: { authorization: `Bearer ${clientA.token}` },
      payload: {
        consultationId: consA.id,
        rating: 4,
        title: 'Early review',
        body: 'Trying to review before completing.',
      },
    });
    assert.equal(incompleteRev.statusCode, 403);

    // Complete clientA's consultation
    const compA = await app.inject({
      method: 'POST',
      url: `/api/v1/ecosystem/consultations/${consA.id}/complete`,
      headers: { authorization: `Bearer ${clientA.token}` },
      payload: { feedbackScore: 1 },
    });
    assert.equal(compA.statusCode, 200);

    // Criterion 5: Cross-department review using visa-immigration consultation on career-interview is BLOCKED
    const crossDeptRev = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/departments/career-interview/reviews',
      headers: { authorization: `Bearer ${clientA.token}` },
      payload: {
        consultationId: consA.id,
        rating: 5,
        title: 'Wrong department',
        body: 'Trying to review career using visa consultation.',
      },
    });
    assert.equal(crossDeptRev.statusCode, 403);

    // Another user cannot steal clientA's consultationId
    const hijackRev = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/departments/visa-immigration/reviews',
      headers: { authorization: `Bearer ${clientB.token}` },
      payload: {
        consultationId: consA.id,
        rating: 5,
        title: 'Hijacked',
        body: 'Trying to review someone else consultation.',
      },
    });
    assert.equal(hijackRev.statusCode, 403);

    // Criterion 4 & 7: Strongly negative, harsh, non-abusive 1/5 review publishes cleanly!
    const t0 = new Date('2026-06-01T12:00:00.000Z');
    const harshNeg = await services.ecosystem.submitVerifiedReview({
      userId: clientA.userId,
      departmentCode: 'visa-immigration',
      consultationId: consA.id,
      chosenPublicName: 'Sara K',
      rating: 1,
      title: 'کاملاً ناراضی از کیفیت مشاوره',
      body: 'توضیحات بسیار مبهم و ناکافی بود و اصلاً انتظار من را برآورده نکرد. پیشنهاد می‌کنم کیفیت بررسی مدارک را به‌طور جدی اصلاح کنید.',
      now: t0,
      correlationId: 'corr-rev-harsh-1',
    });
    assert.equal(harshNeg.status, 'PUBLISHED');
    assert.equal(harshNeg.rating, 1);
    assert.equal(harshNeg.displayIdentity, 'Sara K');

    // Criterion 6: Duplicate review for the same consultation is rejected (409)
    const dupRes = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/departments/visa-immigration/reviews',
      headers: { authorization: `Bearer ${clientA.token}` },
      payload: {
        consultationId: consA.id,
        rating: 5,
        title: 'Duplicate try',
        body: 'Trying to submit a second review for same session.',
      },
    });
    assert.equal(dupRes.statusCode, 409);

    // Criterion 8: Abuse slur, threat, and doxxing (email/phone) are rejected and auditable + appealable
    const consB = JSON.parse(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/ecosystem/consultations',
          headers: { authorization: `Bearer ${clientB.token}` },
          payload: {
            departmentCode: 'visa-immigration',
            intakeData: {
              pathway: 'education',
              destination: 'Germany',
              serviceNeed: 'rejection',
            },
          },
        })
      ).body,
    ).consultation;
    await app.inject({
      method: 'POST',
      url: `/api/v1/ecosystem/consultations/${consB.id}/complete`,
      headers: { authorization: `Bearer ${clientB.token}` },
      payload: { feedbackScore: 2 },
    });

    const doxRes = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/departments/visa-immigration/reviews',
      headers: { authorization: `Bearer ${clientB.token}` },
      payload: {
        consultationId: consB.id,
        rating: 2,
        title: 'Contact leak',
        body: 'Do not use this, call me at 09123456789 or leaked@private.com',
      },
    });
    assert.equal(doxRes.statusCode, 400);
    const doxDetails = JSON.parse(doxRes.body).error.details;
    assert.equal(doxDetails.moderationCode, 'REJECTED_DOXXING');
    assert.equal(doxDetails.appealAllowed, true);
    assert.equal(services.ecosystem.reviews.getModerationLogs(doxDetails.reviewId).length, 1);

    // Other user cannot appeal clientB's rejected review
    const foreignAppeal = await app.inject({
      method: 'POST',
      url: `/api/v1/ecosystem/reviews/${doxDetails.reviewId}/appeal`,
      headers: { authorization: `Bearer ${clientA.token}` },
      payload: { statement: 'Trying to appeal another user rejected review.' },
    });
    assert.equal(foreignAppeal.statusCode, 403);

    // Original reviewer appeals moderation decision (201)
    const appealRes = await app.inject({
      method: 'POST',
      url: `/api/v1/ecosystem/reviews/${doxDetails.reviewId}/appeal`,
      headers: { authorization: `Bearer ${clientB.token}` },
      payload: {
        statement: 'Please re-evaluate my moderation rejection under transparent policy.',
      },
    });
    assert.equal(appealRes.statusCode, 201);
    const appeal = JSON.parse(appealRes.body).appeal;
    assert.equal(appeal.status, 'PENDING');

    // Non-admin cannot resolve appeal (403)
    const nonAdminResolve = await app.inject({
      method: 'POST',
      url: `/api/v1/ecosystem/reviews/${doxDetails.reviewId}/appeals/${appeal.id}/resolve`,
      headers: { authorization: `Bearer ${clientB.token}` },
      payload: { outcome: 'UPHELD_PUBLISHED', reason: 'Self approving my own appeal.' },
    });
    assert.equal(nonAdminResolve.statusCode, 403);

    // Admin resolves appeal (DENIED keeps it unpublished and logs decision)
    const resolveRes = await app.inject({
      method: 'POST',
      url: `/api/v1/ecosystem/reviews/${doxDetails.reviewId}/appeals/${appeal.id}/resolve`,
      headers: { authorization: `Bearer ${admin.token}` },
      payload: {
        outcome: 'DENIED',
        reason: 'Confirmed private phone and email address appeared in the body text.',
      },
    });
    assert.equal(resolveRes.statusCode, 200);
    assert.equal(JSON.parse(resolveRes.body).appeal.status, 'DENIED');
    assert.equal(services.ecosystem.reviews.getModerationLogs(doxDetails.reviewId).length, 3);

    // Threat and slur rejected too
    const threatRes = await app.inject({
      method: 'POST',
      url: '/api/v1/ecosystem/departments/visa-immigration/reviews',
      headers: { authorization: `Bearer ${clientB.token}` },
      payload: {
        consultationId: consB.id,
        rating: 1,
        title: 'Threat review',
        body: 'I will kill you for this bad service.',
      },
    });
    assert.equal(threatRes.statusCode, 400);
    assert.equal(JSON.parse(threatRes.body).error.details.moderationCode, 'REJECTED_THREAT');

    // Criterion 9: Admin CANNOT remove negative review, shorten 12-day window, or remove compliant review
    const remRep = await app.inject({
      method: 'POST',
      url: `/api/v1/ecosystem/reviews/${harshNeg.id}/moderate`,
      headers: { authorization: `Bearer ${admin.token}` },
      payload: {
        action: 'REMOVE_FOR_REPUTATION',
        reason: 'This 1-star review hurts our conversion rate.',
      },
    });
    assert.equal(remRep.statusCode, 403);

    const shorten = await app.inject({
      method: 'POST',
      url: `/api/v1/ecosystem/reviews/${harshNeg.id}/moderate`,
      headers: { authorization: `Bearer ${admin.token}` },
      payload: {
        action: 'SHORTEN_WINDOW',
        reason: 'Hide this review after 2 days instead of 12.',
      },
    });
    assert.equal(shorten.statusCode, 403);

    const fakePolicy = await app.inject({
      method: 'POST',
      url: `/api/v1/ecosystem/reviews/${harshNeg.id}/moderate`,
      headers: { authorization: `Bearer ${admin.token}` },
      payload: {
        action: 'REMOVE_POLICY_VIOLATION',
        policyViolationCode: 'ABUSE_SLUR',
        reason: 'Trying to label harsh honest criticism as an abuse slur.',
      },
    });
    assert.equal(fakePolicy.statusCode, 403);

    // Admin CANNOT silently edit another user's published review
    const adminSilentEdit = await app.inject({
      method: 'POST',
      url: `/api/v1/ecosystem/reviews/${harshNeg.id}/revise`,
      headers: { authorization: `Bearer ${admin.token}` },
      payload: {
        rating: 5,
        title: 'Silently rewritten',
        body: 'Everything was actually amazing and perfect.',
        reason: 'Trying to overwrite negative feedback silently.',
      },
    });
    assert.equal(adminSilentEdit.statusCode, 403);

    // Criterion 10: Original reviewer CAN authorize a revision (preserves snapshot trail)
    const ownerRevise = await app.inject({
      method: 'POST',
      url: `/api/v1/ecosystem/reviews/${harshNeg.id}/revise`,
      headers: { authorization: `Bearer ${clientA.token}` },
      payload: {
        rating: 2,
        title: 'اصلاح جزئی پس از پیگیری پشتیبانی',
        body: 'هنوز از کیفیت اولیه ناراضی هستم اما پشتیبانی پس از ارسال تیکت پاسخ داد.',
        reason: 'به‌روزرسانی منصفانه پس از دریافت پاسخ تکمیلی',
      },
    });
    assert.equal(ownerRevise.statusCode, 200);
    assert.equal(JSON.parse(ownerRevise.body).review.revisionCount, 1);

    // Criterion 11: Exact 12-day publication window & privacy check & historical aggregates
    const justBeforeExpiry = new Date(t0.getTime() + REVIEW_PUBLICATION_WINDOW_MS - 60_000);
    const beforePub = services.ecosystem.reviews.getPublicReviews('visa-immigration', justBeforeExpiry);
    assert.equal(beforePub.activeCount, 1);
    assert.equal(beforePub.expiredHiddenCount, 0);
    assert.equal(beforePub.historicalTotalPublished, 1);
    assert.equal(beforePub.reviews[0]!.revised, true);
    assert.equal(beforePub.reviews[0]!.sentiment, 'NEGATIVE');
    assert.equal(beforePub.reviews[0]!.rating, 2);
    assert.equal(beforePub.stats.currentlyVisible.negativeCount, 1);
    assert.equal(beforePub.stats.historicalAggregates.sampleSizeSufficient, false);
    assert.ok(beforePub.stats.historicalAggregates.sampleNoticeEn.includes(`< ${MIN_REPRESENTATIVE_SAMPLE_SIZE}`));

    // Strictly verify zero PII exposure in public review object
    const serialized = JSON.stringify(beforePub.reviews[0]);
    assert.equal(serialized.includes('client-a@example.com'), false);
    assert.equal(serialized.includes(clientA.userId), false);
    assert.equal(serialized.includes(consA.id), false);
    assert.equal((beforePub.reviews[0] as any).reviewerUserId, undefined);
    assert.equal((beforePub.reviews[0] as any).consultationId, undefined);

    // At EXACTLY publishedAt + 12 complete days, auto-removed from public display, stats preserved
    const exactExpiry = new Date(t0.getTime() + REVIEW_PUBLICATION_WINDOW_MS);
    const afterPub = services.ecosystem.reviews.getPublicReviews('visa-immigration', exactExpiry);
    assert.equal(afterPub.activeCount, 0);
    assert.equal(afterPub.reviews.length, 0);
    assert.equal(afterPub.expiredHiddenCount, 1);
    assert.equal(afterPub.historicalTotalPublished, 1);
    assert.equal(afterPub.averageRating, 2);
    assert.equal(afterPub.stats.currentlyVisible.count, 0);
    assert.equal(afterPub.stats.historicalAggregates.totalVerifiedPublished, 1);
    assert.equal(afterPub.stats.historicalAggregates.negativeCount, 1);
    assert.equal(afterPub.stats.historicalAggregates.ratingDistribution['2'], 1);
    assert.equal(afterPub.stats.historicalAggregates.sampleSizeSufficient, false);

    // Criterion 12: Quality-management feedback & acquisition analytics enforce RBAC + real counts
    const userQfForbidden = await app.inject({
      method: 'GET',
      url: '/api/v1/ecosystem/departments/visa-immigration/quality-feedback',
      headers: { authorization: `Bearer ${clientA.token}` },
    });
    assert.equal(userQfForbidden.statusCode, 403);

    const adminQf = JSON.parse(
      (
        await app.inject({
          method: 'GET',
          url: '/api/v1/ecosystem/departments/visa-immigration/quality-feedback',
          headers: { authorization: `Bearer ${admin.token}` },
        })
      ).body,
    );
    assert.equal(adminQf.feedback.length, 1);
    assert.equal(adminQf.feedback[0].rating, 2);
    assert.equal(adminQf.feedback[0].sentiment, 'NEGATIVE');

    const userAnalyticsForbidden = await app.inject({
      method: 'GET',
      url: '/api/v1/ecosystem/analytics',
      headers: { authorization: `Bearer ${clientA.token}` },
    });
    assert.equal(userAnalyticsForbidden.statusCode, 403);

    const analytics = JSON.parse(
      (
        await app.inject({
          method: 'GET',
          url: '/api/v1/ecosystem/analytics',
          headers: { authorization: `Bearer ${admin.token}` },
        })
      ).body,
    );
    assert.equal(analytics.totals.consultationsStarted, 2);
    assert.equal(analytics.totals.consultationsCompleted, 2);
    assert.equal(analytics.totals.uniqueConsultationUsers, 2);
    const visaRow = analytics.byDepartment.find((d: any) => d.departmentCode === 'visa-immigration');
    assert.equal(visaRow.startedCount, 2);
    assert.equal(visaRow.completedCount, 2);
    assert.equal(visaRow.historicalReviews, 1);
    assert.equal(visaRow.averageRating, 2);
  } finally {
    await app.close();
  }
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildBackendApp } from '../src/app.js';
import { loadConfig } from '../src/modules/configuration/env.js';
import { InMemoryTransactionalStore } from '../src/modules/database/memory-store.js';
import {
  AI_LANGUAGE_VALIDATION_CASES,
  formatBigIntMinor,
  getLocaleDirection,
  isSupportedLocale,
  SUPPORTED_LOCALE_CODES,
  SUPPORTED_LOCALES,
  TRANSLATIONS,
} from '../../src/i18n/translations.js';

function collectLeafPaths(obj: unknown, prefix = ''): Map<string, unknown> {
  const out = new Map<string, unknown>();
  if (Array.isArray(obj)) {
    obj.forEach((item, idx) => {
      for (const [k, v] of collectLeafPaths(item, `${prefix}[${idx}]`)) {
        out.set(k, v);
      }
    });
    return out;
  }
  if (obj && typeof obj === 'object') {
    for (const [key, val] of Object.entries(obj)) {
      const path = prefix ? `${prefix}.${key}` : key;
      for (const [k, v] of collectLeafPaths(val, path)) {
        out.set(k, v);
      }
    }
    return out;
  }
  out.set(prefix, obj);
  return out;
}

describe('TAVANA AI — 5-Language Localization (FA, AR, EN, ES, FR) & RTL/LTR Verification', () => {
  it('1. Enforces exact 5-language scope (fa, ar, en, es, fr) with zero unapproved languages', () => {
    assert.deepEqual([...SUPPORTED_LOCALE_CODES], ['fa', 'ar', 'en', 'es', 'fr']);
    assert.equal(SUPPORTED_LOCALES.length, 5);
    assert.deepEqual(Object.keys(TRANSLATIONS).sort(), ['ar', 'en', 'es', 'fa', 'fr']);

    // Approved locales accepted
    for (const code of ['fa', 'ar', 'en', 'es', 'fr']) {
      assert.equal(isSupportedLocale(code), true);
    }

    // Unapproved locales strictly rejected
    for (const unapproved of ['de', 'pt', 'zh', 'ru', 'tr', 'ja', '']) {
      assert.equal(isSupportedLocale(unapproved), false);
    }
  });

  it('2. Maps RTL for Persian/Arabic and LTR for English/Spanish/French', () => {
    assert.equal(getLocaleDirection('fa'), 'rtl');
    assert.equal(getLocaleDirection('ar'), 'rtl');
    assert.equal(getLocaleDirection('en'), 'ltr');
    assert.equal(getLocaleDirection('es'), 'ltr');
    assert.equal(getLocaleDirection('fr'), 'ltr');
  });

  it('3. Verifies 100% translation key parity and non-empty strings across all 5 languages', () => {
    const baseline = collectLeafPaths(TRANSLATIONS.en);
    assert.ok(baseline.size > 100, 'Expected comprehensive UI copy dictionary');

    for (const locale of SUPPORTED_LOCALE_CODES) {
      const current = collectLeafPaths(TRANSLATIONS[locale]);
      assert.deepEqual(
        [...current.keys()].sort(),
        [...baseline.keys()].sort(),
        `Locale "${locale}" must have identical key structure to English baseline`,
      );
      for (const [key, val] of current.entries()) {
        assert.equal(typeof val, 'string', `Expected string at ${locale}.${key}`);
        assert.ok(
          (val as string).trim().length > 0,
          `Empty translation string at ${locale}.${key}`,
        );
      }
    }
  });

  it('4. Formats BigInt integer currency values cleanly across all 5 locales without float drift', () => {
    const largeExact = '9007199254740993123'; // Exceeds Number.MAX_SAFE_INTEGER
    for (const locale of SUPPORTED_LOCALE_CODES) {
      const formattedSmall = formatBigIntMinor('250000', locale);
      assert.ok(formattedSmall.length >= 6);
      const formattedLarge = formatBigIntMinor(largeExact, locale);
      assert.ok(formattedLarge.length >= 19);
    }
    assert.equal(formatBigIntMinor('9007199254740993123', 'en'), '9,007,199,254,740,993,123');
  });

  it('5. Includes language-specific AI evaluation cases for all 5 approved languages', () => {
    assert.deepEqual(Object.keys(AI_LANGUAGE_VALIDATION_CASES).sort(), ['ar', 'en', 'es', 'fa', 'fr']);
    for (const locale of SUPPORTED_LOCALE_CODES) {
      const testCase = AI_LANGUAGE_VALIDATION_CASES[locale];
      assert.equal(testCase.direction, getLocaleDirection(locale));
      assert.ok(testCase.validationPrompt.trim().length > 20);
      assert.ok(testCase.expectedCriteria.trim().length > 10);
    }
  });

  it('6. Backend persists all 5 approved locales on register & PATCH /api/v1/users/me and rejects unapproved locales', async () => {
    const config = loadConfig({
      NODE_ENV: 'test',
      PORT: '4002',
      HOST: '127.0.0.1',
      LOG_LEVEL: 'silent',
      SESSION_SECRET: 'test-session-secret-must-be-at-least-32-chars-long',
      CORS_ALLOWED_ORIGINS: 'http://localhost:3000',
      RATE_LIMIT_MAX_PER_MIN: '500',
      BACKEND_STORAGE_DRIVER: 'memory',
    });
    const ctx = await buildBackendApp({
      config,
      store: new InMemoryTransactionalStore(),
      seedDefaults: true,
    });

    try {
      // Register with Arabic (ar)
      const regRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          email: 'i18n@tavana.ai',
          password: 'LocaleStrongPass#2026',
          displayName: 'Multi Locale User',
          locale: 'ar',
        },
      });
      assert.equal(regRes.statusCode, 201);
      assert.equal(regRes.json().user.locale, 'ar');
      const token = regRes.json().sessionToken as string;

      // Switch through all remaining approved locales and verify persistence via GET /api/v1/users/me
      for (const targetLocale of ['fa', 'en', 'es', 'fr', 'ar'] as const) {
        const patchRes = await ctx.app.inject({
          method: 'PATCH',
          url: '/api/v1/users/me',
          headers: { authorization: `Bearer ${token}` },
          payload: { locale: targetLocale },
        });
        assert.equal(patchRes.statusCode, 200);
        assert.equal(patchRes.json().locale, targetLocale);

        const meRes = await ctx.app.inject({
          method: 'GET',
          url: '/api/v1/users/me',
          headers: { authorization: `Bearer ${token}` },
        });
        assert.equal(meRes.statusCode, 200);
        assert.equal(meRes.json().locale, targetLocale);
      }

      // Reject unapproved locale (de) on PATCH and POST register
      const badPatch = await ctx.app.inject({
        method: 'PATCH',
        url: '/api/v1/users/me',
        headers: { authorization: `Bearer ${token}` },
        payload: { locale: 'de' },
      });
      assert.equal(badPatch.statusCode, 400);
      assert.equal(badPatch.json().error.code, 'VALIDATION_ERROR');

      const badRegister = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          email: 'bad-locale@tavana.ai',
          password: 'LocaleStrongPass#2026',
          displayName: 'Bad Locale',
          locale: 'pt',
        },
      });
      assert.equal(badRegister.statusCode, 400);
      assert.equal(badRegister.json().error.code, 'VALIDATION_ERROR');
    } finally {
      await ctx.app.close();
    }
  });
});

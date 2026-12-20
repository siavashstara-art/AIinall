# AIinALL — Provider Approval & Commercial Evaluation Report (Execution Package 01)

**Status:** `PASS` (Fail-Closed Enforcement & Status Visibility) | `FAIL` (Live Gemini Check Timed Out) | `NOT RUN` (Unconnected Providers)
**Date:** 2026-12-19

## 1. Fail-Closed Provider/Model Approval Enforcement

| Check | Implementation | Evidence | Status |
|---|---|---|---|
| Unapproved model/provider routes rejected with HTTP `403 PROVIDER_NOT_APPROVED` | `backend/src/modules/routing/index.ts` (`resolveRouteEligibilityForModel`), `backend/src/modules/configuration/errors.ts` | `npm run security:test` #1 | `PASS` |
| No implicit fallback to unapproved ready adapters when `model_routes` rows are absent | `backend/src/modules/routing/index.ts` | `npm run security:test` #1 | `PASS` |
| Admin-only route approval (`PATCH /api/v1/admin/models/:modelId/routes/approval`, `ADMIN_PROVIDERS_MANAGE`, audit logged) | `backend/src/modules/administration/index.ts`, `backend/src/modules/administration/service.ts` | `npm run security:test` #2 | `PASS` |
| Code Studio checks approved routes before `chatComplete` and `researchDocs` | `backend/src/modules/code-studio/service.ts` | `npm run backend:build` (Exit `0`) | `PASS` |
| Capability honesty (`visibleToCustomers`, `executable`, `commerciallyApproved`) exposed separately | `backend/src/modules/routing/index.ts` | `ai-router-safety.test.ts` #10 | `PASS` |
| `GET /api/v1/providers/status` exposes `routeAvailability` & `circuitStates` without secrets or internal costs | `backend/src/modules/routing/index.ts` | `npm run reliability:test` #9 | `PASS` |

## 2. Live Provider Verification Status

| Provider | Live API Check | Result | Notes |
|---|---|---|---|
| **Gemini (`GEMINI_API_KEY` present)** | `npm run router:test` #10 (`[LIVE API]`) | `FAIL` (Exit `1`) | Timed out after 30,067ms: `UPSTREAM_TIMEOUT` (`The operation was aborted due to timeout`). Prior run returned upstream `503`. |
| **OpenAI-Compatible (`OPENAI_COMPAT_*`)** | Not configured | `NOT RUN` | Env vars unset; returns honest `501` / not ready. |
| **Hugging Face** | No adapter/key connected | `NOT RUN` | Evaluated below (commercial/quota research only). |
| **Replicate** | No adapter/key connected | `NOT RUN` | Evaluated below (commercial/quota research only). |
| **fal.ai** | No adapter/key connected | `NOT RUN` | Evaluated below (commercial/quota research only). |
| **Cloudflare Workers AI** | No adapter/key connected | `NOT RUN` | Evaluated below (commercial/quota research only). |

> **Zero Fabricated Prices / Connections:** No unverified provider adapter was marked ready or commercially approved. All routes without explicit `commerciallyApprovedAt` remain fail-closed (`403 PROVIDER_NOT_APPROVED`).

## 3. Commercial Evaluation of Candidate Low-Cost / Free-Allowance Providers
*(Research summary only — verify live account terms, exact model licenses, and current published pricing before commercial approval in Package 02.)*

| Provider | Free Tier / Promotional Credits | Billing Model | Commercial Permission & Data Notes | Recommendation for AIinALL V1 |
|---|---|---|---|---|
| **Cloudflare Workers AI** | **Yes** — standing daily free allocation (historically ~10,000 Neurons/day on Workers Free & Paid without credit card; fails gracefully when exhausted). | Workers Paid starts at `$5/mo` with low per-1M-token rates and zero egress fees. | Commercial use allowed; Cloudflare states user inputs/outputs are not used to train its models. | **Top priority candidate** for low-cost V1 text/utility routing after live API + quality verification (especially Persian `fa` quality). |
| **Hugging Face** | **No** included Inference Provider credits on free accounts (legacy free serverless Inference API phased out; Hub & basic ZeroGPU Spaces remain free). HF PRO is `$9/mo` (includes `$2/mo` inference credits). | Pass-through pay-as-you-go above included credit. | Commercial use governed per individual model license (verify MIT/Apache-2.0 vs Llama/FLUX license restrictions before approval). | **Secondary candidate** for specialized open-weights evaluation; require per-model license audit before setting `commerciallyApprovedAt`. |
| **Replicate** *(acquired by Cloudflare, operates independently)* | **No** permanent free tier or monthly free credits (web playground only; API requires prepaid credits, valid 1 yr). | Pay-per-second GPU or per-output pricing. | Commercial use subject to individual model license. | **Candidate for Plus/Pro paid media** (image/video) once unit economics and positive margins are locked against `model_routes`. |
| **fal.ai** | **No** permanent free tier (sandbox only; prepaid credits for API). | Generative-media pricing (per-megapixel image, per-second video, per-token/char text/speech, GPU/hr e.g. H100 from `~$2.49/hr`). | Commercial use subject to individual model license. | **Candidate for Plus/Pro paid image/video** with strict quota & margin enforcement; never enable for `FREE` tier. |

## 4. Accounting Separation Rule (V1 Product Decision)
- Subscription revenue, provider API expenses, and free/promotional credits must remain recorded separately (never net free credits against revenue or hide real provider unit cost as zero permanently).
- `FREE` plan image & video remain disabled (`imageEnabled: false, videoEnabled: false, imageQuotaLimit: 0, videoQuotaLimit: 0`); `PLUS` (`8` images / `3` videos) and `PRO` (`12` images / `8` videos) remain enabled under configurable quotas (`backend/src/modules/database/seeds.ts`, verified by `npm run media:test` #1–#6).

## 5. V1 Localization Status
- Enabled V1 launch locales: `fa` (Persian), `en` (English) — `V1_ENABLED_LOCALE_CODES`.
- Preserved & frozen locales: `ar` (Arabic), `es` (Spanish), `fr` (French) — `V1_FROZEN_LOCALE_CODES` (`npm run i18n:test`: `6/6 PASS`).

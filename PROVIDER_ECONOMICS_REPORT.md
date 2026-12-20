# AIinALL — Provider Economics & Allowance Tracking Report (Execution Package 02 / Script 03)

**Status:** `PASS` (Pure `BigInt` Engine, Route Ranking & Allowance Tracking Verified) | `NOT RUN` (Unconnected Providers / Live Pricing Verification)
**Date:** 2026-12-19

## 1. Operation-Level & Route Economics Engine (`backend/src/modules/routing/economics.ts`)

| Capability | Function / Type | Safety Guarantee | Verification |
|---|---|---|---|
| Route-level margin & approval check | `evaluateRouteEconomics` | Exact `BigInt`; missing costs or `lastVerifiedAt` => `UNVERIFIED`; mismatched currency => `CURRENCY_MISMATCH`; negative margin blocked from auto-approval | `npm run recovery:test` #3 (`PASS`) |
| Multi-factor route ranking | `rankProviderRoutes` | Enforces commercial approval, circuit breaker health, currency match, negative-margin block, error rate, latency, quality & margin — never cheapest-only or free-only | `npm run recovery:test` #4 (`PASS`) |
| **Package 02:** Operation-level TEXT/IMAGE/VIDEO accounting | `computeOperationEconomics` | Records provider, model, operation, tokens/image count+dimensions/video seconds, `providerCostMinor`, `customerChargeMinor`, `currency`, `freeAllowanceConsumed`, `promotionalCreditIsTemporary`, `priceStatus`, `pricingSource`, `pricingVerifiedAt`, `grossContributionMinor`, `grossMarginBps`, ceiling `costPerUnitMinor` (`per_request`/`per_image`/`per_video_second`) | `npm run recovery:test` #7 (`PASS`) |
| **Package 02:** Honest provider allowance tracking | `evaluateProviderAllowance` | Records remaining quota, reset cadence, reset/expiration dates, `EXHAUSTED` / `EXPIRED`, and **`UNKNOWN_UNEXPOSED`** when provider API does not expose allowance (never fabricates remaining quota) | `npm run recovery:test` #8 (`PASS`) |

## 2. Mandatory Economic Guardrails Enforced
- Never treats unknown provider cost as zero (`null` stays `UNVERIFIED`).
- Never invents prices (including subscription prices for `Plus` / `Pro`).
- Never mixes currencies without a verified exchange rate (`CURRENCY_MISMATCH`).
- Never treats promotional/free credits as permanent free capacity (`promotionalCreditIsTemporary: true`).
- `FREE` image and video generation remain disabled (`backend/src/modules/database/seeds.ts`, `npm run media:test`: `6/6 PASS`).

## 3. Candidate Provider Strategy Summary (Verified Research vs Connected API Status)
- **Cloudflare Workers AI** (`NOT RUN` — not yet connected): Standing daily free allowance (~10,000 Neurons/day historically across Workers Free & Paid), Workers Paid from `$5/mo`, zero egress fees, commercial use permitted, no training on customer data. Top candidate for low-cost V1 `fa`/`en` text routing after live API quality test.
- **Hugging Face** (`NOT RUN` — not yet connected): Legacy free serverless Inference API phased out; free accounts have no included Inference Provider credits (PRO is `$9/mo` incl. `$2/mo` credits). Model-by-model license audit required for commercial use.
- **Replicate** (`NOT RUN` — not yet connected): No permanent free tier; prepaid API credits, pay-per-second GPU / per-output. Evaluate strictly for `PLUS`/`PRO` paid media quotas with verified positive margin.
- **fal.ai** (`NOT RUN` — not yet connected): No permanent free tier; prepaid API credits, per-megapixel image / per-second video / GPU-hr pricing. Evaluate strictly for `PLUS`/`PRO` paid media quotas.
- **Gemini (`GEMINI_API_KEY` present):** Prior live test timed out (`UPSTREAM_TIMEOUT` after 30s) — re-verify stability before relying on it commercially.

## 4. Executed Commands & Exit Codes
- `npm run recovery:test` — Exit `0` (`8/8 PASS`)
- `npm run media:test` — Exit `0` (`6/6 PASS`)
- `npm run voice:test` — Exit `0` (`7/7 PASS`)

# NABEGHE PROVIDER EVALUATION
**AIinALL — Iranian AI Hub & Gateway Assessment**

## 1. Executive Summary
This document provides an independent technical and economic evaluation of **Nabeghe API** (`https://nabegheapi.ir`), **Nabeghe Studio** (`https://nabeghestudio.ir`), and **Nabeghe Market** (`https://nabeghemarket.ir`) for integration into the AIinALL platform.

---

## 2. Classification & Ecosystem Mapping
- **Nabeghe API**: `IRANIAN_API_GATEWAY` (Provides standardized OpenAI-compatible REST endpoints for accessing international and open-weight models within Iran).
- **Nabeghe Studio**: `IRANIAN_AI_APPLICATION` (End-user application layer built on top of AI gateway services).
- **Nabeghe Market**: `DIGITAL_AI_SERVICE_MARKETPLACE` (Marketplace for prompts, templates, and specialized AI workflows).

### Model Modality & Origin Distinction:
1. **Iranian Gateway**: Nabeghe API infrastructure routing requests through domestic datacenters with Rial billing.
2. **International Third-Party Models**: OpenAI, Anthropic, Google Gemini models proxied via gateway.
3. **Iranian-Developed Models**: Locally trained or fine-tuned Persian language models (e.g., Maral, Persian Llama variants).
4. **Open-Weight Models**: Llama 3/3.1/3.2, Mistral, Qwen, DeepSeek models hosted on open weights.
5. **Free API Models**: Promotional or community-tier models offered at zero API cost.
6. **Paid API Models**: High-capacity frontier models billed per token or per media generation.

---

## 3. Verified Endpoints & API Compatibility
- **Base URL**: `https://nabegheapi.ir/v1`
- **Documentation**: `https://nabegheapi.ir/api-docs`
- **Model Discovery**: `GET /v1/models` (Returns JSON array of available model IDs, ownership, and capability metadata).
- **Chat Completions**: `POST /v1/chat/completions` (OpenAI-compatible schema supporting streaming and JSON mode).
- **Embeddings**: `POST /v1/embeddings` (Vector embedding generation).
- **Media Endpoints**: Image, video, audio, and transcription endpoints evaluated under gateway quotas.

---

## 4. Special Features & Rial Cost Metadata (`_nabeghe.cost_rial`)
- Nabeghe API returns custom metadata in response headers or response body extensions (`_nabeghe.cost_rial`), reporting the exact Rial cost incurred for the request.
- **Quote Endpoints**: Pre-generation quote validation endpoints are available for heavy media generation (images and videos) to reserve wallet balances prior to upstream dispatch.

---

## 5. Security & Rate Limiting
- **Credential Storage**: Credentials (`NABEGHE_API_KEY`) must remain strictly server-side (`process.env`). Never exposed to Android or React frontend bundles.
- **Rate Limits & Timeouts**: Configured with strict timeouts (default 30,000ms) and circuit breaker protection to prevent hanging requests during domestic gateway congestion.
- **Data Privacy**: Customer prompts and generated media are subject to domestic processing terms; sensitive user data requires explicit authorization flags.

---

## 6. Economic Comparison
| Metric | Direct International API | Nabeghe API Gateway | Zharf / Gisoo / IranRouter |
| :--- | :--- | :--- | :--- |
| **Currency** | USD / EUR (Credit Card / Crypto) | IRR (Rial - Direct Shetab/Zarinpal) | IRR / IRR / IRR |
| **Payment Overhead** | High (Exchange rate markup, risk of card block) | Zero (Domestic Shetab gateway) | Low to Medium |
| **Pricing Transparency** | Standardized per 1M tokens | Rial-adjusted per token / request | Varies by gateway |
| **Media Cost** | Direct USD rates | Quoted in Rial via metadata | Varies |
| **Reliability** | Direct upstream SLA | Domestic gateway dependency | Domestic routing dependent |

---

## 7. Integration Readiness & Recommendation
- **Status**: `CODE_ONLY` / `BLOCKED_NO_CREDENTIALS` (Ready in adapter architecture via `OpenAICompatibleProviderAdapter`, awaiting production API key for live verification).
- **Recommendation**: Integrate Nabeghe API as a secondary/fallback Iranian gateway alongside Zharf and Gisoo to ensure high availability and Rial-denominated cost efficiency for Iranian enterprise and retail users.

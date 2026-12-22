# AIinALL — Department 11: Immigration Guidance & Anti-Fraud Protection
**دپارتمان ۱۱: راهنمای مهاجرت و محافظت در برابر کلاهبرداری**

## Identity & Purpose
Department 11 provides intelligent, fraud-resistant immigration guidance and consumer protection. It helps applicants verify official regulatory licenses of consultants and lawyers, detect scam red flags before transferring funds, review contract risks, and organize evidence packets for official regulatory reporting without fraudulent fund-recovery promises.

- **Department Number:** `11`
- **Department Code:** `immigration-protection`
- **Department Alias:** `immigration-anti-fraud`
- **Minimum Tier:** `PLUS`
- **Category:** `GLOBAL_MOBILITY`

---

## Strict Operational Boundaries
1. **Not an Immigration Agency or Law Firm:** Does not draft legal petitions or represent applicants before immigration tribunals.
2. **Zero Outcome Guarantees:** Rejects and flags claims of guaranteed visas or inside consular connections.
3. **No Unsubstantiated Accusations:** Differentiates verified regulatory records from unverified claims.
4. **No Fund-Recovery Promises:** Clearly advises that filing a regulatory report is a formal legal step with no guarantee of recovering lost funds.
5. **PII Redaction:** Passport numbers and bank transaction/card numbers are sanitized automatically.

---

## 8 Core Modules
1. **Migration Pathway Explorer (`migration-pathways`):** Educational explorer for study, work, skilled, family, investment, and humanitarian pathways.
2. **Official Country Information (`country-information`):** Rules and government portals for Canada, USA, Australia, Germany, and the UK.
3. **Immigration Process Explainer (`process-explainer`):** Step-by-step procedures, separation of government filing fees from service fees, and common procedural errors.
4. **Service Provider Check (`service-provider-check`):** Cross-checks claimed licenses against official registries (Canada CICC, Australia OMARA, USA EOIR/Bar, Germany BRAK, Iran SCODA).
5. **Scam Warning System (`scam-warning-system`):** Detects red flags: guaranteed visa promises, fake embassy appointment slots, personal bank account or crypto transfers, fake LMIA/job offers, document falsification, and unlawful passport retention.
6. **Contract and Payment Review (`contract-payment-review` - PRO):** Analyzes contract drafts for ambiguous deliverables, non-refundable termination clauses, and illegal outcome guarantees.
7. **Pre-Payment User Protection Checklist (`user-protection-checklist`):** 8 vital questions to inspect before transferring funds to any agency.
8. **Fraud Reporting Guidance & Evidence Pack (`fraud-reporting-guidance`):** Organizes transaction receipts, contracts, and communication histories for police (FATA, CBSA, FTC, Action Fraud) with zero recovery promises.

---

## REST Endpoints
- `GET /api/v1/ecosystem/immigration/overview`
- `GET /api/v1/ecosystem/immigration/registries`
- `GET /api/v1/ecosystem/immigration/reporting-channels`
- `GET /api/v1/ecosystem/immigration/protection-checklist`
- `POST /api/v1/ecosystem/immigration/verify-provider`
- `GET /api/v1/ecosystem/immigration/verify-provider`
- `POST /api/v1/ecosystem/immigration/scam-analyzer`
- `POST /api/v1/ecosystem/immigration/contract-review`
- `POST /api/v1/ecosystem/immigration/fraud-report`
- `GET /api/v1/ecosystem/immigration/fraud-report`
- `GET /api/v1/ecosystem/immigration/export`
- `DELETE /api/v1/ecosystem/immigration/data`

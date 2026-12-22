# AIinALL Flagship Departments 01, 02 & 03

## Architecture Reused
All three departments reuse AIinALL's existing Fastify modular monolith without duplicating authentication, subscriptions, audit logging, or review infrastructure:
- `AuthenticationService` & central `DataStore` (`FREE` / `PLUS` / `PRO` subscription tiers)
- `ProviderRegistry` (honest `LIVE` vs `NOT_CONNECTED` AI gateway reporting; zero mandatory paid APIs)
- `AuditLogService` (auditable events for integrity blocks, data erasure, document creation, and privacy updates)
- `EcosystemService` & `TransparentReviewStore` (structured consultations + exact 12-day verified reviews for `career-development`, `business-trade`, and `education-academic`)

## Department 01 — Career Guidance & Professional Development (`career-development`)
- **Modules**: Career Path Assessment, ATS Resume Studio (bilingual `fa`/`en`, real `.md`/`.txt`/`.json` downloads, edit preserves existing fields), Cover Letter Studio, Job Description Analyzer, Interview Simulation (HR/Behavioral/Technical + STAR rubric; Executive on Pro), Application Tracker, Freelance Pricing Calculator.
- **Tier Matrix**:
  - `FREE`: overview + full privacy/consent/export/delete rights (`allowModelTraining` defaults to `false`).
  - `PLUS`: assessment, up to 2 saved resumes, cover letters, basic JD match, HR/Behavioral/Technical interviews, application tracker, freelance calculator.
  - `PRO`: unlimited resume versions, detailed JD optimization, Executive interview simulations.
- **Boundaries**: Blocks resume/credential falsification & discriminatory hiring criteria; never guarantees jobs or visas.

## Department 02 — Business, Trade & Investment Intelligence (`business-trade`)
- **Modules (14)**: Idea Evaluation, Business Plan Development (with real Markdown download), Market Research, Competitor Analysis, Business Model Design, Startup Planning, Import/Export Education, Trade Documentation Guidance, Pricing/Cost/Break-Even Calculator, Financial Planning Education, Investment Risk Analysis, Entrepreneurship, Digital Business, Small Business Management.
- **Tier Matrix**:
  - `PLUS`: overview, unit economics/break-even math, business plan builder & export.
  - `PRO`: Bear/Base/Bull scenario modeling, export/trade documentation checklists, qualitative investment risk comparison.
- **Official Sources**: World Bank Open Data, IMF Data, UN Comtrade, WTO, ICC Incoterms.
- **Boundaries**: Educational only (NOT regulated investment, tax, or legal advice); never guarantees profit/returns, fabricates market prices, or executes financial transactions.

## Department 03 — Education & Academic Guidance (`education-academic`)
- **Modules (14)**: Academic Path Selection, School/University Guidance, Major & Field Comparison, University Research, Scholarship Discovery (Pro), Study Plan Generation (standard ≤8w Plus, long-term >8w Pro), Exam Preparation Planning, Language Learning Pathways (CEFR), Academic CV Preparation (Pro), Research Skills Guidance (basic Plus, advanced Pro), Study Abroad Information (Pro), Academic Document Preparation (Pro), Learning Progress Tracking, Educational Goal Management.
- **Official Sources**: MSRT Iran, Sanjesh, DAAD, Study in Germany, EduCanada, Campus France, Erasmus+, Chevening, Fulbright, IELTS, ETS TOEFL, OpenAlex, arXiv, PubMed. All marked `mustVerifyOnOfficialPortal: true`, `admissionGuaranteed: false`.
- **Integrity & Privacy Safeguards**:
  - Academic Integrity Guard blocks ghostwriting/thesis-writing submissions, plagiarism bypass, live exam cheating, and fake transcripts/credentials, returning ethical alternatives.
  - PII Redaction strips emails, phone numbers, and 10-digit IDs from student notes/documents/progress reflections.
  - Minor Protection (`ageGroup: 'UNDER_18'`) activates guardian notice and data-minimization warnings.
  - Right to Erase (`DELETE /api/v1/ecosystem/education/data`) permanently removes profile, plans, documents, goals, and study logs.

## Verification
- Automated test suite: `npm run departments:test` (`backend/tests/flagship-departments.test.ts`).
- Existing suites remain green: `ecosystem:test`, `advisor:test`, `consolidated:test`, `openrouter:test`, `android:test`.

## Honest Limitations & Remaining Dependencies
1. **Persistence**: Operational records for Departments 01, 02, and 03 run in-memory alongside `DataStore` and `AuditLogService` because no live PostgreSQL migration is attached in this sandbox. Prisma schema migrations are required before multi-instance production deployment.
2. **Live AI & Voice**: Deterministic calculators, schedules, exports, rubric checks, and official directories work with zero paid APIs. Live conversational AI and realtime voice interview simulation activate only when real owner API keys are configured in `ProviderRegistry`.
3. **External Live Scraping/APIs**: Scholarship deadlines, tuition fees, HS codes, customs tariffs, and job vacancies are intentionally NOT fabricated or scraped; users are linked directly to official government and university portals to confirm live values.

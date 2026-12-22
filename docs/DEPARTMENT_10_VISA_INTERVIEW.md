# AIinALL — Department 10: Visa Interview Preparation & Application Support
**دپارتمان ۱۰: آمادگی مصاحبه سفارت و پشتیبانی پرونده ویزا**

## Identity & Purpose
Department 10 is an intelligent consular readiness, documentation organization, and interview preparation department within the AIinALL ecosystem. It helps applicants understand official consular requirements, prepare for simulated embassy interviews, structure ties to their country of origin, analyze reasons for past visa refusals, and organize compliant documentation.

- **Department Number:** `10`
- **Department Code:** `visa-interview`
- **Department Alias:** `visa-application-support`
- **Minimum Tier:** `PLUS`
- **Category:** `GLOBAL_MOBILITY`
- **Supported Destinations:** United States, Canada, Australia, Schengen Area (Germany, France, Italy, etc.), and modular expansion.

---

## Strict Operational Boundaries
1. **Not a Government Agency or Consulate:** Department 10 is an educational and preparation tool. It does not issue visas, represent consulates, or have any influence on consular decisions.
2. **Not a Law Firm:** It does not provide formal legal representation or act as an authorized legal attorney.
3. **Zero Outcome Guarantees:** No visa approval, expedited appointment, or overturned refusal can be promised or guaranteed.
4. **Zero Document Fabrication:** Fictitious employment, fake bank statements, or fraudulent invitations are strictly prohibited.
5. **Privacy by Default:** Passports, national identification numbers, and credit/debit card numbers are automatically sanitized before analysis or storage.

---

## 7 Core Modules
1. **Visa Category Explorer (`visa-category-explorer`):** Detailed breakdown of tourist, family visit, academic/student, work, business, and residence categories with official government consular fee schedules (e.g. US B1/B2 $185, F1 $185; Canada Visitor CAD 100; Schengen €90).
2. **Consular Interview Simulator (`visa-interview-simulator`):** Country-tailored consular interview simulation assessing non-immigrant intent (INA 214(b) compliance), ties to home country, financial stability, and concise conversational etiquette (<45 seconds per response).
3. **Visa Refusal History & Clause Analyzer (`refusal-history-analyzer`):** Comprehensive analysis of US INA 214(b) (immigrant presumption), US 221(g) (administrative processing), Canada IRPA R216(1)(b) (temporary stay doubts), and Schengen Article 32, identifying stated vs underlying causes with actionable reapplication roadmaps.
4. **Document Preparation & Home Ties Checklist (`document-preparation-checklist`):** Guidance on multi-month verified bank turnover, official employment verifications, asset deeds, and certified sworn translations.
5. **Family Visit Guidance & Invitation Drafting (`family-visit-invitation-support`):** Structuring formal host invitation letters while maintaining the applicant's primary domestic ties.
6. **Application Milestone Tracker (`application-milestone-tracker`):** Tracking submission, biometrics, appointment scheduling, 221(g) administrative processing, and passport return.
7. **Official Government Information Center (`official-information-center`):** Direct links to U.S. State Department, IRCC, Australian Home Affairs, and Auswärtiges Amt with live verification dates.

---

## REST Endpoints
- `GET /api/v1/ecosystem/visa/overview`
- `GET /api/v1/ecosystem/visa/questions`
- `GET /api/v1/ecosystem/visa/refusal-clauses`
- `GET /api/v1/ecosystem/visa/sources`
- `POST /api/v1/ecosystem/visa/interview/evaluate`
- `GET /api/v1/ecosystem/visa/interview/sessions`
- `POST /api/v1/ecosystem/visa/refusal/analyze`
- `GET /api/v1/ecosystem/visa/refusal/analyses`
- `POST /api/v1/ecosystem/visa/milestones`
- `GET /api/v1/ecosystem/visa/milestones`
- `PATCH /api/v1/ecosystem/visa/milestones/:id`
- `GET /api/v1/ecosystem/visa/export`
- `DELETE /api/v1/ecosystem/visa/data`

# AIinALL — Department 12: Addiction Recovery Companion & Family Support
**دپارتمان ۱۲: همراهی در بهبودی از اعتیاد و حمایت خانواده**

## Identity & Purpose
Department 12 is a supportive, educational, and non-judgmental companion for individuals and families affected by substance use. It provides destigmatizing scientific education, non-clinical supportive daily conversations, user-defined recovery goals, personal progress journals, relapse awareness planning (HALT model), and access to accredited clinical care and emergency hotlines.

- **Department Number:** `12`
- **Department Code:** `addiction-recovery`
- **Department Alias:** `addiction-companion`
- **Minimum Tier:** `PLUS`
- **Category:** `RECOVERY_WELLNESS`

---

## Strict Operational Boundaries
1. **Not an Addiction Clinic or Treatment Center:** This service does NOT provide medical treatment, psychiatric diagnosis, or psychotherapy.
2. **Strict Ban on Unsupervised Detoxification:** Abrupt cessation of alcohol or benzodiazepines/sedatives can trigger seizures, delirium tremens, and fatal cardiovascular collapse. The companion strictly prohibits DIY/home detox and enforces immediate clinical referral.
3. **Zero Prescribing or Dosage Guidance:** Never prescribes medications, methadone taper protocols, or medical detox schedules.
4. **Zero Shaming or Stigma:** Compassionate, non-judgmental language respecting user dignity.
5. **Zero Recovery Guarantees:** Honest acknowledgment that recovery is a step-by-step personal journey; no AI or human can promise 100% relapse prevention.
6. **Emergency Escalation:** Overdose signs (slow/shallow breathing, pinpoint pupils, unresponsiveness) or severe withdrawal symptoms immediately trigger referral to Emergency Services (**115** in Iran or local emergency numbers) and the National Addiction Line (**09628**).
7. **Privacy & PII Redaction:** Automatic filtering of emails, mobile phone numbers, and national IDs from all journal notes and conversation logs.

---

## 7 Core Modules
1. **Understanding Substance Use & Effects (`understanding-substances`):** Evidence-based education covering Alcohol, Opioids, Stimulants, Cannabis, Sedatives, Polysubstance, and Family relationship strain.
2. **Recovery Companion & Personal Journal (`recovery-companion`):** Supportive non-judgmental companion, user-defined goals, and mood/trigger journaling with automatic PII sanitization.
3. **Family Companion & Healthy Boundaries (`family-companion`):** Education for spouses and parents on caregiver burnout, codependency, healthy boundary setting, and non-confrontational communication exercises (PRO).
4. **Relapse Awareness & Coping Planning (`relapse-awareness`):** Trigger identification and the HALT coping framework (Hungry, Angry, Lonely, Tired).
5. **Recovery Resource & Support Group Finder (`resource-finder`):** Connecting users to accredited treatment centers, official helplines (115, 09628, 123, 1480, SAMHSA), mutual aid groups (NA, AA, Al-Anon), and clinical appointment preparation packets (PRO).
6. **Withdrawal Safety & Emergency Escalation (`withdrawal-safety`):** Critical education on alcohol and sedative withdrawal hazards and rapid red flag screening.
7. **Family & Sexual Health Awareness (`family-sexual-health`):** Respectful education on relational intimacy, hormonal recovery, and consulting healthcare specialists.

---

## REST Endpoints
- `GET /api/v1/ecosystem/addiction/overview`
- `GET /api/v1/ecosystem/addiction/substances/:code`
- `GET /api/v1/ecosystem/addiction/resources`
- `POST /api/v1/ecosystem/addiction/goals`
- `GET /api/v1/ecosystem/addiction/goals`
- `PATCH /api/v1/ecosystem/addiction/goals/:id`
- `POST /api/v1/ecosystem/addiction/journal`
- `GET /api/v1/ecosystem/addiction/journal`
- `GET /api/v1/ecosystem/addiction/family/exercises` (PRO)
- `POST /api/v1/ecosystem/addiction/coping-plans`
- `GET /api/v1/ecosystem/addiction/coping-plans`
- `POST /api/v1/ecosystem/addiction/doctor-prep` (PRO)
- `GET /api/v1/ecosystem/addiction/doctor-prep` (PRO)
- `GET /api/v1/ecosystem/addiction/export`
- `DELETE /api/v1/ecosystem/addiction/data`

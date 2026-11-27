import type { PolicyTemplate } from '../types'

/** Placeholders used in policy bodies, and what the policies module should put in their place. */
export const policyPlaceholders: Record<string, string> = {
  'org.name': 'Client display name, e.g. "Nirvaya Health"',
  'org.legalName': 'Registered legal name',
  'org.dsrPublishedDays': 'Days within which privacy requests are answered (org.dsrPublishedDays)',
  'contacts.dpo': 'DPO name and email (contact kind dpo)',
  'contacts.grievance_officer': 'Grievance officer name and email (contact kind grievance_officer)',
  'register.purposes': 'Markdown bullet list of ROPA activities with their purposes',
  'register.retention': 'Markdown bullet list of activities with retention periods',
  'register.vendors': 'Markdown bullet list of vendors with services and country',
  'register.systems': 'Markdown bullet list of systems with hosting country',
  date: 'Today\'s date',
}

const t = (key: string, title: string, kind: PolicyTemplate['kind'], summary: string, body: string): PolicyTemplate => ({ key, title, kind, summary, body: body.trim() })

export const policyTemplates: PolicyTemplate[] = [
  t('data_protection_policy', 'Data Protection Policy', 'policy',
    'The top-level rules for handling personal data at the organisation, covering GDPR and the DPDP Act.', `
# Data Protection Policy

**Organisation:** {{org.legalName}} ("{{org.name}}") · **Version date:** {{date}}

## 1. Why this policy exists
{{org.name}} handles personal data about customers, users and staff. This policy sets the rules everyone must follow so that we meet the EU GDPR, the UK GDPR and India's Digital Personal Data Protection Act 2023 (DPDP), and keep people's trust.

## 2. Who it applies to
All employees, contractors and anyone working on our behalf, in every country and every system.

## 3. Our principles
- **Lawful and fair:** every use of personal data has a recorded lawful basis (GDPR) or consent or legitimate use (DPDP).
- **Transparent:** we tell people what we do in a clear notice before or when we collect their data.
- **Purpose-limited:** we use data only for the purposes in our register.
- **Minimal:** we collect only what we need.
- **Accurate:** we keep data correct and let people fix it.
- **Time-limited:** we delete data when its retention period ends.
- **Secure:** we protect data with appropriate safeguards.
- **Accountable:** we can show how we comply.

## 4. What we process
Our record of processing activities lists every activity. Current purposes:

{{register.purposes}}

## 5. Roles
- **Data Protection Officer:** {{contacts.dpo}} — advises, monitors compliance and is the contact point for regulators.
- **Grievance officer:** {{contacts.grievance_officer}} — handles complaints from individuals.
- **Process owners** keep their activity records accurate and sign them off every year.
- **Every employee** follows this policy and reports suspected breaches immediately.

## 6. Key rules
1. Record every new activity, and screen it for a DPIA, before it goes live.
2. Use only approved vendors with a signed data processing agreement.
3. Do not send personal data abroad without a transfer mechanism in the register.
4. Answer privacy requests within {{org.dsrPublishedDays}} days.
5. Report suspected breaches to the privacy team at once — regulators expect notice within 6 to 72 hours.

## 7. Breaches of this policy
Breaches may lead to disciplinary action. This policy is reviewed every year by the DPO and approved by management.
`),
  t('information_security_policy', 'Information Security Policy', 'policy',
    'How the organisation protects information and systems, aligned with ISO 27001, DPDP Rule 6 and CERT-In.', `
# Information Security Policy

**Organisation:** {{org.legalName}} · **Version date:** {{date}}

## 1. Purpose
To protect the confidentiality, integrity and availability of {{org.name}}'s information, including personal data, and to meet ISO 27001, DPDP Rule 6 and the CERT-In Directions.

## 2. Scope
All information, systems, people and suppliers. Our main systems:

{{register.systems}}

## 3. Rules
- **Access:** access is granted by role, approved by the system owner, reviewed every quarter and removed on the day someone leaves.
- **Authentication:** multi-factor authentication is required for email, admin consoles, production and every SaaS tool holding personal data.
- **Encryption:** personal data is encrypted in transit (TLS 1.2+) and at rest. Identifiers are masked where full values are not needed.
- **Logging:** systems log access to personal data. Logs are kept for at least one year, with a 180-day copy in India, and clocks are synchronised to NIC/NPL time servers.
- **Backups:** backups are encrypted and restore-tested at least once a year.
- **Devices:** laptops are managed, encrypted and protected against malware.
- **Changes:** changes to production are reviewed and approved. Real personal data is not used for testing.
- **Suppliers:** suppliers handling our data meet the vendor management standard.

## 4. Incidents
Report suspected incidents immediately to the security team. CERT-In must be told within 6 hours of detection.

## 5. Responsibilities
Management approves this policy and provides resources. The security lead runs the programme. Every employee follows it.

## 6. Review
Reviewed every year, and after any significant incident.
`),
  t('retention_policy', 'Data Retention Policy', 'policy',
    'How long each kind of personal data is kept and how it is deleted at the end.', `
# Data Retention Policy

**Organisation:** {{org.legalName}} · **Version date:** {{date}}

## 1. Principle
We keep personal data only as long as we need it for its purpose, or as long as a law requires. When that time ends, we delete or anonymise it. This meets GDPR Art. 5(1)(e) and DPDP s.8(7).

## 2. Retention schedule
| Source | Rule |
| --- | --- |
| Activity register | Each activity has a period and a starting event |
| Legal minimums | Companies Act: 8 years · GST: 72 months · PMLA/KYC: 5 years after the relationship ends · CERT-In logs: 180 days · DPDP logs: 1 year |

Current periods by activity:

{{register.retention}}

## 3. Deletion
- Deletion runs at the end of each period, including in backups (on their normal cycle) and at our vendors.
- Under DPDP Rule 8, where data is erased because a person has been inactive, we warn them at least 48 hours first.
- Where we cannot delete, for example during a dispute, the data is placed on legal hold and access is restricted.

## 4. Responsibilities
Process owners apply the schedule. The DPO ({{contacts.dpo}}) approves changes to it and checks deletion every year.
`),
  t('breach_response_procedure', 'Personal Data Breach Response Procedure', 'procedure',
    'Step-by-step handling of a suspected breach, with the 6-hour, 72-hour and DPDP clocks.', `
# Personal Data Breach Response Procedure

**Organisation:** {{org.legalName}} · **Version date:** {{date}}

## 1. Report straight away
Anyone who suspects that personal data was lost, stolen, exposed or changed without permission tells the privacy team at once. Do not investigate alone, and do not delete evidence.

## 2. Contain (first hour)
The incident lead revokes access, isolates systems, resets credentials and keeps the logs.

## 3. Assess (first 6 hours)
Work out what data, how many people, which countries and how serious it is. Record each decision and when it was made.

## 4. Notify on time
| Who | When |
| --- | --- |
| CERT-In | Within 6 hours of noticing a reportable cyber incident |
| RBI (if regulated) | Within 6 hours |
| Data Protection Board of India | Without delay, plus a detailed report within 72 hours (from 13 May 2027) |
| Affected people in India | Without delay, in plain language |
| EU lead supervisory authority | Within 72 hours, unless unlikely to cause risk |
| UK Information Commission | Within 72 hours, unless unlikely to cause risk |
| Affected EU/UK individuals | Without undue delay, if high risk |

If we are the processor, we tell the controller without undue delay.

## 5. Communicate
Messages to people say what happened, the likely effects, what we are doing, what they can do, and who to contact: {{contacts.dpo}}.

## 6. Learn
Record every breach in the register, even when it is not reported. Hold a review within 2 weeks and track the actions to closure.
`),
  t('dsr_procedure', 'Privacy Requests Procedure', 'procedure',
    'How requests for access, correction, erasure and other rights are received, verified and answered on time.', `
# Privacy Requests Procedure

**Organisation:** {{org.legalName}} · **Version date:** {{date}}

## 1. Receiving requests
People can ask through our online request form, by email to the privacy team or by writing to us. Any employee who receives a request forwards it to the privacy team the same day.

## 2. Verifying identity
Ask only for what is needed to confirm identity — usually a code sent to the email or phone number we already hold. Under UK rules the clock pauses while we wait.

## 3. Deadlines
- **India (DPDP):** within {{org.dsrPublishedDays}} days, as published (no more than 90).
- **EU and UK:** within one month, extendable by two months for complex requests if we tell the person in the first month.

## 4. Doing the work
- **Access:** gather the data from every system in the register and send a clear summary.
- **Correction:** fix the data and tell recipients.
- **Erasure:** delete it unless a law requires us to keep it; tell the person what we kept and why.
- **Objection or withdrawal of consent:** stop the processing and update the consent records.
- **Nomination (DPDP):** record the nominee.

## 5. Responding
Every reply includes our contact for questions — {{contacts.dpo}} — and how to complain: to our grievance officer ({{contacts.grievance_officer}}), then to the Data Protection Board of India or an EU or UK regulator.

## 6. Records
Keep a record of each request, the checks done and the reply, for 3 years.
`),
  t('vendor_management_standard', 'Vendor Privacy and Security Standard', 'standard',
    'Minimum checks and contract terms for vendors that handle personal data.', `
# Vendor Privacy and Security Standard

**Organisation:** {{org.legalName}} · **Version date:** {{date}}

## 1. Scope
Every vendor that stores, accesses or receives personal data on our behalf. Current vendors:

{{register.vendors}}

## 2. Tiering
- **Tier 1:** sensitive data (health, financial) or large volumes — full questionnaire, yearly review.
- **Tier 2:** ordinary personal data — standard questionnaire, review every 2 years.
- **Tier 3:** little data or low risk — short questionnaire, review every 3 years.

## 3. Before onboarding
1. Complete the questionnaire for the vendor's tier.
2. Sign a data processing agreement covering GDPR Art. 28(3) and DPDP s.8(2): instructions, confidentiality, security, sub-processors, help with requests, breach notice within 24–48 hours, deletion at the end, and audits.
3. If data leaves India, the EU or the UK, record the transfer mechanism (SCCs, IDTA, adequacy) and complete a transfer impact assessment where needed.

## 4. During the relationship
Track certificates, incidents and sub-processor changes. Raise a risk when an answer or event signals a problem.

## 5. At the end
Get written confirmation that our data was returned or deleted.
`),
  t('dpia_procedure', 'DPIA Procedure', 'procedure',
    'When and how Data Protection Impact Assessments are screened, carried out, approved and reviewed.', `
# DPIA Procedure

**Organisation:** {{org.legalName}} · **Version date:** {{date}}

## 1. Screening
Every new or changed activity is screened against the DPIA criteria: evaluation or scoring, automated decisions, systematic monitoring, sensitive data, large scale, vulnerable people, innovative technology, and blocking access to a service.

## 2. Scoring
- Personal data only: score 1, low risk, no DPIA.
- One criterion: score 2, record why no DPIA is needed.
- Two or more criteria, or any "always do a DPIA" item: score 3 or more — a DPIA is required.

## 3. Carrying out the DPIA
1. Describe the processing: nature, scope, context and purposes.
2. Check that it is necessary and proportionate.
3. Consult the DPO ({{contacts.dpo}}) and, where useful, the people affected or their representatives.
4. Rate each risk to people by likelihood and severity.
5. Choose measures that remove or reduce high risks.
6. Record the decision, including any disagreement with the DPO.

## 4. Approval and prior consultation
The activity's signing authority approves the DPIA. If high risk remains, we consult the supervisory authority before starting.

## 5. Review
Review each DPIA when the processing changes, and at least every 18 months.
`),
  t('transfer_policy', 'International Data Transfer Policy', 'policy',
    'Rules for sending personal data across borders from India, the EU and the UK.', `
# International Data Transfer Policy

**Organisation:** {{org.legalName}} · **Version date:** {{date}}

## 1. Principle
Personal data may cross a border only when a lawful route is recorded for that flow in our transfer register.

## 2. Out of the EU or UK
1. **Adequate countries** (e.g. UK, Switzerland, Japan, Brazil, and US companies certified under the Data Privacy Framework): allowed. Check the DPF list for US importers — DPF transfers are under review.
2. **Elsewhere, including India:** sign the EU Standard Contractual Clauses (the right module) or the UK IDTA or Addendum, and complete a transfer impact assessment.
3. **Derogations** (Art. 49) only for occasional transfers, with the DPO's approval.

## 3. Out of India
DPDP s.16 allows transfers except to countries the Government restricts (none so far). Sectoral rules still apply:
- RBI payment data must be stored only in India.
- Digital lending data must be stored in India.
- A copy of system logs must stay in India for 180 days (CERT-In).

## 4. Requests from foreign authorities
Send any request from a foreign court or authority to the DPO ({{contacts.dpo}}). Do not disclose until it has been reviewed.

## 5. Review
The register and the transfer impact assessments are reviewed every year, and whenever a country's status changes.
`),
  t('acceptable_use_standard', 'Acceptable Use Standard', 'standard',
    'Everyday rules for staff using company systems, devices and data.', `
# Acceptable Use Standard

**Organisation:** {{org.legalName}} · **Version date:** {{date}}

## Do
- Lock your screen whenever you step away.
- Use only company-approved apps and storage for work data.
- Turn on MFA everywhere it is offered.
- Share personal data only with people who need it for their job.
- Report lost devices, phishing and suspected breaches immediately.

## Do not
- Do not send customer or employee data to personal email, WhatsApp or personal cloud storage.
- Do not paste personal or confidential data into public AI tools — use only the AI tools approved in the AI use policy.
- Do not download customer data to your laptop unless your role needs it and the device is encrypted.
- Do not share passwords or reuse work passwords elsewhere.
- Do not install unapproved software.

## Monitoring
{{org.name}} monitors the use of its systems for security, in line with our privacy notice for staff.

## Questions
Ask the privacy team: {{contacts.dpo}}.
`),
  t('ai_use_policy', 'AI Use Policy', 'policy',
    'How AI tools may be used and built responsibly, aligned with the EU AI Act and ISO 42001.', `
# AI Use Policy

**Organisation:** {{org.legalName}} · **Version date:** {{date}}

## 1. Purpose
To use AI in ways that are useful, lawful and fair, and to meet the EU AI Act and ISO 42001.

## 2. Approved tools
Use only the AI tools on the approved list. Personal data may go only into tools with a signed data processing agreement that rules out training on our data.

## 3. Banned uses
We never use AI for social scoring, manipulation, emotion recognition at work, or any other use banned by EU AI Act Art. 5.

## 4. High-impact uses
Any AI that makes or supports decisions about people — such as health suggestions, credit or hiring — needs:
- an entry in the AI inventory, with its EU AI Act risk class;
- an AI impact assessment, and a DPIA where personal data is involved;
- a person who can review and override its outputs;
- a clear statement to users that AI is involved.

## 5. Training data
Training data has a known source, a lawful basis, and quality and bias checks.

## 6. Literacy
Everyone who uses or builds AI completes AI literacy training.

## 7. Contact
Questions and concerns: {{contacts.dpo}}.
`),
]

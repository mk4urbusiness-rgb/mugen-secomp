# Secomp — module requirements

Each module is built by one builder, in its own folders (see SPEC §3, §6). Modules talk to each other only through the **spine** (SPEC §5), **events** and **hooks** (SPEC §4.17), and the **catalog** (SPEC §4.15). Items in brackets refer to `../automation-plan.md` (e.g. [3.1]).

Common acceptance criteria for **every** module (in addition to its own list):

- C1. All routes declare access; a member of another org gets 404 on every org route of the module; an auditor gets 403 on write routes; anonymous gets 401 (except public/link routes).
- C2. Every write produces an audit-log entry; listed events are emitted.
- C3. AI tasks have deterministic mocks; results are stored as proposals with `origin='ai'` and need explicit acceptance; usage is recorded against the org.
- C4. Hooks are implemented as listed and covered by at least one test.
- C5. Client pages render with the UI kit, use the nav groups given, and show empty states and errors properly.
- C6. `docs/modules/<id>.md` exists and is accurate.

---

## 1. `onboarding` — setup, applicability and readiness (Phase 1) [1.1]

**Purpose.** Turn a new client into a scoped programme: the setup wizard, the entity × law × role applicability matrix, and the readiness home page with phase gates.

**Owns.** `onboarding_setup(org_id, step, answers JSON, completed_at)`, `onboarding_applicability(org_id, entity_id, framework_id, status ('applicable'|'likely'|'undetermined'|'not_applicable'), confidence, basis JSON, triggers JSON, role_summary JSON, overridden_status, override_reason, overridden_by, signed_off_by, signed_off_at, computed_at)`, `onboarding_answers(org_id, key, value JSON, origin ('human'|'ai'), confidence, reason, confirmed_by, confirmed_at)`. Self-service sign-up routes.

**Screens.**
- **Setup wizard** `/o/:orgId/setup` — one question per screen, resumable, progress bar: company name/website/description, region confirmation, industry/sector & licences (RBI/SEBI/IRDAI…), employees band, countries of users, entities (add legal entities with country and kind), hosting & sign-in tool, software used (free list → creates spine systems/vendors as `ai_proposed` suggestions), data types (codes from `data_categories`), children/health/payments flags. Then "Setting up your workspace" progress card: applicability computed → controls checklist ready (gap) → draft register (AI proposals) → likely vendors → done. Everything generated is marked *suggested*.
- **Applicability** `/o/:orgId/applicability` — the 26-ish questions from the `applicability_questions` dataset (sections, `showIf`), "Pre-fill with AI" (description ≥ 40 chars → suggested answers with confidence + reason, Accept/Dismiss, "Inferred by AI" label), "I don't know" → creates a task. Results as a **matrix** (rows = entities, columns = frameworks) and as cards with status, confidence, reasons, legal basis, triggering answers. "Run AI review" (second opinion + questions to ask; never changes status). Override (new status + reason ≥ 30 chars; original kept). **Legal sign-off** button (approve level) records who signed off; changing answers after sign-off marks it stale.
- **Home / readiness** `/o/:orgId` — five phase bars computed from all modules' `gates`; "Next steps" from all modules' `workItems` (top 10 by due date/severity); laws that apply with reasons; DPDP countdown to 2027-05-13 (from `deadlines` dataset); client name banner.

**Rules (engine, pure, unit-tested).** Applicability per entity:
- GDPR: Art. 3(1) establishment in EEA (entity country in EEA) → applicable; Art. 3(2)(a) offering goods/services to people in the EU, or (b) monitoring behaviour in the EU → applicable (confidence medium unless both); otherwise not applicable. Representative required (Art. 27) when Art. 3(2) applies and no EU establishment.
- UK GDPR: same logic for UK.
- DPDP: processing in India (entity in India) → applicable; outside India but offering goods/services to Data Principals in India → applicable; SDF *signal* (large volume/sensitive data/children at scale) → flag "possible Significant Data Fiduciary — set by Government notification".
- SPDI Rules: applicable to Indian bodies corporate handling sensitive personal data **until 2027-05-13** (show transition note).
- CERT-In directions: Indian entities / service providers in India → applicable.
- RBI: licence answers (bank, NBFC, payment aggregator, …) → applicable.
- EU AI Act: provides/deploys AI systems with EU users → likely applicable (AI module refines).
- ISO 27001/27701/42001, SOC 2: voluntary/contractual based on answers (certified, customers ask).
- Role summary per entity: roll up confirmed `record_type` of activities (controller for X, processor for Y); unknown until activities exist.
- Output includes `basis` (article/rule refs) and `triggers` (answer keys).

**AI tasks.** `onboarding.prefillAnswers` (description/website text → answers with confidence + reason), `onboarding.reviewApplicability` (second opinion: concerns, missed obligations, questions to ask).

**Hooks.** `gates`: phase 1 — applicability signed off; answers complete. `workItems`: unanswered questions, unsigned applicability, overdue onboarding steps. `metrics`: number of applicable frameworks. `catalogImpact`: applicability questions/rules changed → "re-check applicability".

**Events.** Emits `applicability.changed` (custom, ok), consumes `activity.changed` (role summary recompute), `org.created` (create setup row).

**Acceptance tests.** Engine: German entity → GDPR applicable (3(1)); Indian entity offering to EU users + tracking → GDPR applicable via 3(2) with representative required; Indian entity → DPDP + CERT-In applicable; SPDI shows transition date; no EU nexus → GDPR not applicable. API: wizard is resumable; pre-fill suggestions need Accept; override keeps original; sign-off becomes stale after an answer changes; home aggregates gates from a fake test module.

---

## 2. `governance` — RACI, committee, appointments, risk method, roadmap [1.2, 1.3, 1.4]

**Owns.** `gov_raci(org_id, control_or_activity_key, role_label, person_id NULL, department_id NULL, raci ('R'|'A'|'C'|'I'), origin, state)`, `gov_committee(org_id, name, charter_md, cadence, members JSON)`, `gov_meetings(org_id, committee_id, scheduled_for, agenda JSON, minutes_md, status)`, `gov_decisions(org_id, meeting_id, text, decided_by, at)`, `gov_appointments(org_id, kind, required ('yes'|'no'|'recommended'), basis, person_name, email, phone, start_date, status, conflict_check JSON)`, `gov_risk_method(org_id, version, matrix JSON, appetite JSON, escalation JSON, active)`, `gov_roadmap_items(org_id, source_type, source_id, title, owner_person_id, effort, due_at, deadline_key, priority, status, quarter)`.

**Screens.** RACI matrix (draft by AI from controls × departments, editable, approve); committee (charter template, meetings with **agenda auto-built** from live state: overdue work items, high risks, records awaiting approval, open incidents; minutes; decisions; actions → core tasks); appointments register (what the law requires and why, from applicability + rules below; contacts flow into spine `org_contacts`; conflict-of-interest checklist for the DPO per GDPR Art. 38(6)); risk method (5×5 matrix labels, appetite threshold, escalation rule "residual ≥ threshold needs committee acceptance"), org-wide risk register view over spine `risks`; roadmap (items from gap actions and other modules' work items + legal deadlines; quarter view; CSV export).

**Rules.** Appointment requirements: GDPR DPO (Art. 37: public authority; large-scale regular & systematic monitoring; large-scale special categories — from applicability answers), EU representative (Art. 27 when GDPR via 3(2) and no EU establishment), UK representative (same for UK), DPDP DPO in India for SDF (s.10), DPDP published contact for every Data Fiduciary (s.8(9), Rule 9), grievance officer contact. Risk escalation: score ≥ appetite → workItem for committee.

**AI tasks.** `governance.draftRaci`, `governance.draftCharter`, `governance.draftAgendaSummary`, `governance.estimateRoadmap` (effort/sequence suggestions).

**Hooks.** `gates` phase 1: required appointments recorded; RACI approved; risk method approved; charter approved. `workItems`: missing appointments, meetings due, risks above appetite awaiting acceptance. `metrics`: open high risks; appointments complete %. `exports`: RACI CSV, appointments register.

**Acceptance tests.** Indian company offering to EU users without EU establishment → EU representative "required"; SDF flag → DPO in India "required"; DPO contact saved updates `org_contacts` (and is readable by others); agenda includes an overdue item from a fake module's workItems; risk above appetite produces a workItem; RACI proposals need approval.

---

## 3. `gap` — control library and gap assessment [2.1, 2.2]

**Owns.** `gap_assessments(org_id, name, catalog_version, frameworks JSON, status, created_by)`, `gap_scoping(assessment_id, framework_id, answers JSON)`, `gap_requirement_status(assessment_id, requirement_id, status ('mandatory'|'conditional_active'|'inactive'|'optional'|'excluded'), exclusion JSON)`, `gap_control_results(assessment_id, control_id, current_practice, evidence_note, implementation ('not_started'|'partial'|'implemented'|'not_applicable'), design_score 0–5, operating_score 0–5 NULL, maturity 0–5, gaps JSON, actions JSON, questions JSON, ai_state, consultant_notes, assessed_by, assessed_at)`, `gap_custom_requirements(...)`, `gap_snapshots(assessment_id, taken_at, data JSON)`.

**Screens.** Assessments list; per assessment: scope (frameworks from applicability), **one combined control checklist** (controls mapped to live requirements across all chosen laws — answer once), per-control page (requirements it satisfies grouped by law, current practice, evidence, attach files via core evidence, "Save & assess with AI" → scores/gaps/actions/evidence-to-request/questions as a suggestion card; consultant can override), per-framework view (requirements with status from mapped controls), exclusions (justification ≥ 80 chars, no "N/A", approver ≠ recorder, review date; AI judges acceptable/weak/reject with improved wording), custom requirements, **heat map** (control domain × framework/jurisdiction, coloured by average maturity), snapshots & trend, report (HTML printable + CSV + JSON; statement of applicability).

**Rules.** Requirement liveness: framework applicable + conditions (from scoping answers and org flags, e.g. `processes_children_data`) + `effectiveFrom` (DPDP rules after 2027-05-13 shown as "upcoming" but still assessable). Requirement status = worst of mapped control results. Maturity = rounded average. Evidence reuse: a file linked to a control counts for every mapped requirement.

**AI tasks.** `gap.scoreControl` (requirement texts + practice + evidence excerpts → scores, gaps, actions with priority, evidence to request, questions), `gap.checkExclusion`, `gap.findContradictions` (across answers).

**Hooks.** `gates` phase 2: assessment complete (every live control assessed); exclusions approved. `metrics`: average maturity per primary law; % controls implemented. `checks`: none. `workItems`: unassessed controls, high-priority actions without owner. `exports`: gap report. `catalogImpact`: changed requirements → affected assessments and controls.

**Acceptance tests.** Combined checklist: one control mapped to GDPR + DPDP requirements updates both; a DPDP rule with effectiveFrom 2027-05-13 is "upcoming"; exclusion rules enforced; AI scoring needs acceptance; heat map numbers match results; cross-org 404.

---

## 4. `discovery` — inventory, scanner and import [3.1]

**Owns.** `scanner/` CLI; `disc_scans(org_id, name, source_label, imported_at, stats JSON, baseline_scan_id)`, `disc_findings(scan_id, location, kind, format, identifier_types JSON, counts JSON, size, modified_at, owner, readable_by, parsed, status)`, `disc_clusters(scan_id, name, data_types JSON, confidence, false_positive_risk, suggested_system JSON, suggested_activity JSON, status)`. UI for spine `systems`, `people`, `vendors` (list/create/edit) and **CSV/TSV paste import** with header detection, duplicates and unparseable lines reported.

**Scanner CLI** (`bun scanner/index.ts --path <dir> | --db sqlite:<file> --out report.json [--baseline old.json] [--samples]`): deterministic detectors with checksums — Aadhaar (Verhoeff), PAN (holder-type letter), GSTIN (check char), IFSC, payment card (Luhn), IBAN (mod 97), Indian mobile, email, UPI ID (`name@handle`), ABHA number (14 digits pattern), voter ID (EPIC pattern), passport (Indian), date of birth near keywords, IP address; header lexicon for CSV/TSV/JSON/SQLite columns (name, address, salary, health/diagnosis, biometric, credential/password, location, device id). Text formats parsed; PDF/XLSX/archives recorded by metadata and flagged `not_parsed`. **Report never contains values**; `--samples` adds masked samples (last 4 chars) only. Report schema versioned and validated on import; reports with unmasked-looking samples are rejected.

**Screens.** Inventory (systems, people, vendors, with filters and "source" badges), import, discovery (import report → stats → "Cluster with AI" → clusters with suggested system + activity → Accept creates spine system (source `discovery`) and optionally a draft activity (spine) / Reject), scan diff ("new PII store found since baseline").

**AI tasks.** `discovery.clusterFindings` (aggregated findings only → clusters), `discovery.suggestFromStack` (software list → systems/vendors proposals).

**Hooks.** `gates` phase 2: at least one discovery source or confirmed inventory; every system has an owner. `workItems`: unreviewed clusters; systems without owner/country. `metrics`: systems count, unreviewed findings. `checks`: none.

**Acceptance tests.** Detectors: valid/invalid Aadhaar (Verhoeff), PAN, GSTIN, Luhn, IBAN; scanner on a fixture folder produces counts without values; import rejects unmasked samples; clustering mock produces clusters; accepting creates a system and emits `system.created`; CSV import reports duplicates.

---

## 5. `ropa` — the register of processing activities [3.1]

**Owns.** `ropa_versions(activity_id, version, snapshot JSON, note, created_by_label, at)`, `ropa_question_overrides(org_id, key, hidden, label)`, `ropa_custom_questions(org_id, key, section, text, type, options)`, `ropa_send_backs(activity_id, note, by, at, resolved_at)`; uses spine `processing_activities`, `activity_systems`, `activity_vendors`, `findings`, `signatures`, `links`, `tasks`.

**Questionnaire.** ~33 questions in 7 sections (identity & role; purpose & lawful basis; people & data; sources; recipients & systems; retention & deletion; security & automated decisions), each mapped to a spine column or `answers`. "I don't know" allowed (for controller/processor it holds the record to controller questions and blocks approval until confirmed). Per-org customisation (hide, reword, add).

**Workflow.** `draft → assigned (process-owner link created) → in_progress (owner opens) → submitted → flow_mapping → evaluation → approved → signed`, plus `needs_update` (send back with a **note that the owner sees**) and `reopen`. Approval blocked by: role unconfirmed; required answers missing; any module's `activityBlockers` (e.g. DPIA decision missing/stale, TIA unconcluded, unreviewed AI risks); open findings. Warnings from `activityWarnings`.

**Links.** HOD link (kind `hod`, subject = sub-department): sees the department's activities, allocates process owners (name, email, due date) → creates `process_owner` links sent by email; signs where signing authority. Process-owner link (kind `process_owner`, subject = activity): answers questionnaire with progress "X of Y answered", Submit disabled until complete, responds to findings, sees send-back note. Signer link (kind `signer`): sees summary, signs with statement ≥ 20 chars and **step-up code**. All via OTP-verified link sessions (core).

**Signing.** Core `sign()` over the canonical activity content (core fields + answers + system/vendor ids + flows summary). Status `signed_then_edited` shown when content changes after signing.

**AI tasks.** `ropa.proposeActivities` (from applicability answers, systems, discovery clusters → proposals with evidence, confidence tier certain/likely/ask), `ropa.draftAnswers` (from a pasted description; unanswerable fields left blank with notes), `ropa.suggestRole`, `ropa.reviewActivity`, `ropa.reviewRegister`, `ropa.summariseChanges` (between versions).

**Screens.** Register (grouped by department; filters by status; Propose activities; Export CSV; AI review register), activity page (tabs: answers, systems & vendors, flows summary (read from spine), evaluation (blockers/warnings from hooks, links to DPIA/TIA pages), findings, history/versions, signature), questionnaire customisation. External pages: `link:hod`, `link:process_owner`, `link:signer`.

**Hooks.** `gates` phase 2: every activity signed; no `signed_then_edited`. `workItems`: overdue process-owner links, records awaiting approval/signature, send-backs. `metrics`: activities, % signed. `exports`: register CSV (DRAFT markers), per-activity CSV. `checks`: "register freshness" — every activity reviewed in the last 12 months.

**Events.** Emits `activity.created|changed|submitted|approved|signed|reopened`.

**Acceptance tests.** Full lifecycle via links with OTP (outbox); Submit blocked until complete; send-back note visible on owner page; approval blocked by a test module's blocker and by an open finding; signing requires step-up; edit after signing → `signed_then_edited`; CSV export has DRAFT marker; proposals require acceptance; cross-org 404 also for link tokens of another org.

---

## 6. `flows` — data flows, transfers and TIAs [3.2, 3.3, 4.2]

**Owns.** `flows_assessments(flow_id, regime, outcome ('allowed'|'allowed_with_safeguards'|'tia_required'|'restricted'|'prohibited'), reasons JSON, computed_at, catalog_version)`, `flows_tias(org_id, flow_ids JSON, importer_label, dest_country, draft_md, origin, conclusion, concluded_by, concluded_at, review_due_at, stale)`. Uses spine `data_flows`.

**Rules (residency engine, pure).** Per flow, per regime engaged by the source country:
- EEA origin (GDPR Ch. V): destination EEA or full adequacy → allowed; partial adequacy (US — DPF only for certified importers) → safeguards **and** TIA unless importer DPF-certified (flag); none → Art. 46 tool (SCC/BCR) **and** TIA; mechanism `none` → restricted.
- UK origin: UK adequacy → allowed; else IDTA/UK Addendum + transfer risk assessment.
- India origin (DPDP s.16): allowed unless destination in the notified restricted list (none yet) → prohibited.
- Sectoral localisation (`localisation_rules` dataset, e.g. CERT-In logs, RBI payment data) keyed by data categories and org sectors → restricted/must store in India.
- Domestic flows → `intra_country`.
- Country never guessed: a flow without both countries cannot be saved.

**Screens.** Flows list with per-regime outcome table and badges; add/edit flow (source/destination pick from spine systems/vendors/entities); **graph view** (simple SVG layout: nodes by country/system, edges coloured by outcome); **transfer register** (exporter, importer, countries, categories, mechanism, TIA status, contract link field, review date; CSV export); TIA page ("Draft with AI" → Schrems II-structured draft; conclusion written by a person — "your words, not the model's"; review date; reuse one TIA for several flows to the same importer/country).

**AI tasks.** `flows.mapActivity` (activity + inventory → proposed flows; never guesses countries — proposals without countries must be completed by a person), `flows.draftTia` (uses the country-law notes in the `countries` dataset).

**Hooks.** `activityBlockers`: a flow of the activity with `tia_required` lacks a concluded TIA; a flow `restricted` with mechanism none. `activityWarnings`: no flows mapped. `gates` phase 2: every cross-border flow has a mechanism; every required TIA concluded. `workItems`: TIAs to conclude; TIA reviews due; restricted flows. `metrics`: cross-border flows, % with mechanism. `checks`: "transfer mechanisms in place". `exports`: transfer register CSV. `catalogImpact`: countries/localisation datasets changed → recompute outcomes, mark affected TIAs stale (e.g. DPF re-review).

**Events.** Consumes `catalog.released` (recompute), `flow.*`. Emits `flow.changed` via spine.

**Acceptance tests.** DE→IN with SCC → TIA required; DE→US non-DPF → TIA required; DE→CH → allowed; IN→US analytics → allowed under DPDP; IN→US logs with CERT-In rule → restricted; UK→IN → IDTA/Addendum required; flow without country rejected; blocker appears on the activity until TIA concluded; overlay changing a country's adequacy marks TIAs stale.

---

## 7. `dpia` — DPIA, AI systems and risk assessment [4.1]

**Owns.** `dpia_formulas(org_id, version, config JSON, created_by, active)`, `dpia_assessments(org_id, activity_id NULL, project_label NULL, formula_version, ticks JSON, suggested JSON, score, risk_level, decision ('not_required'|'recommended'|'required'), decline_reason, review_months, next_review_at, stale, assessed_by, assessed_at)`, `dpia_process(assessment_id, step_key, state ('todo'|'done'|'na'), note)`, `dpia_documents(assessment_id, sections JSON, origin, status, approved_by, dpo_advice, prior_consultation JSON)`, `dpia_ai_systems(org_id, name, vendor, purpose, model_type, training_data, users_in_eu, human_oversight, activity_ids JSON, ai_act_class, ai_act_reasons JSON, art22 JSON, sdf_algorithmic_check JSON, iso42001_impact JSON)`.

**Rules.** Default formula (from the prototype, editable via a **formula maker** with versions and a "Try it" preview): nothing ticked → score 1, no DPIA; one screening criterion → 2, recommended (organisation decides with a reason); two or more screening → 3, required, review every 18 months; any high-risk item → 5, required, review every 12 months; combination-only items count only with a screening criterion; weighted alternative method. Pre-tick from activity fields (`suggestedBy`). **Staleness:** a change to purpose, categories, subjects, volume, sources, automated decisions, transfers (event `activity.changed` with those fields, `flow.*`) marks the assessment stale. Declining a required DPIA needs a reason ≥ 40 chars. DPIA process checklist: 11 steps (describe, processors, consultation, DPO advice, necessity & proportionality, risk assessment, measures, record outcome incl. DPO disagreement, implement, consult the regulator if high residual risk, keep under review). **AI Act classification** from `ai_act_categories` (prohibited / Annex III high-risk / transparency / minimal) with reasons; Annex III obligations apply from 2027-12-02.

**Screens.** DPIA assessments list (score, decision, review date, stale badge; "Try the checklist" without saving); per-activity assessment (two checklists with pre-ticks + "record suggests" reasons + "Ask AI which apply"); DPIA process tracker; **DPIA document** (sections following the EDPB template structure: description, necessity & proportionality, risks to individuals, measures, residual risk, DPO advice, sign-off; "Draft with AI" per section; approve; printable HTML; core signature); formula maker; AI systems inventory with classification; risk suggestions → spine `risks` (proposed until accepted).

**AI tasks.** `dpia.suggestCriteria`, `dpia.draftSection`, `dpia.suggestRisks`, `dpia.classifyAiSystem` (explanation only — the rule decides the class).

**Hooks.** `activityBlockers`: no DPIA decision; stale assessment; required DPIA declined without reason; AI-proposed risks unreviewed (spine risks with status proposed for that activity). `activityWarnings`: DPIA process unfinished; older formula version; accepted risk ≥ 15. `gates` phase 2: every activity has a DPIA decision; required DPIAs documented. `workItems`: reviews due within 60 days/overdue; stale assessments. `metrics`: DPIA coverage %, required DPIAs, overdue reviews. `checks`: "DPIA reviews on time". `exports`: DPIA register CSV, DPIA documents (HTML).

**Acceptance tests.** Formula outcomes 1/2/3/5 and combination-only rule; changing activity purpose marks stale and blocks approval; decline reason length; new formula version flags old assessments; AI risks need accept/reject; AI system with credit-scoring purpose → Annex III high-risk; document approval + signature.

---

## 8. `vendors` — vendor privacy assessments and tiering [4.3]

**Owns.** `vendor_assessments(org_id, vendor_id, questionnaire_key, status ('draft'|'sent'|'in_progress'|'submitted'|'reviewed'), answers JSON, score, residual_risk, reviewed_by, reviewed_at, due_at, next_reassessment_at)`, `vendor_documents(org_id, vendor_id, file_id, kind ('soc2'|'iso_cert'|'dpa'|'privacy_policy'|'subprocessor_list'|'other'), valid_until, ai_review JSON, review_state)`, `vendor_subprocessors(org_id, vendor_id, name, country, purpose, first_seen, removed_at)`. Uses spine `vendors` (tier, dpa_status), `data_flows`, `activity_vendors`.

**Rules.** Tier: Tier 1 if special/sensitive or children's data, or volume > 100k, or access to production systems, or cross-border without adequacy; Tier 3 if no personal data; else Tier 2. Questionnaire by tier (`questionnaires` dataset). Reassessment cadence: Tier 1 yearly, Tier 2 every 2 years, Tier 3 every 3 years. Certificate expiry tracking.

**Vendor portal.** Link kind `vendor` (OTP to the vendor contact email): questionnaire with save & submit, document uploads (core files), reminders every 5 days until submitted (job), read-only view after submission.

**AI tasks.** `vendors.prefillFromTrustCentre` (public text supplied → suggested answers for the vendor to confirm), `vendors.reviewDocument` (SOC 2: scope, period, exceptions, user-entity controls; ISO cert: scope, validity; DPA: Art. 28(3) checklist, DPDP s.8 — returns findings for a person), `vendors.proposeResidualRisk`.

**Screens.** Vendor list with tier, DPA status, last assessment, next due; vendor page (data it touches via activities/flows, tier explanation, assessments, documents with AI review cards, sub-processors, decision: approve/remediate/offboard with reason); send questionnaire. External: `link:vendor`.

**Hooks.** `gates` phase 2: all Tier-1 vendors assessed. `workItems`: assessments overdue, documents expiring, unreviewed AI document reviews. `metrics`: % Tier-1 assessed, DPA coverage (signed DPAs / processors). `checks`: "every processor has a signed DPA" (uses spine `vendors.dpa_status`). `exports`: vendor register CSV.

**Acceptance tests.** Tier rules; vendor portal via link + OTP; reminder job sends every 5 days until submitted; AI document review stored as proposal; DPA coverage check fails when a processor lacks a DPA; cross-org 404 on vendor and link.

---

## 9. `policies` — policies and standards [5.1, 5.3]

**Owns.** `pol_policies(org_id, template_key, title, current_version, status, owner_person_id, review_due_at)`, `pol_versions(policy_id, version, body_md, origin, changes_summary, approved_by, approved_at, document_id)`, `pol_retention_schedule(org_id, rows JSON, status, approved_by)`, `pol_lia(org_id, activity_id, purpose_test, necessity_test, balancing_test, outcome, decided_by)`, `pol_lawful_basis_suggestions(org_id, activity_id, suggestion JSON, state)`.

**Features.** Policy library from `templates` dataset (global privacy policy with EU/UK and India addenda, data-protection standard, DSR procedure, breach procedure, retention standard, consent standard, children's-data standard, vendor management, international transfers, privacy by design, DPIA procedure, AI use, information classification). "Draft my policies": AI tailors the template placeholders from the org (register, RACI contacts, retention schedule, vendors) — only clauses relevant to live requirements; contradictions with evidence flagged. Versioning; approval (approve level); **publish** → spine `documents` (kind policy, requires_attestation) → emits `document.published`. Approving a policy marks the mapped controls' design evidence in gap (via event — gap may listen; not required). Annual review reminders. **Retention schedule** built from `retention_rules` dataset + activities (rows: data category/record type, period, trigger, legal basis, systems) — AI suggests, person approves; writes `retention_days`/`retention_period` back to activities only when approved. **Lawful basis suggestions** per activity (AI with reasoning; person accepts → updates spine fields). **LIA** template (GDPR only; UK recognised legitimate interests list noted). Children's-data standard with Rule 10 verifiable parental consent methods and Fourth Schedule exemptions.

**AI tasks.** `policies.tailorPolicy`, `policies.suggestRetention`, `policies.suggestLawfulBasis`, `policies.checkContradictions`.

**Hooks.** `gates` phase 3: core policies approved & published; retention schedule approved; every activity has a confirmed lawful basis. `workItems`: drafts awaiting approval, reviews due. `metrics`: policies published, reviews overdue. `checks`: "policies reviewed within 12 months". `exports`: policy pack (HTML), retention schedule CSV.

**Acceptance tests.** Draft → approve → publish creates a document with content hash and emits event; tailored draft contains org facts from spine (e.g. DPO contact) and leaves unknown placeholders flagged, not invented; retention suggestion requires approval before activities change; lawful-basis acceptance updates the activity and emits `activity.changed`.

---

## 10. `notices` — privacy notices [5.2]

**Owns.** `notice_notices(org_id, audience ('customers'|'app_users'|'patients'|'employees'|'applicants'|'vendors'|'website_visitors'), title, languages JSON, current_version, status, stale, stale_reason)`, `notice_versions(notice_id, version, language, body_md, source_snapshot JSON, origin, approved_by, approved_at, document_id, content_hash)`.

**Features.** Generate a notice as a **view of the register**: purposes, data categories, sources, recipients (vendors), transfers (flows), retention, lawful bases, rights (from `dsr_rules` for applicable laws), how to withdraw consent, how to complain (DPB / supervisory authority), DPO/grievance contacts (spine `org_contacts`), effective date. DPDP Rule 3 checks (standalone, itemised data and purposes, links to withdraw/exercise rights/complain); GDPR Arts 13–14 checklist (identity, DPO, purposes & bases, legitimate interests, recipients, transfers & safeguards, retention, rights, withdrawal, complaint, source, automated decisions). **Readability** score (simple sentence/word metrics). **Translations** into any `languages` item (22 Eighth Schedule languages) via AI → status `in_review` until a reviewer approves each language. **Publish** → spine `documents` (kind notice) and a hosted public page `/p/:orgSlug/notice/:audience?lang=xx` with version history. **Staleness:** `activity.changed`, `flow.*`, `vendor.*`, contacts change → notice marked stale with reason.

**AI tasks.** `notices.draftNotice` (from the source snapshot; plain language), `notices.translate` (target language; mock returns tagged copy), `notices.simplify`.

**Screens.** Notices list (audience, languages, status, stale badge), editor (generated draft, checklist results, readability, diff between versions), translation review per language, publish. External: `public:notice`.

**Hooks.** `gates` phase 3: a published notice for each audience that has activities; none stale. `workItems`: stale notices, translations awaiting review. `metrics`: notices published, stale. `checks`: "published notice matches the approved version" (hash of public page content vs approved). `exports`: notices (HTML). `catalogImpact`: dsr_rules/notification changes → regenerate suggestion.

**Acceptance tests.** Generated notice includes register facts and DPO contact; DPDP/GDPR checklist flags a missing item; publish creates a public page and a document; changing an activity marks the notice stale; translation requires approval; public page shows only the published version.

---

## 11. `contracts` — DPAs, SCCs, IDTA, intra-group [5.4]

**Owns.** `contracts_contracts(org_id, kind ('msa'|'dpa'|'scc'|'idta'|'uk_addendum'|'intra_group'|'other'), title, counterparty_vendor_id NULL, counterparty_entity_id NULL, file_id NULL, status ('draft'|'in_review'|'negotiating'|'signed'|'expired'|'terminated'), effective_date, expiry_date, renewal_notice_days, flow_ids JSON, scc_module, review JSON, signed_at)`, `contracts_playbook_overrides(org_id, clause_key, must_have, fallback)`.

**Features.** Contract register linked to vendors and flows; renewal reminders. **DPA/MSA review:** rule-based pre-check against `playbook_clauses` (signals present/missing) + AI review (`contracts.reviewContract`: per clause present/weak/missing with quote locations and suggested redline) — every result is a proposal for a person. **SCC/IDTA assembler:** module chosen by rules from the roles on the flow (`scc_modules` dataset: exporter controller→importer controller = C2C (Module 1), controller→processor = C2P (2), processor→processor = P2P (3), processor→controller = P2C (4)); Annex I (parties, description of transfer from the register: categories, subjects, purposes, frequency, retention), Annex II (technical & organisational measures from gap controls marked implemented), Annex III (sub-processors from vendors module tables if present, else free text) → generated document (markdown/HTML) → spine `documents` (kind contract). Intra-group data transfer agreement generated from entities + flows between them. **E-signature** via link kind `contract_signer` (OTP + step-up) using core signatures. Signing a DPA sets spine `vendors.dpa_status = 'signed'` and sets the flow `mechanism_ref`.

**AI tasks.** `contracts.reviewContract`, `contracts.suggestRedline`.

**Hooks.** `gates` phase 3: DPA signed with every processor (Tier 1 first); SCC/IDTA in place for every restricted transfer needing one. `workItems`: contracts in review, renewals due, processors without DPA. `metrics`: DPA coverage, contracts expiring in 90 days. `exports`: contract register CSV.

**Acceptance tests.** Module selection per role pair; Annex I contains register facts; rule pre-check flags a DPA lacking sub-processor clause; signing via link with step-up sets vendor DPA status signed; renewal reminder work item appears 30 days before notice date.

---

## 12. `rights` — data subject requests and grievances [6.1, 7.2-DSR]

**Owns.** `dsr_requests(org_id, ref, channel ('portal'|'email'|'phone'|'in_app'|'api'), request_type ('access'|'correction'|'erasure'|'withdraw_consent'|'grievance'|'nomination'|'portability'|'objection'|'restriction'|'complaint'), regime ('dpdp'|'gdpr'|'uk_gdpr'), requester_name, requester_email, requester_phone, relationship ('self'|'parent_guardian'|'nominee'|'agent'), verified_at, verification_method, status ('unverified'|'verified'|'in_progress'|'on_hold'|'awaiting_requester'|'completed'|'refused'|'closed_unverified'), received_at, due_at, clock_paused_at, paused_days, extension JSON, outcome, refusal_reason, response_md, response_origin, approved_by, closed_at)`, `dsr_tasks(request_id, system_id, connector_connection_id NULL, owner_person_id, status, result JSON, due_at)`, `dsr_downloads(request_id, file_id, link_id, downloaded_at)`, `dsr_complaints(org_id, ref, regime, received_at, acknowledged_at, due_ack_at, status, outcome)`.

**Public request portal** (`/p/:orgSlug/request`): choose request type (rights per applicable law from `dsr_rules`), name, email/phone used with the client; **OTP verification** to that contact (no account); for a child/ward the guardian path (relationship + statement; manual review); creates request with reference + status link (`/p/:orgSlug/request/status/:ref` requiring OTP again). Rate limited, honeypot field. Requests not verified within 7 days → `closed_unverified` (job).

**Clocks (engine).** GDPR/UK: one calendar month from receipt (verified), extension up to two months with reason; UK stop-the-clock while awaiting ID/clarification (pause/resume); DPDP: the org's published period (`settings.dsr_published_days`, ≤ 90). Due dates computed in org timezone; countdown component.

**Fulfilment.** Routing from the register: activities whose `subject_categories` include the requester's category (asked in the portal: customer/app user/employee/…) → their systems → one `dsr_task` per system (connector-backed systems run automatically via core connectors: find/export/correct/delete; others become tasks for system owners by email with deadline 14 days and reminders; unanswered → request `on_hold`, never silently closed). Results compiled → AI drafts the response (`rights.draftResponse`) → analyst reviews (redaction note) → approve → **secure download** (one-time link kind `dsr_download`, 7 days, OTP) → `completed` with "downloaded / not downloaded". Erasure checks legal holds/retention minimums (spine activities `retention_days`, DPDP 1-year log minimum) and records exemptions. Nomination (DPDP s.14) recorded. **UK complaints duty:** complaints logged, acknowledged within 30 days (work item + countdown).

**AI tasks.** `rights.classifyRequest` (free-text email → type/regime), `rights.draftResponse`, `rights.flagExemptions`.

**Hooks.** `gates` phase 4: portal live (published notice links to it); no overdue requests in the last 90 days. `workItems`: requests due within 7 days/overdue, tasks overdue, complaints to acknowledge. `metrics`: open requests, % on time (90 days), median days. `checks`: "test request through the portal works" (synthetic request via the app's own handler, verified through outbox, then deleted), "no overdue requests". `exports`: DSR log CSV.

**Acceptance tests.** Portal flow with OTP (no account); GDPR due date = +1 calendar month; UK pause/resume extends due date; DPDP uses published days; routing creates tasks for systems of matching activities; demo connector export works end to end; download link is one-time with OTP; unverified closes after 7 days (test clock); erasure blocked by a retention minimum creates an exemption note.

---

## 13. `incidents` — breaches, notifications, regulators, tabletop [6.2, 6.4]

**Owns.** `inc_incidents(org_id, ref, title, description, discovered_at, aware_at, reported_by, severity, is_cyber_incident, systems JSON, data_categories JSON, subject_jurisdictions JSON, approx_subjects, status ('open'|'contained'|'closed'), risk_assessment JSON, decided_by)`, `inc_clocks(incident_id, rule_key, recipient, due_at, follow_up_due_at, status ('pending'|'filed'|'not_required'), filed_at, filed_by, reference, decision_reason)`, `inc_drafts(incident_id, rule_key, language, body_md, origin, approved_by)`, `inc_timeline(incident_id, at, text, by)`, `inc_regulator_log(org_id, regulator, subject, direction, received_at, response_due_at, status, notes)`, `inc_tabletops(org_id, title, scenario JSON, scheduled_for, participants JSON, timings JSON, after_action_md, actions JSON)`, `inc_protocol(org_id, body_md, approved_by)`.

**Engine.** From `notification_rules` + incident facts: which notifications are required and their deadlines from `aware_at` (CERT-In 6 h for cyber incidents of Indian entities; DPDP Board without delay + detailed report 72 h and each affected Data Principal without delay — no risk threshold, effective 2027-05-13 (before that, show "DPDP not yet in force; SPDI/CERT-In apply"); GDPR supervisory authority 72 h unless unlikely to result in risk (person decides; record reason), individuals when high risk; UK same; sector rules flagged `verify`). **Scoping** from the inventory: affected systems → activities → data categories, subject categories, countries (from flows/entities) → affected jurisdictions → rules triggered. Pending Digital Omnibus not applied (dataset driven).

**Screens.** Incident intake (form; also email/webhook intake endpoint `POST /api/orgs/:orgId/incidents/intake` with an org API token — optional), incident page (clock board with countdowns and amber/red states, scope, risk assessment, drafts per recipient and language, filing log — who filed, when, reference; timeline), regulator correspondence register with response deadlines, protocol (template + approval), tabletop exercises (AI scenario from the org's real systems/vendors with timed injects; record timings; after-action report draft; actions → tasks).

**AI tasks.** `incidents.draftNotification` (per rule: required content list; DPDP Data Principal notice: nature, timing, consequences, mitigation, protective steps, contact), `incidents.generateTabletop`, `incidents.draftAfterAction`.

**Jobs.** Every minute: urgent notifications at 50 %, 80 % of each clock and when overdue (urgent, cannot be muted).

**Hooks.** `gates` phase 3: breach playbook/protocol approved; one tabletop held in the last 12 months. `workItems`: clocks pending, regulator responses due. `metrics`: incidents (90 days), % notifications on time, median hours to notify. `checks`: "tabletop in the last 12 months". `exports`: breach register CSV, incident report HTML.

**Acceptance tests.** Indian cyber incident affecting EU and Indian users after 2027-05-13 → CERT-In 6 h, DPB + 72 h follow-up, principals, GDPR SA 72 h; before 2027-05-13 → no DPDP clocks; filing a clock records reference and stops reminders; urgent notification at 80 %; tabletop scenario mentions an actual org system name.

---

## 14. `consent` — consent, cookies and preference centre [6.3, 7.1]

**Owns.** `consent_purposes(org_id, key, label, description, activity_id NULL, legal_basis, required ('necessary'|'optional'), status, version)`, `consent_banners(org_id, config JSON, version, status, mode ('listen'|'permissive'|'strict'), allowed_origins JSON)`, `consent_scans(org_id, url, scanned_at, cookies JSON, scripts JSON, iframes JSON, findings JSON)`, `consent_cookies(org_id, name, domain, category, provider, purpose, duration, first_seen, last_seen, source ('scan'|'manual'))`, `consent_ledger(org_id, seq, subject_ref, visitor_id, purposes JSON, action ('grant'|'withdraw'|'update'), notice_document_id, notice_version, channel ('web'|'app'|'assisted'|'api'|'consent_manager'), gpc, user_agent_hash, at, prev_hash, hash)`, `consent_webhooks(org_id, url, secret_ref, events JSON, active)`, `consent_cm_artefacts(org_id, artefact JSON, received_at, status)`.

**Features.** Purposes derived from activities with consent basis (AI proposes; person approves). **Cookie scanner:** injectable fetcher; fetch HTML of the site's pages, collect `Set-Cookie` headers, `<script src>`, `<iframe>`, known tracker hosts; classify cookies via `cookies` dataset (patterns) and AI for unknowns (proposal). **Banner:** per-org config (texts per language from notices, purposes, layout), **rollout modes listen → permissive → strict**, served as `/p/:orgSlug/consent.js` (vanilla JS, no deps, < 15 KB) that renders the banner/preference centre, blocks scripts marked `type="text/plain" data-category="analytics"` until consent, honours **GPC** (`navigator.globalPrivacyControl`) as opt-out where configured, posts decisions to `/api/p/:orgSlug/consent/record` (CORS limited to `allowed_origins`), stores a first-party visitor id cookie, supports reopen widget. **Consent ledger:** append-only, **hash-chained** (each row's `hash = sha256(prev_hash + canonical(row))`), verification endpoint for integrity; receipts (JSON receipt with hash) for the person; withdrawal as easy as giving; events `consent.recorded|withdrawn` and outbound **webhooks** (signed HMAC) to downstream systems. **App/server API** (`/api/orgs/:orgId/consent/...` with org API token) for mobile SDK and assisted consent (branch/call centre with OTP confirmation). **DPDP Consent Manager connector:** accept consent artefacts in a documented ISO/IEC TS 27560-style JSON (data principal ref, fiduciary, purposes, data items, notice version, validity, signature placeholder), validate, record to ledger with `channel='consent_manager'`; registry of CMs empty (none registered yet).

**Screens.** Purposes, scans & cookie inventory (categorise unknowns), banner designer with live preview and mode switch, install snippet, ledger explorer (search by subject ref, integrity status), webhooks, CM artefacts. Cookie notice: generate from cookie inventory → spine `documents` (kind cookie_notice).

**AI tasks.** `consent.proposePurposes`, `consent.classifyCookies`, `consent.draftBannerText`.

**Hooks.** `gates` phase 4: banner in strict mode on the main site; every consent-basis activity has a purpose; cookie notice published. `workItems`: uncategorised cookies, banner still in listen/permissive mode for > 30 days. `metrics`: opt-in rate, withdrawals (30 days), ledger integrity. `checks`: "ledger integrity verified", "no trackers before consent" (fetch the site HTML via injectable fetcher with no consent cookie and check known tracker scripts aren't loaded unblocked). `exports`: consent ledger CSV, cookie inventory CSV.

**Acceptance tests.** Ledger hash chain verifies and detects tampering; record endpoint enforces allowed origins (CORS) and rate limit; GPC flag stored; withdrawal emits event and enqueues webhook with valid HMAC; banner script served with correct content type and contains purposes; scanner classifies `_ga` as analytics from fixture HTML; CM artefact validated and recorded.

---

## 15. `retention` — retention, deletion and safeguards [7.2, 7.3]

**Owns.** `ret_rules(org_id, activity_id NULL, system_id, data_category, retention_days, trigger, action ('delete'|'anonymise'|'review'), legal_hold, approved_by, approved_at, status)`, `ret_runs(org_id, rule_id, run_at, mode ('dry_run'|'execute'), candidates, deleted, errors JSON, certificate_hash, approved_by)`, `ret_inactivity(org_id, subject_ref, last_activity_at, notice_due_at, notice_sent_at, erase_due_at, status)`, `ret_safeguards(org_id, control_key, status ('implemented'|'partial'|'missing'|'na'), evidence_file_ids JSON, attested_by, attested_at, auto_check JSON)`.

**Features.** Rules from the approved retention schedule (policies module writes activities' retention; this module reads spine activities `retention_days` + systems) with DPDP **one-year minimum** for personal data, traffic data and logs as a floor (rules below 365 days for logs rejected). **Runs:** dry-run lists candidates via connectors (`listRecordsOlderThan`); execute requires an approved rule and a person's approval per run; produces a **deletion certificate** (HTML + hash, stored as file). Backups/processors reminder tasks (per EDPB 2025 erasure findings). **DPDP Rule 8** (Third Schedule classes — org setting `third_schedule_class` e-commerce/gaming/social media and thresholds): track inactivity per subject (demo connector `last_activity_at`), send the **48-hour notice** before erasure at 3 years (job), then erase unless the person logs in/acts. **Safeguards (Rule 6, GDPR Art. 32):** checklist of Rule 6 items (encryption/obfuscation/masking/tokens, access control, access logs & monitoring, backups/continuity, 1-year log retention, processor contract clauses, technical & organisational measures) + CERT-In 180-day logs in India; evidence uploads and attestation; `auto_check` placeholders for future integrations (demo values via connector config).

**AI tasks.** `retention.recommendPets` (from discovery findings counts per system → which PET fits, e.g. tokenise Aadhaar), `retention.explainRun`.

**Hooks.** `gates` phase 4: approved rules for every system holding personal data; at least one executed run per rule in the last 12 months; safeguards attested. `workItems`: runs due, Rule 8 notices due, safeguards missing. `metrics`: records deleted (90 days), overdue rules. `checks`: "no data kept past retention" (dry-run count = 0 for active rules), "logs retained ≥ 1 year". `exports`: deletion certificates list, safeguards register.

**Acceptance tests.** Log rule under 365 days rejected; dry run finds demo records past cutoff; execute without approval refused; execute deletes demo records and produces a certificate with a hash; Rule 8: notice sent 48 h before erasure (test clock), erasure cancelled if activity recorded in between; safeguard attestation stored.

---

## 16. `pbd` — privacy by design in SDLC, procurement and change [7.4]

**Owns.** `pbd_screenings(org_id, kind ('feature'|'procurement'|'change'), source ('form'|'webhook'), external_ref, title, answers JSON, outcome ('no_impact'|'review'|'dpia_screening'|'vendor_assessment'), created_activity_id NULL, created_vendor_id NULL, status, reviewer, decided_at)`, `pbd_webhook_tokens(org_id, name, token_hash, kind, created_at)`, `pbd_code_findings(org_id, screening_id, kind, detail, file_path, line)`.

**Features.** Five-question **feature screen** (new personal data? new purpose? new vendor/SDK? AI/automated decisions? children/sensitive data?) via form or **webhook** (`POST /api/hooks/:orgSlug/pbd/:token` accepting a generic JSON shape and Jira/GitHub-like payloads mapped by a small adapter); any "yes" → creates a review task and, per answer, a draft activity change (spine activity with `status='draft'`, source note) and/or a DPIA screening request (work item for dpia) and/or a vendor (spine vendor `onboarding`). **Procurement intake:** purchase request form (vendor, data touched, countries) → vendor tier preview (same rules as vendors module, implemented locally) → "ready for PO approval" only when the vendor has a reviewed assessment and DPA (reads spine `vendors.dpa_status`). **Change management:** change ticket touching listed systems → emits a work item to reopen DPIA review for related activities. **Code findings intake:** CI posts findings (new PII fields, SDKs, PII in logs) → stored and shown on the screening.

**AI tasks.** `pbd.triageScreening` (summary + suggested outcome — the rule decides minimum outcome).

**Hooks.** `gates` phase 4: screening in use (≥ 1 in last 90 days or webhook connected). `workItems`: screenings awaiting review; procurement requests blocked. `metrics`: screenings (90 days), % with privacy review. `exports`: screening log CSV.

**Acceptance tests.** Webhook with valid token creates a screening; invalid token 401; a "new vendor" answer creates a spine vendor in onboarding; procurement request blocked until DPA signed; AI triage cannot lower the rule's minimum outcome.

---

## 17. `training` — employee portal, training, champions [8.1, 8.2]

**Owns.** `trn_modules(org_id, key, title, audience JSON, body_md, quiz JSON, origin, status, version)`, `trn_assignments(org_id, person_id, module_id, due_at, status ('assigned'|'completed'|'overdue'), score, completed_at, certificate_hash)`, `trn_attestations(org_id, person_id, document_id, version, attested_at)`, `trn_champions(org_id, department_id, person_id, since)`, `trn_workshops(org_id, title, scheduled_for, attendees JSON, notes)`.

**Employee portal** (`/e/:orgSlug`, core employee session via email code): "X of N tasks completed" — accept published policies needing attestation (spine `documents` with `requires_attestation`; re-attest on new version), complete assigned training (read module → quiz → pass mark 80 % → certificate), forms (raise a privacy concern → creates a task). No account.

**Features.** Module library (seed from `training_modules` dataset: all-staff basics, HR, marketing & consent, IT & security, procurement & vendors, leadership, support/DSR handling); **AI-generated modules from the client's own published policies and register** (`training.generateModule`, proposal until approved; Indian-language versions via translation task); assignment rules by department/title keywords/role; reminders and escalation to the person's manager after grace days; completion reports; champions per department; monthly champion digest email (work items of their department from all modules' `workItems`); workshops log.

**AI tasks.** `training.generateModule`, `training.translateModule`, `training.writeDigest`.

**Hooks.** `gates` phase 4: training completion ≥ target (org setting, default 90 %); a champion in every department; policies attested ≥ target. `workItems`: overdue assignments, departments without champion. `metrics`: completion %, attestation %. `exports`: training records CSV (audit evidence). Consumes `document.published` (policy) → create attestation tasks.

**Acceptance tests.** Employee sign-in by email code only for `is_employee` people of that org; attestation recorded per document version; new policy version re-opens attestation; quiz pass creates certificate; escalation email to manager after grace; generated module requires approval.

---

## 18. `assurance` — tests, audits, dashboards, certifications [9.1, 9.2, 9.5]

**Owns.** `asr_check_runs(org_id, module, check_id, status, detail, evidence JSON, ran_at)`, `asr_metric_snapshots(org_id, taken_at, metrics JSON)`, `asr_audits(org_id, title, scope JSON, period_start, period_end, auditor_user_ids JSON, status, pbc JSON)`, `asr_board_reports(org_id, period, metrics JSON, narrative_md, origin, approved_by, published_at)`, `asr_soa(org_id, framework_id, rows JSON, approved_by)`.

**Features.** **Privacy-native tests:** runs every module's `checks` on their frequency (scheduler) and on demand; results history; a failing check creates a task for the owner and a work item. **Board dashboard:** collects all modules' `metrics`, monthly snapshots (job), trends (sparklines in SVG), AI narrative (`assurance.writeBoardNarrative`, approve before publish), executive role can view. **Audit workspace:** create an audit with scope (frameworks/modules/period), PBC (prepared-by-client) list auto-built from controls and evidence links, auditor access window (auditor memberships active only during the audit period — implement by storing period and checking in this module's routes; document core request if a global guard change is needed), findings on any entity (spine `findings`). **Regulator-readiness pack:** one click → ZIP of every module's `exports` + index HTML, DRAFT markers. **Certification readiness:** ISO 27701:2025 (standalone PIMS; controller/processor control sets), ISO 27001, ISO 42001 — SoA generation from catalog frameworks + gap results with exclusions and justification.

**AI tasks.** `assurance.writeBoardNarrative`, `assurance.mockInspection` (questions a regulator would ask given gaps).

**Hooks.** Provides aggregation; own `gates` phase 5: all checks passing or with accepted exceptions; board report published in last 3 months. `workItems`: failing checks, audits in progress.

**Acceptance tests.** Runs a fake module's check on schedule; failing check creates a task; snapshot job stores metrics from two fake modules; regulator pack ZIP contains an index and every module export; auditor outside the audit period is refused on audit routes; SoA rows for ISO 27701 come from the catalog.

---

## 19. `regwatch` — regulatory watch and catalog releases [9.3]

**Owns.** `rw_sources(id, key, name, url, kind, jurisdiction, frameworks JSON, active, last_checked_at, last_hash)` (seeded from `regulatory_sources` dataset; firm-level, not tenant), `rw_items(id, source_id, url, title, fetched_at, content_hash, excerpt, diff JSON, status ('new'|'triaged'|'proposed'|'approved'|'rejected'|'ignored'))`, `rw_proposals(id, item_id, summary, relevance, jurisdictions JSON, changes JSON (CatalogChangeOp[]), origin, status, reviewed_by, reviewed_at, review_note)`, `rw_org_impacts(org_id, release_id, items JSON, status, acknowledged_by)`.

**Features (firm-level, `content_editor` role approves).** Fetcher with injectable `fetch` (fixtures in tests): checks sources on schedule (daily), stores content hash, detects change, extracts a text diff. **Triage:** AI summarises, tags jurisdiction/topic, rates relevance, proposes `CatalogChangeOp`s (e.g. upsert a country's adequacy, a new deadline, a requirement text change). **Review:** a content editor (a named privacy lawyer) accepts/edits/rejects each op — nothing reaches clients unreviewed. **Release:** accepted ops grouped into a catalog release (core `catalog_releases`/`catalog_changes`), published with notes → emits `catalog.released`. **Impact:** for each org, compute core `diff(org.catalog_version, new)` and call every module's `catalogImpact` → impact list ("3 requirements changed; 12 controls, 2 DPIAs and your customer notice are affected") → tasks; org managers **adopt** the new version explicitly (updates `orgs.catalog_version`).

**AI tasks.** `regwatch.triageItem`, `regwatch.proposeChanges`.

**Screens.** Firm-level: sources, inbox of changes, proposal review (diff of the catalog item), releases and changelog. Org-level: "Law updates" page with impacts and Adopt button.

**Hooks.** `gates` phase 5: org on the latest published catalog or reviewed impacts. `workItems`: unadopted releases with impacts.

**Acceptance tests.** Fixture source change creates an item; triage proposal needs content-editor approval (firm user without flag gets 403); publishing a release with a country adequacy change produces a new effective catalog and an impact list for an org with a flow to that country (via flows' catalogImpact when loaded; via a fake module in isolation); adopt updates the org version.

---

## 20. `firm` — managed-services console [9.4]

**Owns.** `firm_time_entries(firm_id, org_id, user_id, date, minutes, activity, note)`, `firm_client_settings(firm_id, org_id, service_level ('self_serve'|'managed'), primary_consultant_user_id, sla JSON)`.

**Features (firm users/admins).** Clients overview across the firm's orgs: readiness by phase (gates), key metrics, open work items count by severity, last activity; **work queue across clients** (all modules' `workItems`, filter by module/severity/consultant: DSR desk, vendor reassessments, DPIA refresh, TIAs, incidents); client switcher integration (client banner shows service level); assignments of consultants to clients (uses core memberships); time tracking per client and CSV export for billing; quick "open client" links.

**Hooks.** `metrics` (firm level, not per org) — none required.

**Acceptance tests.** Firm user sees only orgs they're granted (admin sees all orgs of the firm, not other firms'); queue aggregates work items from a fake module across two orgs; time entries CSV; a client staff user (non-firm) gets 403.

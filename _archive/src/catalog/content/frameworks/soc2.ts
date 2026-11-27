/**
 * SOC 2: AICPA 2017 Trust Services Criteria (TSC), with the revised points of focus (2022).
 *
 * The 2022 revision changed only the points of focus (supporting guidance); the criteria are as
 * issued in 2017. Structure:
 *  - Security, the common criteria CC1–CC9 (33): always in scope of a SOC 2 examination.
 *  - Availability A1 (3), Confidentiality C1 (2), Processing Integrity PI1 (5) and Privacy P1–P8
 *    (18): additional categories the organisation chooses to include.
 *
 * The additional categories carry no `conditions` yet. Until a scoping condition key exists in the
 * `condition_keys` dataset, they stay live whenever SOC 2 applies, and an assessor can exclude
 * them with a justification. See docs/core-requests/catalog-standards.md.
 *
 * Copyright: the criteria have no official short titles, so ours are descriptive. Every `text` is
 * our own plain-language paraphrase. Never paste AICPA wording into this file.
 */
import type { ControlDomainId, Framework, Requirement } from '../../../core/catalog/types';

const FRAMEWORK_ID = 'soc2';
const SOURCE_URL =
  'https://www.aicpa-cima.com/resources/download/2017-trust-services-criteria-with-revised-points-of-focus-2022';
const SOC_SUITE_URL = 'https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2';

/** Authoring shape: `toRequirement` adds the fields every entry shares. */
interface Entry {
  /** Criterion reference as printed: 'CC6.1', 'A1.2', 'C1.1', 'PI1.3', 'P4.2'. */
  ref: string;
  title: string;
  domain: ControlDomainId;
  severity: NonNullable<Requirement['severity']>;
  text: string;
  evidence: string[];
}

function toRequirement(entry: Entry): Requirement {
  return {
    id: `${FRAMEWORK_ID}.${entry.ref.toLowerCase()}`,
    frameworkId: FRAMEWORK_ID,
    ref: entry.ref,
    title: entry.title,
    text: entry.text,
    domain: entry.domain,
    appliesTo: ['organisation'],
    evidenceExamples: entry.evidence,
    severity: entry.severity,
    sourceUrl: SOURCE_URL,
  };
}

// ─── Security: common criteria CC1–CC9 ─────────────────────────────────────

const COMMON_CRITERIA: Entry[] = [
  // CC1 Control environment
  {
    ref: 'CC1.1',
    title: 'Commitment to integrity and ethical values',
    domain: 'governance',
    severity: 'high',
    text: 'Leadership sets the tone on integrity and ethics through a code of conduct. It checks that people follow the code and deals with breaches promptly.',
    evidence: ['Code of conduct with staff acknowledgements', 'Records of ethics breaches and actions taken'],
  },
  {
    ref: 'CC1.2',
    title: 'Board independence and oversight',
    domain: 'governance',
    severity: 'medium',
    text: 'A board or equivalent body, independent of day-to-day management, oversees how internal control is designed and how it performs.',
    evidence: ['Board or audit committee charter', 'Minutes showing oversight of security and controls'],
  },
  {
    ref: 'CC1.3',
    title: 'Structures, reporting lines and authorities',
    domain: 'governance',
    severity: 'medium',
    text: 'Define the organisation chart, the reporting lines and who holds which authority, with board oversight, so that responsibility for each control is clear.',
    evidence: ['Organisation chart', 'Delegation of authority matrix'],
  },
  {
    ref: 'CC1.4',
    title: 'Commitment to competence',
    domain: 'training',
    severity: 'medium',
    text: 'Hire, develop and keep capable people for the work, with defined skill requirements, training and succession plans.',
    evidence: [
      'Job descriptions with required skills',
      'Training plans and completion records',
      'Succession plans for key roles',
    ],
  },
  {
    ref: 'CC1.5',
    title: 'Accountability for internal control',
    domain: 'governance',
    severity: 'medium',
    text: 'Hold people to their control duties through performance goals, incentives and corrective action, and make sure pressures do not undermine those duties.',
    evidence: ['Performance reviews that include control duties', 'Disciplinary records for policy breaches'],
  },
  // CC2 Communication and information
  {
    ref: 'CC2.1',
    title: 'Relevant, quality information',
    domain: 'governance',
    severity: 'medium',
    text: 'Gather or produce reliable information, such as system inventories, logs and data-flow maps, that the people running controls can depend on.',
    evidence: ['System inventory and data-flow diagrams', 'Checks on the completeness of reports used in controls'],
  },
  {
    ref: 'CC2.2',
    title: 'Internal communication',
    domain: 'governance',
    severity: 'medium',
    text: 'Tell staff the objectives and their control responsibilities, and give them a channel, including an anonymous one, to raise concerns.',
    evidence: ['Policy communications and acknowledgements', 'Whistleblowing or ethics hotline'],
  },
  {
    ref: 'CC2.3',
    title: 'External communication',
    domain: 'governance',
    severity: 'medium',
    text: 'Keep customers, suppliers, regulators and others informed of matters that affect control, such as commitments, system changes and incidents, and give them a way to report problems.',
    evidence: ['Customer-facing system description and terms', 'External channel for security reports'],
  },
  // CC3 Risk assessment
  {
    ref: 'CC3.1',
    title: 'Specifying suitable objectives',
    domain: 'governance',
    severity: 'medium',
    text: 'State operational, reporting and compliance objectives clearly enough that the risks to them can be identified and assessed.',
    evidence: ['Documented service commitments and system requirements', 'Objectives approved by management'],
  },
  {
    ref: 'CC3.2',
    title: 'Risk identification and analysis',
    domain: 'governance',
    severity: 'high',
    text: 'Find the risks to objectives across the organisation, including those from vendors and technology. Analyse them and decide how to respond to each.',
    evidence: ['Annual risk assessment report', 'Risk register with treatment decisions'],
  },
  {
    ref: 'CC3.3',
    title: 'Fraud risk assessment',
    domain: 'governance',
    severity: 'medium',
    text: 'When assessing risk, think about how fraud could happen: the incentives, the opportunities, how people might justify it and the chance of management overriding controls.',
    evidence: ['Fraud risk assessment', 'List of anti-fraud controls'],
  },
  {
    ref: 'CC3.4',
    title: 'Identifying and assessing significant change',
    domain: 'governance',
    severity: 'medium',
    text: 'Spot and assess changes in the business, leadership, technology, vendors or regulation that could seriously affect internal control.',
    evidence: ['Risk reviews triggered by change', 'Regulatory change log'],
  },
  // CC4 Monitoring activities
  {
    ref: 'CC4.1',
    title: 'Ongoing and separate evaluations',
    domain: 'monitoring',
    severity: 'high',
    text: 'Check that controls exist and work, through continuous monitoring and through separate evaluations such as internal audits and penetration tests.',
    evidence: ['Control monitoring results', 'Internal audit and penetration test reports'],
  },
  {
    ref: 'CC4.2',
    title: 'Evaluating and communicating deficiencies',
    domain: 'monitoring',
    severity: 'medium',
    text: 'Assess control weaknesses and report them quickly to the people who must fix them, and to senior management and the board where needed.',
    evidence: ['Deficiency tracker with owners and dates', 'Deficiency reports to management and the board'],
  },
  // CC5 Control activities
  {
    ref: 'CC5.1',
    title: 'Selecting and developing control activities',
    domain: 'governance',
    severity: 'medium',
    text: 'Choose and build control activities that bring risks down to acceptable levels, using a mix of preventive and detective, manual and automated controls.',
    evidence: ['Risk and control matrix', 'Control design documentation'],
  },
  {
    ref: 'CC5.2',
    title: 'General controls over technology',
    domain: 'security',
    severity: 'medium',
    text: 'Put general controls over technology in place, covering infrastructure, security management and how systems are acquired, developed and maintained.',
    evidence: ['IT general controls inventory', 'IT control test results'],
  },
  {
    ref: 'CC5.3',
    title: 'Policies and procedures',
    domain: 'governance',
    severity: 'medium',
    text: 'Turn control expectations into written policies and the procedures that carry them out. Give each one an accountable owner and review it periodically.',
    evidence: ['Policy library with owners and review dates', 'Procedures supporting each key control'],
  },
  // CC6 Logical and physical access controls
  {
    ref: 'CC6.1',
    title: 'Logical access security measures',
    domain: 'security',
    severity: 'high',
    text: 'Protect information assets with logical access controls: an asset inventory, authentication, network segmentation, encryption and key management.',
    evidence: ['Access control architecture and settings', 'Encryption and key management standard'],
  },
  {
    ref: 'CC6.2',
    title: 'User registration and authorisation',
    domain: 'security',
    severity: 'high',
    text: 'Register and approve internal and external users before issuing credentials, and retire credentials as soon as they are no longer needed.',
    evidence: ['Access request and approval tickets', 'Leaver deprovisioning evidence'],
  },
  {
    ref: 'CC6.3',
    title: 'Role-based access and least privilege',
    domain: 'security',
    severity: 'high',
    text: 'Grant, change and remove access based on role, least privilege and separation of duties, and review it periodically.',
    evidence: ['Role-based access matrix', 'Periodic access review sign-offs'],
  },
  {
    ref: 'CC6.4',
    title: 'Physical access restrictions',
    domain: 'security',
    severity: 'medium',
    text: 'Allow only authorised people into offices, data centres, backup media stores and other sensitive locations.',
    evidence: ['Badge access lists and reviews', 'Data centre provider SOC reports'],
  },
  {
    ref: 'CC6.5',
    title: 'Secure disposal of assets',
    domain: 'security',
    severity: 'medium',
    text: 'Securely wipe or destroy the data on hardware and media before disposal, so that nothing can be recovered once controls over the asset end.',
    evidence: ['Media sanitisation procedure', 'Certificates of destruction'],
  },
  {
    ref: 'CC6.6',
    title: 'Protection against external threats',
    domain: 'security',
    severity: 'high',
    text: 'Defend the system boundary against outside threats with firewalls, secure remote access, multi-factor authentication and intrusion detection.',
    evidence: ['Firewall and WAF configuration', 'Remote access settings with MFA'],
  },
  {
    ref: 'CC6.7',
    title: 'Restricting data transmission and removal',
    domain: 'security',
    severity: 'high',
    text: 'Let only authorised users and processes move data or take it out, and protect data in transit with encryption, DLP and removable-media controls.',
    evidence: ['TLS configuration', 'DLP and removable media policy'],
  },
  {
    ref: 'CC6.8',
    title: 'Preventing malicious software',
    domain: 'security',
    severity: 'high',
    text: 'Prevent, detect and respond to unauthorised or malicious software with anti-malware, application allow-listing and controlled software installation.',
    evidence: ['Endpoint protection coverage report', 'Software installation restrictions'],
  },
  // CC7 System operations
  {
    ref: 'CC7.1',
    title: 'Detecting vulnerabilities and configuration changes',
    domain: 'monitoring',
    severity: 'high',
    text: 'Catch configuration changes that open up weaknesses, and newly found vulnerabilities, using baselines, scanning and monitoring.',
    evidence: ['Vulnerability scan reports', 'Configuration baseline and drift alerts'],
  },
  {
    ref: 'CC7.2',
    title: 'Monitoring for anomalies',
    domain: 'monitoring',
    severity: 'high',
    text: 'Watch systems and how they run for signs of attack, natural disaster or error, and analyse what you find.',
    evidence: ['SIEM alert rules and reviews', 'Monitoring runbooks'],
  },
  {
    ref: 'CC7.3',
    title: 'Evaluating security events',
    domain: 'breach',
    severity: 'high',
    text: 'Assess security events to decide whether they are incidents that threaten objectives, and escalate them if so.',
    evidence: ['Incident triage records', 'Incident classification criteria'],
  },
  {
    ref: 'CC7.4',
    title: 'Responding to security incidents',
    domain: 'breach',
    severity: 'high',
    text: 'Handle incidents through a defined response programme: contain, fix, communicate and meet notification duties.',
    evidence: ['Incident response plan', 'Incident tickets and post-mortems'],
  },
  {
    ref: 'CC7.5',
    title: 'Recovering from security incidents',
    domain: 'breach',
    severity: 'medium',
    text: 'Recover after incidents: restore systems and data, keep affected parties informed and put the lessons into practice.',
    evidence: ['Recovery records after incidents', 'Lessons-learned actions'],
  },
  // CC8 Change management
  {
    ref: 'CC8.1',
    title: 'Change management',
    domain: 'security',
    severity: 'high',
    text: 'Run every change to systems, code, data and procedures through a controlled process of request, review, testing, approval, deployment and rollback, including emergency fixes.',
    evidence: ['Change tickets with approvals and test evidence', 'Emergency change log'],
  },
  // CC9 Risk mitigation
  {
    ref: 'CC9.1',
    title: 'Mitigating business disruption risk',
    domain: 'security',
    severity: 'medium',
    text: 'Plan activities that soften the blow of a business disruption, such as continuity plans, backups and insurance.',
    evidence: ['Business continuity plan', 'Insurance coverage review'],
  },
  {
    ref: 'CC9.2',
    title: 'Vendor and business partner risk management',
    domain: 'vendors',
    severity: 'high',
    text: 'Assess and manage the risks that vendors and business partners bring, through due diligence, contract commitments, ongoing monitoring and orderly exit.',
    evidence: ['Vendor risk assessments', 'Reviewed vendor SOC reports', 'Vendor contracts with security terms'],
  },
];

// ─── Additional categories ────────────────────────────────────────────────

const AVAILABILITY: Entry[] = [
  {
    ref: 'A1.1',
    title: 'Capacity management',
    domain: 'security',
    severity: 'medium',
    text: 'Track how much processing capacity is used and plan for growth, so that availability commitments can be kept.',
    evidence: ['Capacity monitoring dashboards', 'Capacity planning reviews'],
  },
  {
    ref: 'A1.2',
    title: 'Environmental protection, backup and recovery infrastructure',
    domain: 'security',
    severity: 'high',
    text: 'Provide and maintain environmental protection, backups and recovery infrastructure, such as redundant power, replication and monitored backup jobs, to meet availability commitments.',
    evidence: ['Backup job reports', 'Environmental controls (often via provider reports)'],
  },
  {
    ref: 'A1.3',
    title: 'Recovery plan testing',
    domain: 'security',
    severity: 'medium',
    text: 'Test recovery plans regularly through restores, failovers and disaster-recovery exercises, and fix any shortcomings found.',
    evidence: ['DR test reports', 'Restore test logs'],
  },
];

const CONFIDENTIALITY: Entry[] = [
  {
    ref: 'C1.1',
    title: 'Identifying and protecting confidential information',
    domain: 'security',
    severity: 'high',
    text: 'Know which information is confidential and keep it protected from unauthorised access for as long as it is kept.',
    evidence: ['Data classification inventory', 'Access controls on confidential data stores'],
  },
  {
    ref: 'C1.2',
    title: 'Disposing of confidential information',
    domain: 'retention',
    severity: 'medium',
    text: 'Destroy confidential information securely when its retention period ends or when asked to, in line with commitments.',
    evidence: ['Disposal procedure', 'Deletion logs or certificates'],
  },
];

const PROCESSING_INTEGRITY: Entry[] = [
  {
    ref: 'PI1.1',
    title: 'Processing specifications and data definitions',
    domain: 'security',
    severity: 'medium',
    text: 'Define and share what the system processes, including data definitions, inputs and outputs, and product specifications, so that complete and accurate processing can be measured.',
    evidence: ['Data dictionaries and processing specifications', 'Customer-facing service specifications'],
  },
  {
    ref: 'PI1.2',
    title: 'System inputs',
    domain: 'security',
    severity: 'medium',
    text: 'Control inputs so that only complete, accurate and authorised data enters processing.',
    evidence: ['Input validation rules', 'Rejected-input logs'],
  },
  {
    ref: 'PI1.3',
    title: 'System processing',
    domain: 'security',
    severity: 'medium',
    text: 'Control processing so that it runs completely, accurately and on time, and catch and correct errors.',
    evidence: ['Job monitoring and reconciliations', 'Error handling procedures'],
  },
  {
    ref: 'PI1.4',
    title: 'System outputs',
    domain: 'security',
    severity: 'medium',
    text: 'Make sure outputs are complete, accurate and on time, and go only to the intended recipients.',
    evidence: ['Output reconciliations', 'Report distribution controls'],
  },
  {
    ref: 'PI1.5',
    title: 'Storage of inputs, in-process items and outputs',
    domain: 'security',
    severity: 'medium',
    text: 'Store inputs, work in progress and outputs completely and accurately for the required time, protected from unauthorised change.',
    evidence: ['Data integrity checks', 'Storage access controls'],
  },
];

const PRIVACY: Entry[] = [
  {
    ref: 'P1.1',
    title: 'Privacy notice',
    domain: 'transparency',
    severity: 'high',
    text: 'Tell data subjects in good time about your privacy practices, including purposes, uses, retention, sharing and their rights. Update the notice when practices change.',
    evidence: ['Published privacy notice with version history', 'Notice change log'],
  },
  {
    ref: 'P2.1',
    title: 'Choice and consent',
    domain: 'consent',
    severity: 'high',
    text: 'Explain the choices people have over their personal information and what follows from each. Obtain consent where it is required, and document when consent is treated as implied.',
    evidence: ['Consent capture records', 'Preference centre', 'Documented basis for implied consent'],
  },
  {
    ref: 'P3.1',
    title: 'Collection limited to privacy objectives',
    domain: 'lawful_basis',
    severity: 'high',
    text: 'Collect personal information only as needed for the stated privacy objectives, by fair and lawful means, including when it comes from third parties.',
    evidence: ['Data minimisation review', 'Agreements with third-party data sources'],
  },
  {
    ref: 'P3.2',
    title: 'Explicit consent for collection',
    domain: 'consent',
    severity: 'high',
    text: 'Where explicit consent is needed, explain why and what happens if it is refused, and get the consent before collecting the data.',
    evidence: ['Explicit consent flows for sensitive data', 'Consent records time-stamped before collection'],
  },
  {
    ref: 'P4.1',
    title: 'Use limited to identified purposes',
    domain: 'lawful_basis',
    severity: 'high',
    text: 'Use personal information only for the purposes set out in the notice and agreed by the data subject.',
    evidence: ['Purpose register mapped to systems', 'Review of secondary uses'],
  },
  {
    ref: 'P4.2',
    title: 'Retention of personal information',
    domain: 'retention',
    severity: 'high',
    text: 'Keep personal information only as long as its purposes need or the law requires.',
    evidence: ['Retention schedule', 'Retention settings in systems'],
  },
  {
    ref: 'P4.3',
    title: 'Secure disposal of personal information',
    domain: 'retention',
    severity: 'medium',
    text: 'Dispose of personal information securely once it is no longer needed, including copies held by vendors.',
    evidence: ['Disposal logs', 'Vendor deletion confirmations'],
  },
  {
    ref: 'P5.1',
    title: 'Data subject access',
    domain: 'rights',
    severity: 'high',
    text: 'Let identified and authenticated data subjects see their personal information and get a copy on request. Explain any refusal.',
    evidence: ['Access request procedure', 'Request log with response times'],
  },
  {
    ref: 'P5.2',
    title: 'Correction and amendment',
    domain: 'rights',
    severity: 'medium',
    text: 'Correct or annotate personal information when data subjects show it is wrong, pass the correction on to third parties where needed, and explain any refusal.',
    evidence: ['Correction request records', 'Notices of corrections sent to recipients'],
  },
  {
    ref: 'P6.1',
    title: 'Disclosure to third parties with consent',
    domain: 'consent',
    severity: 'high',
    text: 'Share personal information with third parties only for the purposes in the notice and with the data subject’s consent.',
    evidence: ['Third-party disclosure register', 'Consent records covering disclosures'],
  },
  {
    ref: 'P6.2',
    title: 'Record of authorised disclosures',
    domain: 'records',
    severity: 'medium',
    text: 'Keep a complete, accurate and timely record of each authorised disclosure of personal information.',
    evidence: ['Disclosure log', 'Data sharing agreements'],
  },
  {
    ref: 'P6.3',
    title: 'Record of unauthorised disclosures',
    domain: 'breach',
    severity: 'high',
    text: 'Keep a record of every detected or reported unauthorised disclosure, including breaches.',
    evidence: ['Breach register', 'Incident records involving personal data'],
  },
  {
    ref: 'P6.4',
    title: 'Privacy commitments from third parties',
    domain: 'vendors',
    severity: 'high',
    text: 'Get privacy commitments from vendors and other third parties that receive personal information, and check periodically that they keep them.',
    evidence: ['DPAs and privacy clauses', 'Vendor privacy assessments'],
  },
  {
    ref: 'P6.5',
    title: 'Breach notice commitments from third parties',
    domain: 'vendors',
    severity: 'high',
    text: 'Require vendors and other third parties to tell you about actual or suspected unauthorised disclosures, and act on what they report.',
    evidence: ['Breach notice clauses in vendor contracts', 'Vendor incident notices received'],
  },
  {
    ref: 'P6.6',
    title: 'Breach notification to affected parties',
    domain: 'breach',
    severity: 'high',
    text: 'Notify affected data subjects, regulators and others of breaches and incidents as your commitments and the law require.',
    evidence: ['Breach notification procedure with legal deadlines', 'Notification records'],
  },
  {
    ref: 'P6.7',
    title: 'Accounting of personal information and disclosures',
    domain: 'rights',
    severity: 'medium',
    text: 'On request, tell data subjects what personal information is held about them and who it has been shared with.',
    evidence: ['Disclosure accounting reports', 'Request records'],
  },
  {
    ref: 'P7.1',
    title: 'Quality of personal information',
    domain: 'dpia',
    severity: 'medium',
    text: 'Keep personal information accurate, current, complete and relevant to its purposes.',
    evidence: ['Data quality checks', 'Self-service profile updates'],
  },
  {
    ref: 'P8.1',
    title: 'Inquiries, complaints and disputes',
    domain: 'rights',
    severity: 'high',
    text: 'Offer a channel for privacy questions, complaints and disputes, resolve them and tell people the outcome. Check privacy compliance periodically and fix gaps quickly.',
    evidence: ['Complaints register with resolution times', 'Periodic privacy compliance reviews'],
  },
];

export const soc2: Framework = {
  id: FRAMEWORK_ID,
  name: 'SOC 2 — AICPA Trust Services Criteria',
  shortName: 'SOC 2',
  kind: 'standard',
  jurisdiction: 'GLOBAL',
  version: '2017 Trust Services Criteria (revised points of focus, 2022)',
  description:
    'Attestation report in which an independent CPA firm examines a service organisation’s controls against the AICPA Trust Services Criteria. Customers often require it. Security (common criteria CC1–CC9) is always in scope. Availability (A1), Confidentiality (C1), Processing Integrity (PI1) and Privacy (P1–P8) are added by choice. A Type I report covers design at a point in time; a Type II report also tests operating effectiveness over a period.',
  sourceUrls: [SOURCE_URL, SOC_SUITE_URL],
  lastVerified: '2026-10-20',
  primary: false,
  requirements: [
    ...COMMON_CRITERIA,
    ...AVAILABILITY,
    ...CONFIDENTIALITY,
    ...PROCESSING_INTEGRITY,
    ...PRIVACY,
  ].map(toRequirement),
};

export default soc2;

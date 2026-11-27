/**
 * ISO/IEC 42001:2023: artificial intelligence management systems (AIMS).
 *
 * Clauses 4–10 follow the harmonized management-system structure, adding AI risk assessment,
 * AI risk treatment and AI system impact assessment (6.1.2–6.1.4, performed under 8.2–8.4).
 * Annex A lists 38 reference controls under nine objectives (A.2–A.10). They are selected through
 * AI risk treatment and justified in a Statement of Applicability. Annex B gives implementation
 * guidance and is not reproduced here.
 *
 * Copyright: titles are the commonly cited short titles. Every `text` is our own plain-language
 * paraphrase. Never paste ISO/IEC wording into this file.
 */
import type { ControlDomainId, Framework, Requirement } from '../../../core/catalog/types';

const FRAMEWORK_ID = 'iso42001';
const SOURCE_URL = 'https://www.iso.org/standard/42001';

/** Authoring shape: `toRequirement` adds the fields every entry shares. */
interface Entry {
  /** As printed in the standard: '6.1.4' for clauses, 'A.6.2.4' for Annex A controls. */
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

// ─── Clauses 4–10: the AI management system ────────────────────────────────

const CLAUSES: Entry[] = [
  {
    ref: '4.1',
    title: 'Understanding the organization and its context',
    domain: 'governance',
    severity: 'medium',
    text: 'Identify the internal and external issues that matter for AI, such as laws, values, competition and the intended purpose of the AI systems. Decide which AI roles the organisation plays, for example developer, provider, user or partner.',
    evidence: ['AI context analysis', 'Recorded AI roles per system'],
  },
  {
    ref: '4.2',
    title: 'Understanding the needs and expectations of interested parties',
    domain: 'governance',
    severity: 'medium',
    text: 'Identify who has a stake in the organisation’s AI, such as customers, affected people, regulators and partners. Record which of their requirements the AI management system will address.',
    evidence: ['Interested-parties register for AI', 'Applicable AI laws and commitments (e.g. EU AI Act)'],
  },
  {
    ref: '4.3',
    title: 'Determining the scope of the AI management system',
    domain: 'governance',
    severity: 'high',
    text: 'Document which AI systems, activities, sites and roles the AI management system covers, and where its boundaries are.',
    evidence: ['Approved AIMS scope statement', 'Inventory of in-scope AI systems'],
  },
  {
    ref: '4.4',
    title: 'AI management system',
    domain: 'governance',
    severity: 'medium',
    text: 'Set up and run the AI management system with the processes it needs and the links between them, and keep improving it.',
    evidence: ['AIMS process map', 'Process owners'],
  },
  {
    ref: '5.1',
    title: 'Leadership and commitment',
    domain: 'governance',
    severity: 'high',
    text: 'Top management leads responsible AI. They set the AI policy and objectives in line with strategy, build AIMS requirements into processes, provide resources and promote the system.',
    evidence: ['Management approval of the AIMS', 'Leadership communications on responsible AI'],
  },
  {
    ref: '5.2',
    title: 'AI policy',
    domain: 'governance',
    severity: 'high',
    text: 'Approve an AI policy that suits the organisation’s purpose and frames its AI objectives. It should commit to meeting applicable requirements and to continual improvement. Communicate it and make it available.',
    evidence: ['Approved AI policy', 'Publication and acknowledgement records'],
  },
  {
    ref: '5.3',
    title: 'Roles, responsibilities and authorities',
    domain: 'governance',
    severity: 'high',
    text: 'Assign responsibility and authority for the AI management system and for reporting its performance to top management, and make the arrangement known.',
    evidence: ['AIMS roles and RACI', 'Appointment of the AIMS owner'],
  },
  {
    ref: '6.1.1',
    title: 'Actions to address risks and opportunities (general)',
    domain: 'governance',
    severity: 'medium',
    text: 'Plan how to deal with the risks and opportunities that affect the AI management system. Set AI risk criteria that separate acceptable risks from unacceptable ones.',
    evidence: ['AI risk criteria', 'Risks and opportunities action plan'],
  },
  {
    ref: '6.1.2',
    title: 'AI risk assessment',
    domain: 'ai',
    severity: 'high',
    text: 'Define a repeatable way to find the risks AI systems pose to the organisation’s objectives. Analyse how likely they are and what they could mean for the organisation, individuals and society, then rank them.',
    evidence: ['AI risk assessment method', 'AI risk register'],
  },
  {
    ref: '6.1.3',
    title: 'AI risk treatment',
    domain: 'ai',
    severity: 'high',
    text: 'Choose how to treat each AI risk and the controls that requires, and cross-check them against Annex A. Record the result in a Statement of Applicability with reasons for each inclusion and exclusion. Get the treatment plan and remaining risks approved.',
    evidence: ['Statement of Applicability', 'AI risk treatment plan with approvals'],
  },
  {
    ref: '6.1.4',
    title: 'AI system impact assessment',
    domain: 'ai',
    severity: 'high',
    text: 'Define how to assess what an AI system could mean for individuals, groups and society, covering its intended use and foreseeable misuse. Feed the results into risk assessment.',
    evidence: ['AI impact assessment procedure', 'Assessment template'],
  },
  {
    ref: '6.2',
    title: 'AI objectives and planning to achieve them',
    domain: 'governance',
    severity: 'medium',
    text: 'Set measurable AI objectives that follow from the AI policy. Plan the work, owners, resources, deadlines and how results will be judged.',
    evidence: ['AI objectives with targets', 'Progress reports'],
  },
  {
    ref: '6.3',
    title: 'Planning of changes',
    domain: 'governance',
    severity: 'medium',
    text: 'Plan changes to the AI management system before making them, so that their effects are understood.',
    evidence: ['AIMS change log', 'Change impact notes'],
  },
  {
    ref: '7.1',
    title: 'Resources',
    domain: 'governance',
    severity: 'medium',
    text: 'Provide the people, data, tools and computing needed to set up and run the AI management system.',
    evidence: ['AIMS budget and staffing', 'Resource plans for AI systems'],
  },
  {
    ref: '7.2',
    title: 'Competence',
    domain: 'training',
    severity: 'medium',
    text: 'Make sure the people whose work affects AI performance and risk, such as data scientists, model owners and reviewers, are competent. Close gaps and keep evidence.',
    evidence: ['Competence matrix for AI roles', 'Training records'],
  },
  {
    ref: '7.3',
    title: 'Awareness',
    domain: 'training',
    severity: 'medium',
    text: 'Make sure staff know the AI policy, how their work contributes to responsible AI, and what follows if AIMS requirements are ignored.',
    evidence: ['AI awareness sessions', 'Policy acknowledgements'],
  },
  {
    ref: '7.4',
    title: 'Communication',
    domain: 'governance',
    severity: 'low',
    text: 'Plan internal and external communications about the AI management system: the topics, timing, audience and channel.',
    evidence: ['AIMS communication plan', 'Examples of communications'],
  },
  {
    ref: '7.5',
    title: 'Documented information',
    domain: 'governance',
    severity: 'medium',
    text: 'Keep and control the documents and records the AI management system needs, with versioning, approval, protection and retention.',
    evidence: ['Document control procedure', 'AIMS document register'],
  },
  {
    ref: '8.1',
    title: 'Operational planning and control',
    domain: 'governance',
    severity: 'medium',
    text: 'Plan and control the processes that meet AIMS requirements, including the controls chosen in risk treatment and any AI components or services bought in from outside.',
    evidence: ['Operating procedures for AI systems', 'Controls over third-party AI components'],
  },
  {
    ref: '8.2',
    title: 'Performing AI risk assessments',
    domain: 'ai',
    severity: 'high',
    text: 'Repeat AI risk assessments on a set schedule and whenever significant changes are planned or happen. Keep the results.',
    evidence: ['Dated AI risk assessments', 'Reassessments after model or use changes'],
  },
  {
    ref: '8.3',
    title: 'Implementing AI risk treatment',
    domain: 'ai',
    severity: 'high',
    text: 'Carry out the AI risk treatment plan and check that it works. Reassess when new risks appear, and keep records.',
    evidence: ['Treatment plan tracker', 'Control effectiveness checks'],
  },
  {
    ref: '8.4',
    title: 'Performing AI system impact assessments',
    domain: 'ai',
    severity: 'high',
    text: 'Carry out AI system impact assessments on a set schedule and when significant changes occur, and keep the results.',
    evidence: ['Completed impact assessments', 'Review dates per AI system'],
  },
  {
    ref: '9.1',
    title: 'Monitoring, measurement, analysis and evaluation',
    domain: 'monitoring',
    severity: 'medium',
    text: 'Decide what to monitor about the AI management system and its AI systems, and how and when. Evaluate how well they perform.',
    evidence: ['AIMS metrics', 'Performance evaluation reports'],
  },
  {
    ref: '9.2',
    title: 'Internal audit',
    domain: 'monitoring',
    severity: 'high',
    text: 'Audit the AI management system on a schedule against the organisation’s requirements and ISO/IEC 42001. Use an objective programme and report the results to management.',
    evidence: ['Internal audit programme', 'AIMS audit reports'],
  },
  {
    ref: '9.3',
    title: 'Management review',
    domain: 'monitoring',
    severity: 'high',
    text: 'Top management regularly reviews the AI management system, including performance, risks, incidents, stakeholder feedback and audit results, and decides on improvements.',
    evidence: ['Management review minutes', 'Decisions and actions log'],
  },
  {
    ref: '10.1',
    title: 'Continual improvement',
    domain: 'governance',
    severity: 'medium',
    text: 'Use monitoring, audits and incidents to make the AI management system work better over time.',
    evidence: ['Improvement register', 'Trends in AIMS metrics'],
  },
  {
    ref: '10.2',
    title: 'Nonconformity and corrective action',
    domain: 'monitoring',
    severity: 'high',
    text: 'When a requirement is not met, fix it, find the root cause, prevent it from happening again and check that the fix worked. Keep records.',
    evidence: ['Corrective action log', 'Root-cause analyses'],
  },
];

// ─── Annex A: 38 reference controls ────────────────────────────────────────

const ANNEX_A: Entry[] = [
  // A.2 Policies related to AI
  {
    ref: 'A.2.2',
    title: 'AI policy',
    domain: 'governance',
    severity: 'high',
    text: 'Document a management-approved policy that governs how the organisation develops, provides or uses AI systems.',
    evidence: ['Approved AI policy', 'Policy communication records'],
  },
  {
    ref: 'A.2.3',
    title: 'Alignment with other organizational policies',
    domain: 'governance',
    severity: 'medium',
    text: 'Check how AI affects existing policies, such as privacy, security, HR, procurement and quality, and align them with the AI policy.',
    evidence: ['Policy alignment review', 'Updated related policies'],
  },
  {
    ref: 'A.2.4',
    title: 'Review of the AI policy',
    domain: 'governance',
    severity: 'medium',
    text: 'Review the AI policy on a schedule and whenever technology, law or the business changes, and update it if needed.',
    evidence: ['Policy review log', 'Policy version history'],
  },
  // A.3 Internal organization
  {
    ref: 'A.3.2',
    title: 'AI roles and responsibilities',
    domain: 'governance',
    severity: 'high',
    text: 'Name who is accountable for each AI system and activity, such as owners, developers, reviewers and human overseers, and record their duties.',
    evidence: ['AI RACI', 'AI system owner register'],
  },
  {
    ref: 'A.3.3',
    title: 'Reporting of concerns',
    domain: 'governance',
    severity: 'medium',
    text: 'Give people a confidential channel, with protection from retaliation, to raise concerns about the organisation’s AI systems at any stage.',
    evidence: ['Concern reporting channel', 'Log of concerns and responses'],
  },
  // A.4 Resources for AI systems
  {
    ref: 'A.4.2',
    title: 'Resource documentation',
    domain: 'ai',
    severity: 'medium',
    text: 'Document what each AI system relies on at each stage of its life cycle: data, tools, computing and people.',
    evidence: ['AI system resource inventory', 'System cards listing dependencies'],
  },
  {
    ref: 'A.4.3',
    title: 'Data resources',
    domain: 'ai',
    severity: 'medium',
    text: 'Record the datasets each AI system uses: their sources, provenance, categories (including any personal data), quality and intended use.',
    evidence: ['Dataset register or datasheets', 'Personal-data flags per dataset'],
  },
  {
    ref: 'A.4.4',
    title: 'Tooling resources',
    domain: 'ai',
    severity: 'low',
    text: 'Record the tools behind each AI system, such as frameworks, libraries, model platforms and evaluation tools.',
    evidence: ['Tooling inventory', 'Approved ML tooling list'],
  },
  {
    ref: 'A.4.5',
    title: 'System and computing resources',
    domain: 'ai',
    severity: 'low',
    text: 'Record the computing and infrastructure each AI system runs on, including cloud services, hardware and hosting location, and any limits they impose.',
    evidence: ['AI infrastructure inventory', 'Hosting region records'],
  },
  {
    ref: 'A.4.6',
    title: 'Human resources',
    domain: 'ai',
    severity: 'medium',
    text: 'Record the people and skills each AI system needs across its life, from development and review to operation, oversight and retirement. Plan for any gaps.',
    evidence: ['Skills matrix for AI roles', 'Staffing plan per AI system'],
  },
  // A.5 Assessing impacts of AI systems
  {
    ref: 'A.5.2',
    title: 'AI system impact assessment process',
    domain: 'ai',
    severity: 'high',
    text: 'Set up a defined method for judging how an AI system could affect people and society over its life. Say what triggers an assessment and who signs it off.',
    evidence: ['AI impact assessment procedure', 'Assessment triggers and thresholds'],
  },
  {
    ref: 'A.5.3',
    title: 'Documentation of AI system impact assessments',
    domain: 'ai',
    severity: 'medium',
    text: 'Keep the results of each AI impact assessment for a defined period and make them available to those who need them.',
    evidence: ['Completed impact assessments', 'Retention rule for assessments'],
  },
  {
    ref: 'A.5.4',
    title: 'Assessing AI system impact on individuals or groups of individuals',
    domain: 'ai',
    severity: 'high',
    text: 'Assess how the AI system could affect the people who use it or are affected by it, including fairness, discrimination, privacy, safety and autonomy.',
    evidence: ['Individual-impact section of assessments', 'Bias and fairness test results'],
  },
  {
    ref: 'A.5.5',
    title: 'Assessing societal impacts of AI systems',
    domain: 'ai',
    severity: 'medium',
    text: 'Consider and document wider effects on society, such as on the environment, the economy, public discourse or democratic processes.',
    evidence: ['Societal-impact section of assessments', 'Recorded mitigation decisions'],
  },
  // A.6 AI system life cycle
  {
    ref: 'A.6.1.2',
    title: 'Objectives for responsible development of AI system',
    domain: 'ai',
    severity: 'medium',
    text: 'Set responsible-AI objectives for development work, such as fairness, transparency, robustness and privacy, and build measures to meet them into the life cycle.',
    evidence: ['Responsible AI objectives', 'Development checklists that apply them'],
  },
  {
    ref: 'A.6.1.3',
    title: 'Processes for responsible AI system design and development',
    domain: 'ai',
    severity: 'medium',
    text: 'Document how AI systems are designed and built responsibly: the stages, review gates, testing, approvals and how human oversight is designed in.',
    evidence: ['AI development procedure', 'Stage-gate approval records'],
  },
  {
    ref: 'A.6.2.2',
    title: 'AI system requirements and specification',
    domain: 'ai',
    severity: 'medium',
    text: 'Write down the requirements for each new or materially changed AI system, including its legal, ethical and performance criteria.',
    evidence: ['AI requirements specification', 'Acceptance criteria'],
  },
  {
    ref: 'A.6.2.3',
    title: 'Documentation of AI system design and development',
    domain: 'ai',
    severity: 'medium',
    text: 'Keep design records for each AI system: architecture, model choice, training approach, the data used and the trade-offs made.',
    evidence: ['Design documents or model cards', 'Architecture decision records'],
  },
  {
    ref: 'A.6.2.4',
    title: 'AI system verification and validation',
    domain: 'ai',
    severity: 'high',
    text: 'Define tests and acceptance criteria for accuracy, robustness, bias and safety. Verify and validate the AI system against them before release.',
    evidence: ['Test plans and evaluation results', 'Validation sign-off'],
  },
  {
    ref: 'A.6.2.5',
    title: 'AI system deployment',
    domain: 'ai',
    severity: 'medium',
    text: 'Plan each deployment and confirm before go-live that the agreed requirements are met.',
    evidence: ['Deployment plan', 'Go-live checklist'],
  },
  {
    ref: 'A.6.2.6',
    title: 'AI system operation and monitoring',
    domain: 'ai',
    severity: 'high',
    text: 'Run AI systems with defined monitoring of performance, drift and errors, and with processes for repairs, updates and user support.',
    evidence: ['Model monitoring dashboards', 'Update and incident logs'],
  },
  {
    ref: 'A.6.2.7',
    title: 'AI system technical documentation',
    domain: 'ai',
    severity: 'medium',
    text: 'Prepare technical documentation suited to each audience, such as users, partners and regulators, and provide it in a usable form.',
    evidence: ['Technical documentation pack', 'EU AI Act-style documentation where relevant'],
  },
  {
    ref: 'A.6.2.8',
    title: 'AI system recording of event logs',
    domain: 'monitoring',
    severity: 'medium',
    text: 'Turn on event logging for AI systems, at least while they are in use, so that outputs and decisions can be traced and investigated.',
    evidence: ['Logging configuration for AI systems', 'Sample decision trace'],
  },
  // A.7 Data for AI systems
  {
    ref: 'A.7.2',
    title: 'Data for development and enhancement of AI system',
    domain: 'ai',
    severity: 'medium',
    text: 'Manage the data used to build and improve AI systems: how it is selected, its privacy and security, and its documentation.',
    evidence: ['AI data management procedure', 'Data use approvals'],
  },
  {
    ref: 'A.7.3',
    title: 'Acquisition of data',
    domain: 'ai',
    severity: 'medium',
    text: 'Record where AI data comes from and how it was obtained, including licences, consent or another lawful basis, and the selection criteria used.',
    evidence: ['Data acquisition records', 'Licences and lawful-basis notes'],
  },
  {
    ref: 'A.7.4',
    title: 'Quality of data for AI systems',
    domain: 'ai',
    severity: 'high',
    text: 'Set data-quality requirements, such as accuracy, completeness, representativeness and freedom from bias, and check data against them before and during use.',
    evidence: ['Data quality requirements', 'Data quality reports'],
  },
  {
    ref: 'A.7.5',
    title: 'Data provenance',
    domain: 'ai',
    severity: 'medium',
    text: 'Track where AI data came from and what happened to it over time: its sources, transformations and versions.',
    evidence: ['Data lineage records', 'Dataset version history'],
  },
  {
    ref: 'A.7.6',
    title: 'Data preparation',
    domain: 'ai',
    severity: 'medium',
    text: 'Document how data is cleaned, labelled, transformed or augmented for AI, and the criteria for choosing those methods.',
    evidence: ['Data preparation pipeline documentation', 'Labelling guidelines'],
  },
  // A.8 Information for interested parties of AI systems
  {
    ref: 'A.8.2',
    title: 'System documentation and information for users',
    domain: 'transparency',
    severity: 'medium',
    text: 'Tell users what they need to know about the AI system: what it can and cannot do, how to use it and how to interpret its outputs.',
    evidence: ['User guides and AI disclosures', 'In-product AI notices'],
  },
  {
    ref: 'A.8.3',
    title: 'External reporting',
    domain: 'transparency',
    severity: 'medium',
    text: 'Give outside parties a way to report harmful or unexpected effects of the AI system, and act on the reports.',
    evidence: ['Public feedback or reporting channel', 'Report handling log'],
  },
  {
    ref: 'A.8.4',
    title: 'Communication of incidents',
    domain: 'breach',
    severity: 'high',
    text: 'Plan how AI incidents will be communicated to users and, where required, to authorities.',
    evidence: ['AI incident communication plan', 'Incident notices sent'],
  },
  {
    ref: 'A.8.5',
    title: 'Information for interested parties',
    domain: 'transparency',
    severity: 'medium',
    text: 'Work out what information about AI systems you must report to interested parties, such as regulators or customers, and provide it.',
    evidence: ['Register of AI reporting obligations', 'Reports provided'],
  },
  // A.9 Use of AI systems
  {
    ref: 'A.9.2',
    title: 'Processes for responsible use of AI systems',
    domain: 'ai',
    severity: 'high',
    text: 'Define how AI systems may be used responsibly in the organisation, including approvals, human oversight and prohibited uses.',
    evidence: ['AI acceptable-use procedure', 'Use approval records'],
  },
  {
    ref: 'A.9.3',
    title: 'Objectives for responsible use of AI system',
    domain: 'ai',
    severity: 'medium',
    text: 'Set objectives for using AI responsibly, such as human review of significant decisions or fairness targets, and measure progress against them.',
    evidence: ['Responsible-use objectives', 'Measurement results'],
  },
  {
    ref: 'A.9.4',
    title: 'Intended use of the AI system',
    domain: 'ai',
    severity: 'high',
    text: 'Make sure AI systems are used only as intended and documented, and detect use outside those limits.',
    evidence: ['Intended-use statements', 'Monitoring for out-of-scope use'],
  },
  // A.10 Third-party and customer relationships
  {
    ref: 'A.10.2',
    title: 'Allocating responsibilities',
    domain: 'vendors',
    severity: 'medium',
    text: 'Agree which party is responsible for each part of an AI system’s life cycle: you, your partners, your suppliers or your customers.',
    evidence: ['Responsibility matrix across parties', 'Contract clauses allocating AI duties'],
  },
  {
    ref: 'A.10.3',
    title: 'Suppliers',
    domain: 'vendors',
    severity: 'high',
    text: 'Vet and manage AI suppliers, such as model providers, data vendors and AI-enabled SaaS, so that what they supply fits your responsible-AI approach.',
    evidence: ['AI supplier due diligence', 'Model provider terms review'],
  },
  {
    ref: 'A.10.4',
    title: 'Customers',
    domain: 'governance',
    severity: 'medium',
    text: 'Take customers’ expectations and needs into account in how you develop and provide AI, for example through contract terms, documentation and support.',
    evidence: ['Customer requirements for AI features', 'Customer-facing AI terms'],
  },
];

export const iso42001: Framework = {
  id: FRAMEWORK_ID,
  name: 'ISO/IEC 42001 — Artificial intelligence management systems',
  shortName: 'ISO 42001',
  kind: 'standard',
  jurisdiction: 'GLOBAL',
  version: 'ISO/IEC 42001:2023',
  description:
    'Voluntary management-system standard for organisations that develop, provide or use AI systems. Clauses 4–10 cover context, leadership, AI risk and impact assessment, support, operation, evaluation and improvement. The 38 Annex A controls (A.2–A.10) are chosen through risk treatment and justified in a Statement of Applicability. It is useful groundwork for EU AI Act obligations but does not replace them.',
  sourceUrls: [SOURCE_URL],
  lastVerified: '2026-10-20',
  primary: false,
  requirements: [...CLAUSES, ...ANNEX_A].map(toRequirement),
};

export default iso42001;

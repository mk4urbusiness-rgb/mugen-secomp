import type { AdequacyLevel, Country, LocalisationRule } from '../types'

// [code, name] — every EU/EEA state gets full EU and UK adequacy.
const EEA: Array<[string, string]> = [
  ['AT', 'Austria'], ['BE', 'Belgium'], ['BG', 'Bulgaria'], ['HR', 'Croatia'], ['CY', 'Cyprus'],
  ['CZ', 'Czechia'], ['DK', 'Denmark'], ['EE', 'Estonia'], ['FI', 'Finland'], ['FR', 'France'],
  ['DE', 'Germany'], ['GR', 'Greece'], ['HU', 'Hungary'], ['IE', 'Ireland'], ['IT', 'Italy'],
  ['LV', 'Latvia'], ['LT', 'Lithuania'], ['LU', 'Luxembourg'], ['MT', 'Malta'], ['NL', 'Netherlands'],
  ['PL', 'Poland'], ['PT', 'Portugal'], ['RO', 'Romania'], ['SK', 'Slovakia'], ['SI', 'Slovenia'],
  ['ES', 'Spain'], ['SE', 'Sweden'],
  // EEA, not EU
  ['IS', 'Iceland'], ['LI', 'Liechtenstein'], ['NO', 'Norway'],
]

const c = (code: string, name: string, euAdequacy: AdequacyLevel, ukAdequacy: AdequacyLevel, lawNotes?: string): Country => ({
  code, name, eea: false, euAdequacy, ukAdequacy, ...(lawNotes ? { lawNotes } : {}),
})

export const countries: Country[] = [
  ...EEA.map(([code, name]) => ({ code, name, eea: true, euAdequacy: 'full' as const, ukAdequacy: 'full' as const })),
  c('GB', 'United Kingdom', 'full', 'full',
    'UK GDPR and DPA 2018, as amended by the Data (Use and Access) Act 2025. EU adequacy for the UK was renewed in December 2025. Transfers out of the UK use UK data bridges, the IDTA or the UK Addendum. Regulator: the Information Commission (formerly the ICO).'),
  c('CH', 'Switzerland', 'full', 'full', 'Revised Federal Act on Data Protection (2023). Adequate for the EU and the UK.'),
  c('AD', 'Andorra', 'full', 'full'),
  c('AR', 'Argentina', 'full', 'full'),
  c('BR', 'Brazil', 'full', 'none',
    'LGPD. EU adequacy decision adopted in 2026 (Implementing Decision (EU) 2026/179). No UK data bridge yet — use the IDTA for UK transfers.'),
  c('CA', 'Canada', 'partial', 'partial', 'Adequacy covers only organisations subject to PIPEDA (commercial activity).'),
  c('FO', 'Faroe Islands', 'full', 'full'),
  c('GG', 'Guernsey', 'full', 'full'),
  c('IL', 'Israel', 'full', 'full'),
  c('IM', 'Isle of Man', 'full', 'full'),
  c('JP', 'Japan', 'full', 'full', 'APPI. Adequacy covers private-sector organisations, with supplementary rules for EU data.'),
  c('JE', 'Jersey', 'full', 'full'),
  c('NZ', 'New Zealand', 'full', 'full'),
  c('KR', 'South Korea', 'full', 'full', 'PIPA. EU adequacy since 2021 and a UK data bridge since 2022.'),
  c('UY', 'Uruguay', 'full', 'full'),
  c('US', 'United States', 'partial', 'partial',
    'Only organisations certified under the EU–US Data Privacy Framework (and its UK Extension) are covered — check the importer on the DPF list; otherwise use SCCs or the IDTA with a TIA. The DPF faces the Latombe appeal (C-703/25 P), and the EDPB has asked the Commission to reassess it after Trump v Slaughter (June 2026): flag DPF transfers for re-review. No federal privacy law; state laws such as the CCPA/CPRA apply.'),
  c('IN', 'India', 'none', 'none',
    'DPDP Act 2023 and Rules 2025 (most duties from 13 May 2027). Transfers out of India are allowed except to countries the Government restricts (none notified yet, s.16). Sectoral localisation still applies: RBI payment data, RBI digital lending, CERT-In logs. No EU adequacy — EU→India transfers need SCCs and a TIA.'),
  c('SG', 'Singapore', 'none', 'none',
    'PDPA 2012. Transfers out of Singapore need comparable protection (contracts or BCRs). No EU adequacy — use SCCs with a TIA.'),
  c('AE', 'United Arab Emirates', 'none', 'none',
    'Federal PDPL (Decree-Law 45/2021); the DIFC and ADGM free zones have their own GDPR-style laws. No EU adequacy — use SCCs with a TIA.'),
  c('AU', 'Australia', 'none', 'none', 'Privacy Act 1988 (APPs), strengthened in 2024. No EU adequacy.'),
  c('CN', 'China', 'none', 'none',
    'PIPL. Exporting data from China needs a CAC security assessment, a filed standard contract or certification. For transfers into China, treat government access as a high risk in the TIA.'),
  c('HK', 'Hong Kong', 'none', 'none', 'PDPO. No EU adequacy.'),
  c('SA', 'Saudi Arabia', 'none', 'none', 'PDPL (in force 2024) with transfer regulations. No EU adequacy.'),
  c('ZA', 'South Africa', 'none', 'none', 'POPIA. No EU adequacy.'),
  c('MY', 'Malaysia', 'none', 'none', 'PDPA 2010 (amended 2024).'),
  c('PH', 'Philippines', 'none', 'none', 'Data Privacy Act 2012.'),
  c('ID', 'Indonesia', 'none', 'none', 'PDP Law 2022.'),
  c('LK', 'Sri Lanka', 'none', 'none', 'Personal Data Protection Act 2022.'),
  c('BD', 'Bangladesh', 'none', 'none'),
  c('QA', 'Qatar', 'none', 'none'),
]

export const localisationRules: LocalisationRule[] = [
  {
    key: 'cert_in_logs',
    regime: 'cert_in',
    title: 'CERT-In: keep ICT logs in India for 180 days',
    dataCategories: ['system_logs'],
    effect: 'local_copy',
    detail: 'Logs of all ICT systems must be kept for a rolling 180 days within Indian jurisdiction (CERT-In Directions 2022, direction (v)). A copy may also be kept abroad, but one must stay in India.',
  },
  {
    key: 'rbi_payment_data',
    regime: 'rbi',
    title: 'RBI: payment system data stored only in India',
    dataCategories: ['payment_transaction', 'payment_card'],
    effect: 'local_only',
    detail: 'For banks, NBFCs, payment aggregators and PPI issuers: the entire payment transaction data must be stored only in India. A foreign leg may be processed abroad, but the data must come back to India and be deleted abroad within the allowed time (RBI circular, April 2018).',
  },
  {
    key: 'rbi_digital_lending',
    regime: 'rbi',
    title: 'RBI: digital lending data stored in India',
    dataCategories: ['financial', 'credit', 'government_id', 'identity', 'contact'],
    effect: 'local_only',
    detail: 'Regulated entities and their lending service providers must store borrower data collected through digital lending apps on servers in India (RBI Digital Lending Directions 2025). Applies only to digital lending activities.',
  },
  {
    key: 'irdai_records',
    regime: 'irdai',
    title: 'IRDAI: insurance records held in India',
    dataCategories: ['insurance_policy'],
    effect: 'local_only',
    detail: 'Records of policies and claims of Indian policyholders are expected to be held in data centres in India (IRDAI Maintenance of Insurance Records Regulations).',
  },
]

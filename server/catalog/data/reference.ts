import type { Language, RegulatorySource, Sector } from '../types'

const l = (code: string, name: string, native: string, eighthSchedule: boolean): Language => ({ code, name, native, eighthSchedule })

export const languages: Language[] = [
  l('en', 'English', 'English', false),
  // The 22 languages of the Eighth Schedule to the Constitution of India (DPDP s.5(3))
  l('as', 'Assamese', 'অসমীয়া', true),
  l('bn', 'Bengali', 'বাংলা', true),
  l('brx', 'Bodo', 'बड़ो', true),
  l('doi', 'Dogri', 'डोगरी', true),
  l('gu', 'Gujarati', 'ગુજરાતી', true),
  l('hi', 'Hindi', 'हिन्दी', true),
  l('kn', 'Kannada', 'ಕನ್ನಡ', true),
  l('ks', 'Kashmiri', 'कॉशुर / کٲشُر', true),
  l('kok', 'Konkani', 'कोंकणी', true),
  l('mai', 'Maithili', 'मैथिली', true),
  l('ml', 'Malayalam', 'മലയാളം', true),
  l('mni', 'Manipuri', 'মৈতৈলোন্', true),
  l('mr', 'Marathi', 'मराठी', true),
  l('ne', 'Nepali', 'नेपाली', true),
  l('or', 'Odia', 'ଓଡ଼ିଆ', true),
  l('pa', 'Punjabi', 'ਪੰਜਾਬੀ', true),
  l('sa', 'Sanskrit', 'संस्कृतम्', true),
  l('sat', 'Santali', 'ᱥᱟᱱᱛᱟᱲᱤ', true),
  l('sd', 'Sindhi', 'سنڌي', true),
  l('ta', 'Tamil', 'தமிழ்', true),
  l('te', 'Telugu', 'తెలుగు', true),
  l('ur', 'Urdu', 'اردو', true),
  // Main EU languages
  l('de', 'German', 'Deutsch', false),
  l('fr', 'French', 'Français', false),
  l('es', 'Spanish', 'Español', false),
  l('it', 'Italian', 'Italiano', false),
  l('nl', 'Dutch', 'Nederlands', false),
  l('pt', 'Portuguese', 'Português', false),
  l('pl', 'Polish', 'Polski', false),
  l('sv', 'Swedish', 'Svenska', false),
  l('da', 'Danish', 'Dansk', false),
  l('fi', 'Finnish', 'Suomi', false),
  l('el', 'Greek', 'Ελληνικά', false),
  l('cs', 'Czech', 'Čeština', false),
  l('ro', 'Romanian', 'Română', false),
  l('hu', 'Hungarian', 'Magyar', false),
  l('ga', 'Irish', 'Gaeilge', false),
]

const DPB = 'Data Protection Board of India'
const CERTIN = 'CERT-In'

export const sectors: Sector[] = [
  { key: 'healthcare', label: 'Hospitals and clinics', regulators: [DPB, 'National Medical Commission', 'State health departments', 'National Health Authority (ABDM)', CERTIN] },
  { key: 'digital_health', label: 'Digital health and wellness apps', regulators: [DPB, 'CDSCO (software as a medical device)', 'National Health Authority (ABDM)', CERTIN, 'EU supervisory authorities'] },
  { key: 'banking', label: 'Banking', regulators: ['Reserve Bank of India', DPB, CERTIN, 'FIU-IND'] },
  { key: 'nbfc', label: 'NBFC and lending', regulators: ['Reserve Bank of India', DPB, CERTIN, 'Credit information companies'] },
  { key: 'payments', label: 'Payments', regulators: ['Reserve Bank of India', 'NPCI', DPB, CERTIN] },
  { key: 'insurance', label: 'Insurance', regulators: ['IRDAI', DPB, CERTIN] },
  { key: 'securities', label: 'Securities and investments', regulators: ['SEBI', DPB, CERTIN] },
  { key: 'telecom', label: 'Telecom', regulators: ['Department of Telecommunications', 'TRAI', DPB, CERTIN] },
  { key: 'saas', label: 'Software / SaaS', regulators: [DPB, CERTIN, 'MeitY', 'EU supervisory authorities'] },
  { key: 'it_services', label: 'IT and BPO services', regulators: [DPB, CERTIN, 'MeitY'] },
  { key: 'ecommerce', label: 'E-commerce and retail', regulators: [DPB, 'Department of Consumer Affairs', CERTIN] },
  { key: 'edtech', label: 'Education and edtech', regulators: [DPB, 'Ministry of Education', CERTIN] },
  { key: 'gaming', label: 'Online gaming', regulators: [DPB, 'MeitY', CERTIN] },
  { key: 'hospitality', label: 'Travel and hospitality', regulators: [DPB, 'Ministry of Tourism', CERTIN] },
  { key: 'manufacturing', label: 'Manufacturing', regulators: [DPB, CERTIN] },
  { key: 'public_sector', label: 'Government and public sector', regulators: [DPB, CERTIN, 'Comptroller and Auditor General'] },
]

export const regulatorySources: RegulatorySource[] = [
  { key: 'gdpr', name: 'GDPR (EUR-Lex)', url: 'https://eur-lex.europa.eu/eli/reg/2016/679/oj', jurisdiction: 'EU' },
  { key: 'edpb', name: 'European Data Protection Board', url: 'https://www.edpb.europa.eu/', jurisdiction: 'EU' },
  { key: 'eu_adequacy', name: 'European Commission — adequacy decisions', url: 'https://commission.europa.eu/law/law-topic/data-protection/international-dimension-data-protection/adequacy-decisions_en', jurisdiction: 'EU' },
  { key: 'dpf_list', name: 'Data Privacy Framework list', url: 'https://www.dataprivacyframework.gov/list', jurisdiction: 'US' },
  { key: 'eu_ai_act', name: 'EU AI Act (EUR-Lex)', url: 'https://eur-lex.europa.eu/eli/reg/2024/1689/oj', jurisdiction: 'EU' },
  { key: 'eu_ai_omnibus', name: 'Regulation (EU) 2026/1744 (AI Act timing)', url: 'https://eur-lex.europa.eu/eli/reg/2026/1744/oj', jurisdiction: 'EU' },
  { key: 'gdpr_procedural', name: 'GDPR Procedural Regulation (EU) 2025/2518', url: 'https://eur-lex.europa.eu/eli/reg/2025/2518/oj', jurisdiction: 'EU' },
  { key: 'digital_omnibus', name: 'Digital Omnibus — legislative file', url: 'https://oeil.europarl.europa.eu/oeil/en/procedure-file?reference=2025/0360(COD)', jurisdiction: 'EU' },
  { key: 'uk_gdpr', name: 'UK GDPR (legislation.gov.uk)', url: 'https://www.legislation.gov.uk/eur/2016/679/contents', jurisdiction: 'UK' },
  { key: 'duaa', name: 'Data (Use and Access) Act 2025', url: 'https://www.legislation.gov.uk/ukpga/2025/18/contents', jurisdiction: 'UK' },
  { key: 'uk_regulator', name: 'Information Commission (formerly ICO)', url: 'https://ico.org.uk/', jurisdiction: 'UK' },
  { key: 'dpdp_act', name: 'DPDP Act 2023 (MeitY)', url: 'https://www.meity.gov.in/static/uploads/2024/06/2bf1f0e9f04e6fb4f8fef35e82c42aa5.pdf', jurisdiction: 'IN' },
  { key: 'dpdp_rules', name: 'DPDP Rules 2025 (eGazette)', url: 'https://egazette.gov.in/WriteReadData/2025/267650.pdf', jurisdiction: 'IN' },
  { key: 'meity', name: 'Ministry of Electronics and IT', url: 'https://www.meity.gov.in/', jurisdiction: 'IN' },
  { key: 'cert_in', name: 'CERT-In Directions (April 2022)', url: 'https://www.cert-in.org.in/PDF/CERT-In_Directions_70B_28.04.2022.pdf', jurisdiction: 'IN' },
  { key: 'rbi', name: 'RBI Master Directions', url: 'https://www.rbi.org.in/Scripts/BS_ViewMasDirections.aspx', jurisdiction: 'IN' },
  { key: 'sebi', name: 'SEBI', url: 'https://www.sebi.gov.in/', jurisdiction: 'IN' },
  { key: 'irdai', name: 'IRDAI', url: 'https://irdai.gov.in/', jurisdiction: 'IN' },
]

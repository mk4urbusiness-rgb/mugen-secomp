/**
 * Official source URLs shared by the rule datasets.
 *
 * Deep links are used only where the address is stable and known. Otherwise the regulator's home
 * page is given, so a reviewer starts from the official site rather than from a guessed address.
 */
export const SRC = {
  // EU
  gdpr: 'https://eur-lex.europa.eu/eli/reg/2016/679/oj',
  aiAct: 'https://eur-lex.europa.eu/eli/reg/2024/1689/oj',
  aiOmnibus: 'https://eur-lex.europa.eu/eli/reg/2026/1744/oj',
  gdprProcedural: 'https://eur-lex.europa.eu/eli/reg/2025/2518/oj',
  digitalOmnibus: 'https://oeil.europarl.europa.eu/oeil/en/procedure-file?reference=2025/0360(COD)',
  euAdequacy:
    'https://commission.europa.eu/law/law-topic/data-protection/international-dimension-data-protection/adequacy-decisions_en',
  brazilAdequacy: 'https://eur-lex.europa.eu/eli/dec_impl/2026/179/oj/eng',
  dpfList: 'https://www.dataprivacyframework.gov/list',
  edpbDpiaGuidelines: 'https://ec.europa.eu/newsroom/article29/items/611236',
  amld: 'https://eur-lex.europa.eu/eli/dir/2015/849/oj',
  euLanguages: 'https://european-union.europa.eu/principles-countries-history/languages_en',
  hgb257: 'https://www.gesetze-im-internet.de/hgb/__257.html',
  ao147: 'https://www.gesetze-im-internet.de/ao_1977/__147.html',
  legifrance: 'https://www.legifrance.gouv.fr/',

  // UK
  ukGdpr: 'https://www.legislation.gov.uk/eur/2016/679/contents',
  dpa2018: 'https://www.legislation.gov.uk/ukpga/2018/12/contents',
  duaa: 'https://www.legislation.gov.uk/ukpga/2025/18/contents',
  duaaCommencement: 'https://www.gov.uk/guidance/data-use-and-access-act-2025-plans-for-commencement',
  ukTransfers:
    'https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/international-transfers/international-transfers-a-guide/',
  ukDpia:
    'https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/accountability-and-governance/data-protection-impact-assessments-dpias/',
  ukCompanyRecords: 'https://www.gov.uk/running-a-limited-company/company-and-accounting-records',

  // India
  dpdpAct: 'https://www.meity.gov.in/static/uploads/2024/06/2bf1f0e9f04e6fb4f8fef35e82c42aa5.pdf',
  dpdpRules: 'https://egazette.gov.in/WriteReadData/2025/267650.pdf',
  dpdpCommencement: 'https://egazette.gov.in/WriteReadData/2025/267647.pdf',
  certIn: 'https://www.cert-in.org.in/PDF/CERT-In_Directions_70B_28.04.2022.pdf',
  meity: 'https://www.meity.gov.in/',
  rbi: 'https://www.rbi.org.in/',
  rbiMasterDirections: 'https://www.rbi.org.in/Scripts/BS_ViewMasDirections.aspx',
  sebi: 'https://www.sebi.gov.in/',
  irdai: 'https://irdai.gov.in/',
  dot: 'https://dot.gov.in/',
  indiaCode: 'https://www.indiacode.nic.in/',
  cbicGst: 'https://cbic-gst.gov.in/',
  fiuIndia: 'https://fiuindia.gov.in/',
  eighthSchedule: 'https://www.mha.gov.in/sites/default/files/EighthSchedule_19052017.pdf',
} as const;

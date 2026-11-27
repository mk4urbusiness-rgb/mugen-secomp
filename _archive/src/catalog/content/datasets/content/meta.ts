/**
 * Shared metadata for the content datasets: cookies, templates, questionnaires, playbook
 * clauses, SCC module rules, regulatory sources and training modules.
 *
 * Bump CONTENT_VERSION whenever any of these datasets changes in the base release, and move
 * CONTENT_LAST_VERIFIED to the day the content was last checked against its sources.
 */
import type { Dataset, IsoDate } from '../../../../core/catalog/types';

export const CONTENT_VERSION = '2026.10.0';
export const CONTENT_LAST_VERIFIED: IsoDate = '2026-10-20';

/** Primary sources cited by several datasets. Official texts only. */
export const SOURCES = {
  gdpr: 'https://eur-lex.europa.eu/eli/reg/2016/679/oj',
  sccDecision: 'https://eur-lex.europa.eu/eli/dec_impl/2021/914/oj',
  commissionScc:
    'https://commission.europa.eu/law/law-topic/data-protection/international-dimension-data-protection/standard-contractual-clauses-scc_en',
  commissionAdequacy:
    'https://commission.europa.eu/law/law-topic/data-protection/international-dimension-data-protection/adequacy-decisions_en',
  edpbGuidelines:
    'https://www.edpb.europa.eu/our-work-tools/general-guidance/guidelines-recommendations-best-practices_en',
  edpbDpiaTemplate:
    'https://www.edpb.europa.eu/news/enhancing-compliance-and-consistency-edpb-adopts-dpia-template_en',
  edpbSupplementaryMeasures:
    'https://www.edpb.europa.eu/our-work-tools/our-documents/recommendations/recommendations-012020-measures-supplement-transfer_en',
  edpbControllerProcessor:
    'https://www.edpb.europa.eu/our-work-tools/our-documents/guidelines/guidelines-072020-concepts-controller-and-processor-gdpr_en',
  aiAct: 'https://eur-lex.europa.eu/eli/reg/2024/1689/oj',
  ukDuaaCommencement: 'https://www.gov.uk/guidance/data-use-and-access-act-2025-plans-for-commencement',
  ukIdta:
    'https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/international-transfers/international-data-transfer-agreement-and-guidance/',
  dpdpAct: 'https://www.meity.gov.in/static/uploads/2024/06/2bf1f0e9f04e6fb4f8fef35e82c42aa5.pdf',
  dpdpRules: 'https://egazette.gov.in/WriteReadData/2025/267650.pdf',
  dpdpCommencement: 'https://egazette.gov.in/WriteReadData/2025/267647.pdf',
  certInDirections: 'https://www.cert-in.org.in/PDF/CERT-In_Directions_70B_28.04.2022.pdf',
} as const;

/** Builds a content dataset with the shared version and verification date. */
export function contentDataset<T extends { key: string }>(
  meta: Omit<Dataset<T>, 'version' | 'lastVerified'>,
): Dataset<T> {
  return { ...meta, version: CONTENT_VERSION, lastVerified: CONTENT_LAST_VERIFIED };
}

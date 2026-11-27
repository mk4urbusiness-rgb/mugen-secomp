/**
 * Shared metadata for the rule datasets.
 *
 * Every dataset in this folder belongs to the same base release and was checked on the same day.
 * Regulatory-watch overlays later change items one at a time on top of this content (SPEC §4.15),
 * so these values describe the base release only.
 */
import type { Dataset, IsoDate } from '../../../../core/catalog/types';

export const RULES_VERSION = '2026.10.0';
export const RULES_LAST_VERIFIED: IsoDate = '2026-10-20';

interface DatasetMeta {
  id: string;
  title: string;
  sourceUrls: string[];
  notes?: string;
}

/** Builds a dataset with the shared release version and verification date. */
export function defineDataset<T extends { key: string }>(meta: DatasetMeta, items: T[]): Dataset<T> {
  return { ...meta, version: RULES_VERSION, lastVerified: RULES_LAST_VERIFIED, items };
}

/**
 * Converts whole years to days, adding one leap day per four years (8 years = 2,922 days).
 * Retention minimums are floors, so rounding up for leap days keeps data slightly longer, never shorter.
 */
export function yearsToDays(years: number): number {
  return years * 365 + Math.floor(years / 4);
}

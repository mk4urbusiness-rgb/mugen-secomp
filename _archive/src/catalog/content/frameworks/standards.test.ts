/**
 * Content checks for the standard frameworks: ISO/IEC 27001, 27701, 42001 and SOC 2.
 *
 * Besides structure (ids, counts, domains), these tests guard the copyright rule. Texts must be
 * short plain-language paraphrases, so the tests reject long texts, the normative "shall", and
 * sentences that open the way the source criteria do.
 */
import { describe, expect, test } from 'bun:test';
import type { Addressee, ControlDomainId, Framework, Requirement } from '../../../core/catalog/types';
import iso27001Default, { iso27001 } from './iso27001';
import iso27701Default, { iso27701 } from './iso27701';
import iso42001Default, { iso42001 } from './iso42001';
import soc2Default, { soc2 } from './soc2';

/** Keyed by the union type, so adding or removing a domain in types.ts breaks compilation here. */
const DOMAINS: Record<ControlDomainId, true> = {
  governance: true,
  records: true,
  lawful_basis: true,
  transparency: true,
  consent: true,
  children: true,
  rights: true,
  security: true,
  breach: true,
  vendors: true,
  transfers: true,
  retention: true,
  dpia: true,
  ai: true,
  training: true,
  monitoring: true,
};
const VALID_DOMAINS = new Set<string>(Object.keys(DOMAINS));
const STANDARD_ADDRESSEES = new Set<Addressee>(['organisation', 'controller', 'processor']);
const ALLOWED_SOURCE_HOSTS = new Set(['www.iso.org', 'www.aicpa-cima.com']);
const MAX_TEXT_LENGTH = 400;

const FRAMEWORKS: Framework[] = [iso27001, iso27701, iso42001, soc2];

/** Inclusive count ranges per framework (exact ref lists are checked further down). */
const COUNT_RANGES: Record<string, [number, number]> = {
  iso27001: [115, 125],
  iso27701: [95, 110],
  iso42001: [60, 70],
  soc2: [60, 65],
};

/** ['A.5.1', 'A.5.2', ...]: consecutive refs with a shared prefix. */
function seq(prefix: string, from: number, to: number): string[] {
  return Array.from({ length: to - from + 1 }, (_, i) => `${prefix}${from + i}`);
}

/** The harmonized-structure clause list shared by the ISO management-system standards. */
const HS_CLAUSES = [
  '4.1', '4.2', '4.3', '4.4',
  '5.1', '5.2', '5.3',
  '6.1.1', '6.1.2', '6.1.3', '6.2', '6.3',
  '7.1', '7.2', '7.3', '7.4', '7.5',
  '8.1', '8.2', '8.3',
  '9.1', '9.2', '9.3',
  '10.1', '10.2',
];

function refs(framework: Framework, predicate: (r: Requirement) => boolean = () => true): string[] {
  return framework.requirements.filter(predicate).map((r) => r.ref);
}

const isAnnex = (r: Requirement): boolean => r.ref.startsWith('A.');
const isClause = (r: Requirement): boolean => !isAnnex(r);

function requirement(framework: Framework, ref: string): Requirement {
  const found = framework.requirements.find((r) => r.ref === ref);
  if (!found) throw new Error(`${framework.id} has no requirement ${ref}`);
  return found;
}

describe('standard frameworks: shared rules', () => {
  test('default exports are the same objects as the named exports', () => {
    expect(iso27001Default).toBe(iso27001);
    expect(iso27701Default).toBe(iso27701);
    expect(iso42001Default).toBe(iso42001);
    expect(soc2Default).toBe(soc2);
  });

  test('framework ids are the ones the catalog contract names', () => {
    expect(FRAMEWORKS.map((f) => f.id)).toEqual(['iso27001', 'iso27701', 'iso42001', 'soc2']);
  });

  test('requirement ids are unique across all standards', () => {
    const ids = FRAMEWORKS.flatMap((f) => f.requirements.map((r) => r.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  for (const framework of FRAMEWORKS) {
    describe(framework.id, () => {
      test('metadata: kind, jurisdiction, version, sources, last verified', () => {
        expect(framework.kind).toBe('standard');
        expect(framework.jurisdiction).toBe('GLOBAL');
        expect(framework.lastVerified).toBe('2026-10-20');
        expect(framework.primary).toBe(false);
        expect(framework.name.length).toBeGreaterThan(0);
        expect(framework.shortName.length).toBeGreaterThan(0);
        expect(framework.version.length).toBeGreaterThan(0);
        expect(framework.description.length).toBeGreaterThan(40);
        expect(framework.sourceUrls.length).toBeGreaterThan(0);
        for (const url of framework.sourceUrls) {
          const parsed = new URL(url);
          expect(parsed.protocol).toBe('https:');
          expect(ALLOWED_SOURCE_HOSTS.has(parsed.host)).toBe(true);
        }
      });

      test('requirement count is within the expected range', () => {
        const range = COUNT_RANGES[framework.id];
        expect(range).toBeDefined();
        const [min, max] = range ?? [0, 0];
        expect(framework.requirements.length).toBeGreaterThanOrEqual(min);
        expect(framework.requirements.length).toBeLessThanOrEqual(max);
      });

      test('ids are unique, lowercase, prefixed and derived from the ref', () => {
        const ids = framework.requirements.map((r) => r.id);
        expect(new Set(ids).size).toBe(ids.length);
        for (const r of framework.requirements) {
          expect(r.frameworkId).toBe(framework.id);
          expect(r.id.startsWith(`${framework.id}.`)).toBe(true);
          expect(r.id).toBe(`${framework.id}.${r.ref.toLowerCase()}`);
          expect(r.id).toMatch(/^[a-z0-9_]+(\.[a-z0-9]+)+$/);
        }
      });

      test('every requirement has a valid domain, addressees, severity and source', () => {
        for (const r of framework.requirements) {
          expect(VALID_DOMAINS.has(r.domain)).toBe(true);
          expect(r.appliesTo.length).toBeGreaterThan(0);
          for (const addressee of r.appliesTo) expect(STANDARD_ADDRESSEES.has(addressee)).toBe(true);
          expect(['high', 'medium', 'low']).toContain(r.severity ?? 'missing');
          expect(framework.sourceUrls).toContain(r.sourceUrl ?? 'missing');
          // Standards carry no legal start dates or condition keys of their own.
          expect(r.effectiveFrom).toBeUndefined();
          expect(r.conditions).toBeUndefined();
        }
      });

      test('titles, texts and evidence examples are present and short', () => {
        for (const r of framework.requirements) {
          expect(r.title.trim().length).toBeGreaterThan(0);
          expect(r.title.length).toBeLessThanOrEqual(100);
          expect(r.text.length).toBeGreaterThanOrEqual(40);
          expect(r.text.length).toBeLessThanOrEqual(MAX_TEXT_LENGTH);
          expect(r.text).not.toBe(r.title);
          const evidence = r.evidenceExamples ?? [];
          expect(evidence.length).toBeGreaterThanOrEqual(2);
          for (const example of evidence) {
            expect(example.trim().length).toBeGreaterThan(0);
            expect(example.length).toBeLessThanOrEqual(120);
          }
        }
      });

      test('texts are paraphrases, not source wording', () => {
        for (const r of framework.requirements) {
          // ISO/IEC requirements and AICPA criteria are phrased with "shall" and "The entity ...".
          expect(r.text).not.toMatch(/\bshall\b/i);
          expect(r.text).not.toMatch(/^The (entity|organization)\b/);
        }
        const texts = framework.requirements.map((r) => r.text);
        expect(new Set(texts).size).toBe(texts.length);
      });
    });
  }
});

describe('iso27001', () => {
  test('has every clause 4.1–10.2 and all 93 Annex A controls in order', () => {
    expect(refs(iso27001, isClause)).toEqual(HS_CLAUSES);
    expect(refs(iso27001, isAnnex)).toEqual([
      ...seq('A.5.', 1, 37),
      ...seq('A.6.', 1, 8),
      ...seq('A.7.', 1, 14),
      ...seq('A.8.', 1, 34),
    ]);
    expect(iso27001.requirements).toHaveLength(118);
  });

  test('uses the id format from the catalog contract', () => {
    expect(requirement(iso27001, '4.1').id).toBe('iso27001.4.1');
    expect(requirement(iso27001, 'A.5.34').id).toBe('iso27001.a.5.34');
  });

  test('applies to the organisation as a whole', () => {
    for (const r of iso27001.requirements) expect(r.appliesTo).toEqual(['organisation']);
  });

  test('maps incidents, suppliers, training and deletion to their domains', () => {
    for (const ref of seq('A.5.', 24, 28)) expect(requirement(iso27001, ref).domain).toBe('breach');
    for (const ref of seq('A.5.', 19, 23)) expect(requirement(iso27001, ref).domain).toBe('vendors');
    expect(requirement(iso27001, 'A.6.3').domain).toBe('training');
    expect(requirement(iso27001, 'A.6.8').domain).toBe('breach');
    expect(requirement(iso27001, 'A.8.10').domain).toBe('retention');
    expect(requirement(iso27001, '9.2').domain).toBe('monitoring');
    expect(requirement(iso27001, '5.2').domain).toBe('governance');
  });
});

describe('iso27701', () => {
  const controller = (r: Requirement): boolean => r.ref.startsWith('A.1.');
  const processor = (r: Requirement): boolean => r.ref.startsWith('A.2.');
  const shared = (r: Requirement): boolean => r.ref.startsWith('A.3.');

  test('has the harmonized-structure clauses adapted to privacy', () => {
    expect(refs(iso27701, isClause)).toEqual(HS_CLAUSES);
  });

  test('Table A.1 holds the 31 controller controls in four groups', () => {
    expect(refs(iso27701, controller)).toEqual([
      ...seq('A.1.2.', 2, 9),
      ...seq('A.1.3.', 2, 11),
      ...seq('A.1.4.', 2, 10),
      ...seq('A.1.5.', 2, 5),
    ]);
  });

  test('Table A.2 holds the 18 processor controls in four groups', () => {
    expect(refs(iso27701, processor)).toEqual([
      ...seq('A.2.2.', 2, 7),
      'A.2.3.2',
      ...seq('A.2.4.', 2, 4),
      ...seq('A.2.5.', 2, 9),
    ]);
  });

  test('Table A.3 holds the 29 shared security controls, flagged for verification', () => {
    expect(refs(iso27701, shared)).toEqual(seq('A.3.', 3, 31));
    for (const r of iso27701.requirements.filter(shared)) expect(r.verify).toBe(true);
  });

  test('addressees follow the controller / processor split', () => {
    for (const r of iso27701.requirements) {
      if (controller(r)) expect(r.appliesTo).toEqual(['controller']);
      else if (processor(r)) expect(r.appliesTo).toEqual(['processor']);
      else if (shared(r)) expect(r.appliesTo).toEqual(['controller', 'processor']);
      else expect(r.appliesTo).toEqual(['organisation']);
    }
  });

  test('privacy controls land in their privacy domains', () => {
    expect(requirement(iso27701, 'A.1.2.3').domain).toBe('lawful_basis');
    expect(requirement(iso27701, 'A.1.2.5').domain).toBe('consent');
    expect(requirement(iso27701, 'A.1.2.6').domain).toBe('dpia');
    expect(requirement(iso27701, 'A.1.2.9').domain).toBe('records');
    expect(requirement(iso27701, 'A.1.3.4').domain).toBe('transparency');
    expect(requirement(iso27701, 'A.1.3.7').domain).toBe('rights');
    expect(requirement(iso27701, 'A.1.3.11').domain).toBe('ai');
    expect(requirement(iso27701, 'A.1.4.8').domain).toBe('retention');
    expect(requirement(iso27701, 'A.1.5.2').domain).toBe('transfers');
    expect(requirement(iso27701, 'A.2.5.8').domain).toBe('vendors');
  });
});

describe('iso42001', () => {
  test('has the clauses, including AI risk and impact assessment', () => {
    const expected = [...HS_CLAUSES];
    expected.splice(expected.indexOf('6.1.3') + 1, 0, '6.1.4');
    expected.splice(expected.indexOf('8.3') + 1, 0, '8.4');
    expect(refs(iso42001, isClause)).toEqual(expected);
  });

  test('has all 38 Annex A controls under objectives A.2–A.10', () => {
    expect(refs(iso42001, isAnnex)).toEqual([
      ...seq('A.2.', 2, 4),
      ...seq('A.3.', 2, 3),
      ...seq('A.4.', 2, 6),
      ...seq('A.5.', 2, 5),
      'A.6.1.2',
      'A.6.1.3',
      ...seq('A.6.2.', 2, 8),
      ...seq('A.7.', 2, 6),
      ...seq('A.8.', 2, 5),
      ...seq('A.9.', 2, 4),
      ...seq('A.10.', 2, 4),
    ]);
  });

  test('impact assessment and AI life cycle controls sit in the ai domain', () => {
    for (const ref of ['6.1.4', '8.4', 'A.5.2', 'A.5.4', 'A.6.2.4', 'A.7.4', 'A.9.4']) {
      expect(requirement(iso42001, ref).domain).toBe('ai');
    }
    expect(requirement(iso42001, 'A.10.3').domain).toBe('vendors');
    expect(requirement(iso42001, 'A.8.4').domain).toBe('breach');
  });
});

describe('soc2', () => {
  test('has CC1–CC9 and every additional-category criterion', () => {
    expect(refs(soc2)).toEqual([
      ...seq('CC1.', 1, 5),
      ...seq('CC2.', 1, 3),
      ...seq('CC3.', 1, 4),
      ...seq('CC4.', 1, 2),
      ...seq('CC5.', 1, 3),
      ...seq('CC6.', 1, 8),
      ...seq('CC7.', 1, 5),
      'CC8.1',
      ...seq('CC9.', 1, 2),
      ...seq('A1.', 1, 3),
      ...seq('C1.', 1, 2),
      ...seq('PI1.', 1, 5),
      'P1.1',
      'P2.1',
      ...seq('P3.', 1, 2),
      ...seq('P4.', 1, 3),
      ...seq('P5.', 1, 2),
      ...seq('P6.', 1, 7),
      'P7.1',
      'P8.1',
    ]);
  });

  test('ids follow the lowercase criterion reference', () => {
    expect(requirement(soc2, 'CC6.1').id).toBe('soc2.cc6.1');
    expect(requirement(soc2, 'PI1.3').id).toBe('soc2.pi1.3');
    expect(requirement(soc2, 'P4.2').id).toBe('soc2.p4.2');
  });

  test('privacy criteria map to privacy domains', () => {
    expect(requirement(soc2, 'P1.1').domain).toBe('transparency');
    expect(requirement(soc2, 'P2.1').domain).toBe('consent');
    expect(requirement(soc2, 'P4.2').domain).toBe('retention');
    expect(requirement(soc2, 'P5.1').domain).toBe('rights');
    expect(requirement(soc2, 'P6.6').domain).toBe('breach');
    expect(requirement(soc2, 'CC9.2').domain).toBe('vendors');
    expect(requirement(soc2, 'CC4.1').domain).toBe('monitoring');
  });
});

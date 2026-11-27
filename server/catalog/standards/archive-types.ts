/**
 * Types the archived standards files (iso27001, iso27701, iso42001, soc2) were written against.
 * Those files are copied unchanged from _archive; ./index.ts converts them to the demo shape.
 */

export type ControlDomainId =
  | 'governance' | 'records' | 'lawful_basis' | 'transparency' | 'consent' | 'children'
  | 'rights' | 'security' | 'breach' | 'vendors' | 'transfers' | 'retention'
  | 'dpia' | 'ai' | 'training' | 'monitoring'

export type Addressee = 'organisation' | 'controller' | 'processor'

export interface Requirement {
  id: string
  frameworkId: string
  ref: string
  title: string
  text: string
  domain: ControlDomainId
  appliesTo: Addressee[]
  evidenceExamples: string[]
  severity?: 'low' | 'medium' | 'high'
  sourceUrl?: string
  verify?: boolean
}

export interface Framework {
  id: string
  name: string
  shortName: string
  kind: 'standard'
  jurisdiction: 'GLOBAL'
  version: string
  description: string
  sourceUrls: string[]
  lastVerified: string
  primary: boolean
  requirements: Requirement[]
}

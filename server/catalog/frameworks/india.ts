import type { Framework } from '../types'
import { reqBuilder } from './helpers'

const s = reqBuilder('spdi')
const c = reqBuilder('cert_in')
const b = reqBuilder('rbi')

export const spdi: Framework = {
  id: 'spdi',
  name: 'IT Act s.43A and SPDI Rules 2011',
  shortName: 'SPDI Rules',
  jurisdiction: 'IN',
  kind: 'law',
  description:
    'The Information Technology (Reasonable Security Practices and Procedures and Sensitive Personal Data or Information) Rules 2011. They still apply during the DPDP transition and stop applying on 13 May 2027, when the DPDP duties take over.',
  requirements: [
    s('s43a', 'IT Act s.43A', 'Compensation for failing to protect sensitive data', 'security',
      'A company that is negligent in keeping reasonable security practices for sensitive personal data, causing wrongful loss or gain, must pay compensation. Applies until 12 May 2027.'),
    s('r4', 'Rule 4', 'Published privacy policy', 'transparency',
      'Publish a privacy policy on your website covering the types of data collected, purposes, disclosures and security practices.'),
    s('r5', 'Rule 5(1)–(8)', 'Consent and purpose limits for sensitive data', 'consent',
      'Get written consent (including electronic) before collecting sensitive data such as passwords, financial, health or biometric data; collect only what is needed; keep it no longer than required; let people review and correct it.'),
    s('r5_9', 'Rule 5(9)', 'Grievance Officer', 'rights',
      'Appoint a Grievance Officer, publish their name and contact details, and resolve grievances within one month.'),
    s('r6', 'Rule 6', 'Disclosure to third parties', 'vendors',
      'Disclose sensitive data to a third party only with prior permission, unless agreed in the contract or required by law.'),
    s('r7', 'Rule 7', 'Transfers', 'transfers',
      'Transfer sensitive data (in India or abroad) only to a party that ensures the same level of protection, and only if necessary for a contract or with consent.'),
    s('r8', 'Rule 8', 'Reasonable security practices', 'security',
      'Implement a documented information security programme; certification to IS/ISO/IEC 27001 or an approved code is treated as compliance, audited at least yearly.'),
  ],
}

export const certIn: Framework = {
  id: 'cert_in',
  name: 'CERT-In Directions under IT Act s.70B(6) (28 April 2022)',
  shortName: 'CERT-In',
  jurisdiction: 'IN',
  kind: 'directions',
  description:
    'Cyber security directions from the Indian Computer Emergency Response Team. They apply to service providers, intermediaries, data centres, body corporates and government organisations — in practice, any company running ICT systems in India.',
  requirements: [
    c('d1', 'Direction (i)', 'Clock synchronisation', 'security',
      'Synchronise all ICT system clocks to the NTP servers of NIC or NPL (or traceable to them).'),
    c('d2', 'Direction (ii)', 'Report cyber incidents within 6 hours', 'breach',
      'Report the listed types of cyber incident (including data breaches, data leaks, ransomware, account compromise and attacks on servers and apps) to CERT-In within 6 hours of noticing them.'),
    c('d3', 'Direction (iii)', 'Provide information when CERT-In asks', 'governance',
      'When CERT-In orders it, provide the information or help it asks for within the time it sets.'),
    c('d4', 'Direction (iv)', 'Designated point of contact', 'governance',
      'Designate a point of contact to liaise with CERT-In and share their details in the prescribed format.'),
    c('d5', 'Direction (v)', 'Keep logs for 180 days in India', 'security',
      'Enable logs of all ICT systems and keep them securely for a rolling 180 days within Indian jurisdiction.'),
    c('d6', 'Direction (vi)', 'Subscriber records for cloud, VPN and data centre providers', 'retention',
      'Data centres, VPS, cloud and VPN providers must keep validated subscriber details for 5 years after cancellation.'),
  ],
}

export const rbi: Framework = {
  id: 'rbi',
  name: 'Reserve Bank of India directions (data, IT and outsourcing)',
  shortName: 'RBI',
  jurisdiction: 'IN',
  kind: 'directions',
  description:
    'RBI rules that sit on top of DPDP for banks, NBFCs, payment system operators and lenders. RBI reissues directions often — check the current Master Directions before relying on an entry.',
  requirements: [
    b('payment_data', 'Storage of Payment System Data (2018)', 'Payment data stored only in India', 'transfers',
      'Store the entire payment transaction data only in India. A foreign leg may be processed abroad but must be brought back and deleted from foreign systems within the allowed time.'),
    b('it_governance', 'MD on IT Governance, Risk, Controls and Assurance (2023)', 'IT governance and cyber risk', 'security',
      'Board-level IT strategy committee, a CISO, an information security policy, risk assessments, regular audits and business continuity for regulated entities.'),
    b('cyber_reporting', 'RBI cyber incident reporting', 'Report cyber incidents to RBI within 6 hours', 'breach',
      'Report unusual cyber security incidents to the RBI within 6 hours of detection, alongside the CERT-In report.'),
    b('it_outsourcing', 'MD on Outsourcing of IT Services (2023)', 'IT outsourcing risk management', 'vendors',
      'Due diligence on IT service providers, contracts giving RBI and the entity audit and access rights, and an exit plan; the entity stays accountable.'),
    b('digital_lending', 'RBI (Digital Lending) Directions 2025', 'Digital lending data rules', 'consent',
      'Collect only the data needed, with explicit consent for a specific purpose; no access to phone contacts or media; store data in India; let borrowers revoke consent and have data deleted.'),
  ],
}

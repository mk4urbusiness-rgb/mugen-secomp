// Seeded contract texts for the demo (used by the server seeds of vendors and contracts).

export const AMPLIO_DPA_TEXT = `AMPLIO ANALYTICS INC. — DATA PROCESSING ADDENDUM (version 3.2, September 2026)
This Data Processing Addendum ("DPA") forms part of the Amplio Subscription Agreement between Amplio Analytics Inc. ("Amplio") and the customer named in the Order Form ("Customer").
1. Scope. Amplio processes Customer Personal Data to provide the Amplio product analytics service. Annex 1 (Description of Processing) sets out the subject matter, duration, nature and purpose of the processing, the types of personal data and the categories of data subjects.
2. Instructions. Amplio will process Customer Personal Data only on the documented instructions of Customer, including the configuration of the Amplio SDK, unless the law requires otherwise.
3. Personnel. Amplio ensures that its personnel who access Customer Personal Data are bound by a duty of confidentiality.
4. Security. Amplio implements the technical and organisational measures described in Annex 2, including encryption of data in transit and at rest.
5. Service providers. Amplio may use third-party service providers to help it deliver and support the Service. Amplio remains responsible for its service providers.
6. Data subject requests. Amplio will assist Customer, through the deletion and export APIs, in responding to data subject requests.
7. Assistance. Amplio will provide reasonable assistance with data protection impact assessments and consultations with supervisory authorities, at Customer's cost.
8. Security incidents. Amplio will notify Customer of a Personal Data Breach without undue delay and in any event within 72 hours after confirming it.
9. Return and deletion. Within 90 days after the end of the Agreement, Amplio will delete or return Customer Personal Data, unless the law requires it to keep a copy.
10. Audits. Amplio will make its most recent SOC 2 Type II report available once a year in lieu of audits. On-site audits and inspections are not permitted.
11. International transfers. Customer Personal Data is processed in the United States. For transfers from the EEA, the Standard Contractual Clauses (Module Two) are incorporated into this DPA.
12. Liability. Each party's total aggregate liability under this DPA shall not exceed the fees paid by Customer in the twelve (12) months before the event giving rise to the claim.`

/** A DPA that passes the whole playbook (used for signed DPAs). */
export function fullDpaText(vendorName: string, customerName: string, extra = ''): string {
  return `DATA PROCESSING AGREEMENT between ${customerName} ("Controller") and ${vendorName} ("Processor")
1. Description of processing. Annex 1 sets out the subject matter, duration, nature and purpose of the processing, the types of personal data and the categories of data subjects.
2. Instructions. The Processor shall process Personal Data only on the documented instructions of the Controller, including with regard to international transfers.
3. Confidentiality. Persons authorised to process the Personal Data are bound by an obligation of confidentiality.
4. Security. The Processor shall implement the technical and organisational measures in Annex 2, including encryption, access control and logging.
5. Sub-processors. The Processor shall not engage a sub-processor without the Controller's prior written authorisation. It shall give 30 days' notice of intended changes, and the Controller has a right to object.
6. Data subject requests. The Processor shall assist the Controller in responding to data subject requests.
7. Assistance. The Processor shall assist the Controller with security, breach notification, data protection impact assessments and prior consultation (Articles 32 to 36).
8. Personal data breaches. The Processor shall notify the Controller of any personal data breach without undue delay and in any event within 24 hours.
9. End of services. On termination the Processor shall delete or return all Personal Data within 30 days and certify deletion in writing.
10. Audits. The Processor shall make available all information necessary to demonstrate compliance and allow audits, including inspections.
11. International transfers. Transfers outside the country of origin rely on the Standard Contractual Clauses (Module Two) or another valid mechanism.
12. DPDP Act. For digital personal data of people in India, the Processor acts as Data Processor under the Digital Personal Data Protection Act, 2023 and maintains reasonable security safeguards.
13. Liability. A separate limitation of liability of three times the annual fees applies to breaches of this Agreement; it does not apply to regulatory fines caused by the Processor.${extra ? '\n' + extra : ''}`
}

/** The text a vendor's own DPA might have when only the file name was given in the demo. */
export function vendorTemplateDpa(vendorName: string): string {
  return `${vendorName.toUpperCase()} — CUSTOMER DATA PROCESSING ADDENDUM
1. Annex 1 describes the processing: subject matter, nature and purpose, categories of data subjects and types of data.
2. ${vendorName} processes customer data only on the documented instructions of the customer.
3. Staff with access are bound by confidentiality obligations.
4. ${vendorName} maintains the technical and organisational measures listed in its security whitepaper, including encryption at rest.
5. ${vendorName} uses the sub-processors listed on its website and gives 30 days' notice of changes; the customer has a right to object.
6. ${vendorName} will assist the customer with data subject requests and with data protection impact assessments.
7. ${vendorName} will notify the customer of a personal data breach without undue delay and within 48 hours.
8. On termination ${vendorName} will delete or return customer data within 30 days and certify deletion on request.
9. ${vendorName} provides audit reports and allows audits by an independent auditor once a year.
10. International transfers rely on the standard contractual clauses (Module Two).
11. Liability is subject to the limitation of liability in the main agreement.`
}

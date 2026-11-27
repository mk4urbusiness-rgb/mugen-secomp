import type { TrainingModule } from '../types'

const m = (mod: TrainingModule): TrainingModule => ({ ...mod, body: mod.body.trim() })

export const trainingModules: TrainingModule[] = [
  m({
    key: 'privacy_basics',
    title: 'Privacy basics for everyone',
    audience: ['all'],
    minutes: 15,
    summary: 'What personal data is, why it matters, and the everyday habits that keep it safe.',
    body: `
## What is personal data?
Personal data is any information about a person who can be identified — directly, like a name or phone number, or indirectly, like a device ID, a customer number or a combination of details. Some data is **sensitive**: health, reproductive health, biometrics, sex life, religion, financial details and government IDs such as Aadhaar. Mishandling it can cause real harm, so it needs extra care.

## Why it matters
People trust us with their information. Laws in India (the DPDP Act), the EU and the UK (the GDPR) set clear rules, and the penalties are serious — up to ₹250 crore in India, or 4% of worldwide turnover in the EU. More importantly, a leak can embarrass, endanger or discriminate against real people.

## The principles in plain words
- **Only collect what you need.** If a form works without a field, remove it.
- **Use data only for the reason it was collected.** Data collected for support is not for marketing.
- **Keep it accurate.** Fix errors when people tell you.
- **Do not keep it forever.** Follow the retention schedule.
- **Keep it secure.** Share it only with people who need it for their job.

## Everyday habits
1. Lock your screen when you step away.
2. Use approved tools only — no personal email, WhatsApp or personal drives for work data.
3. Never paste personal data into public AI chatbots.
4. Check recipients before you send an email with an attachment.
5. If something goes wrong — a lost laptop, a wrong email, a suspicious link — report it to the privacy team at once. Speed matters: some regulators must be told within 6 hours.

## Who to ask
The privacy team and our Data Protection Officer are here to help. Asking first is always better than guessing.
`,
    quiz: [
      { q: 'Which of these is personal data?', options: ['A customer number linked to an account', 'The company\'s annual revenue', 'An anonymous count of website visits', 'The office address'], answer: 0 },
      { q: 'Which is an example of sensitive data?', options: ['Job title', 'Menstrual cycle information', 'Company email domain', 'Preferred language'], answer: 1 },
      { q: 'A colleague asks you to share a customer list over WhatsApp. What should you do?', options: ['Send it, they are a colleague', 'Use an approved tool, and only if they need it for their job', 'Send a screenshot instead', 'Email it to their personal address'], answer: 1 },
      { q: 'You emailed a file with customer data to the wrong person. What now?', options: ['Wait and see if they reply', 'Delete the sent email and forget it', 'Report it to the privacy team immediately', 'Ask the recipient to ignore it and do nothing else'], answer: 2 },
      { q: 'Data collected for customer support can be used for:', options: ['Any marketing campaign', 'Support, and other purposes only if the notice and lawful basis allow it', 'Selling to partners', 'Training any AI model'], answer: 1 },
    ],
  }),
  m({
    key: 'dpdp_essentials',
    title: "India's DPDP Act: what changes for you",
    audience: ['all'],
    minutes: 15,
    summary: 'The Digital Personal Data Protection Act 2023 and the 2025 Rules, and what they mean for daily work.',
    body: `
## The law in one paragraph
The Digital Personal Data Protection Act 2023 and the DPDP Rules 2025 govern digital personal data in India. They apply to us as a **Data Fiduciary** — the organisation that decides why and how data is processed. Most duties apply from **13 May 2027**, and the Data Protection Board of India can impose penalties of up to ₹250 crore.

## Consent and notice
We may process personal data only with **consent** or for a **legitimate use** listed in the law, such as employment or a medical emergency. Consent must be free, specific, informed and given by a clear action — no pre-ticked boxes. Every consent request comes with a **notice** that lists the data, the purpose, and how to withdraw consent, exercise rights and complain. People can read it in English or any of the 22 scheduled languages. **Withdrawing consent must be as easy as giving it.**

## Children
Anyone under 18 is a child. We need **verifiable consent from a parent**, and we must never track children or target ads at them.

## Rights of Data Principals
People can ask for a summary of their data, have it corrected or erased, raise a grievance and nominate someone to act for them. We publish how to do this and answer within the period we promise (never more than 90 days).

## Security and breaches
We must keep **reasonable security safeguards** — encryption, access control, logs kept for a year, backups. If a breach happens, we tell the **Board and every affected person without delay**, with a detailed report to the Board within 72 hours. CERT-In must still be told within 6 hours.

## Erasure
When the purpose is over or consent is withdrawn, the data must be erased — by us and by our vendors.

## Your part
Follow the notices and consent settings, never reuse data for a new purpose without checking, and report incidents immediately.
`,
    quiz: [
      { q: 'From when do most DPDP duties apply?', options: ['13 November 2025', '13 May 2027', '1 January 2026', 'They already all apply'], answer: 1 },
      { q: 'Under DPDP, who is a child?', options: ['Anyone under 13', 'Anyone under 16', 'Anyone under 18', 'Anyone still in school'], answer: 2 },
      { q: 'How easy must withdrawing consent be?', options: ['As easy as giving it', 'It needs a written letter', 'Only possible once a year', 'Only through customer care calls'], answer: 0 },
      { q: 'After a personal data breach, who must be told under DPDP?', options: ['Nobody, unless it is large', 'Only the police', 'The Data Protection Board and each affected person', 'Only our insurer'], answer: 2 },
      { q: 'Which of these is NOT allowed for children\'s data?', options: ['Asking a parent for consent', 'Targeted advertising', 'Providing the service', 'Keeping the data secure'], answer: 1 },
    ],
  }),
  m({
    key: 'gdpr_essentials',
    title: 'GDPR for teams handling EU and UK data',
    audience: ['support', 'engineering', 'marketing', 'managers'],
    minutes: 15,
    summary: 'The EU and UK GDPR rules that matter when you work with data about people in Europe.',
    body: `
## When the GDPR applies to us
The GDPR applies to us when we offer goods or services to people in the EU, or track their behaviour — even from India. The UK has its own version, the UK GDPR, which since 2026 differs in some details. Fines can reach €20 million or 4% of worldwide turnover.

## Six lawful bases
Every use of EU or UK personal data needs one of six lawful bases: **consent, contract, legal obligation, vital interests, public task or legitimate interests**. Health data and other special categories need an extra condition, usually **explicit consent**. The basis is chosen before processing starts and written in our register.

## Transparency
People must get a clear privacy notice that explains who we are, why we use their data, who receives it, which countries it goes to, how long we keep it and what their rights are. In 2026 EU regulators are running a coordinated check of exactly these notices.

## Individual rights
People can ask to **access, correct, erase, restrict, port or object** to the use of their data, and challenge automated decisions. We answer within **one month**. In the UK the clock pauses while we wait for ID, and people can now complain to us directly; we acknowledge complaints within 30 days.

## Transfers
Sending EU data to India or the US is a **transfer**. It needs an adequacy decision or Standard Contractual Clauses with a transfer impact assessment. Never move EU data to a new tool without checking with the privacy team.

## Breaches
Notifiable breaches go to the supervisory authority within **72 hours** — and the clock starts when we become aware. Report anything suspicious immediately.

## Cookies and marketing
Non-essential cookies and marketing emails need consent (the UK now allows analytics cookies with an easy opt-out).
`,
    quiz: [
      { q: 'An Indian company tracks the behaviour of EU website visitors. Does the GDPR apply?', options: ['No, the company is in India', 'Yes, monitoring people in the EU brings it in', 'Only if it has an EU office', 'Only for EU citizens living in India'], answer: 1 },
      { q: 'How many lawful bases does the GDPR list?', options: ['Two', 'Four', 'Six', 'Ten'], answer: 2 },
      { q: 'How long do we normally have to answer a GDPR access request?', options: ['7 days', 'One month', '90 days', 'There is no limit'], answer: 1 },
      { q: 'What does moving EU customer data to a server in India need?', options: ['Nothing', 'A transfer mechanism such as SCCs plus a transfer impact assessment', 'A verbal agreement', 'Only encryption'], answer: 1 },
      { q: 'Within how many hours must a notifiable breach reach the supervisory authority?', options: ['6', '24', '72', '96'], answer: 2 },
    ],
  }),
  m({
    key: 'breach_spotting',
    title: 'Spotting and reporting a data breach',
    audience: ['all'],
    minutes: 10,
    summary: 'What counts as a breach, what to do in the first minutes, and why the clocks are so short.',
    body: `
## What is a personal data breach?
A breach is any security incident that leads to personal data being **lost, destroyed, changed, disclosed or accessed without permission** — accidentally or deliberately. It is not only hackers. Common examples:
- An email with customer data sent to the wrong person.
- A lost or stolen laptop or phone.
- A cloud storage bucket or shared link left open to the internet.
- A colleague looking at records they have no reason to see.
- Ransomware locking a system that holds patient or customer data.
- A vendor telling us their systems were compromised.

## Why speed matters
The clocks are short, and they start when we **become aware** — not when the investigation finishes:
- **CERT-In:** 6 hours for reportable cyber incidents.
- **RBI:** 6 hours for regulated entities.
- **EU and UK regulators:** 72 hours.
- **Data Protection Board of India:** without delay, then a detailed report within 72 hours.

A few hours of silence can be the difference between a well-handled incident and a regulatory failure.

## What to do in the first minutes
1. **Report it** to the privacy or security team straight away, using the incident channel. If in doubt, report — a false alarm costs nothing.
2. **Do not try to investigate alone**, and do not delete emails, files or logs; they are evidence.
3. **Contain it if you safely can** — for example, recall the email or ask the recipient to delete it, or disconnect an infected laptop from the network.
4. **Write down what you know**: what happened, when, what data and how many people.

## What happens next
The response team assesses the risk, notifies regulators and the people affected where required, and records every breach in the breach register — even those that do not need to be reported.
`,
    quiz: [
      { q: 'Which of these is a personal data breach?', options: ['A customer changes their address', 'A laptop with patient records is stolen', 'A planned system upgrade', 'A user forgets their password'], answer: 1 },
      { q: 'When does the breach clock start?', options: ['When the investigation is complete', 'When we become aware of the breach', 'When the regulator asks', 'At the end of the month'], answer: 1 },
      { q: 'How fast must reportable cyber incidents reach CERT-In?', options: ['6 hours', '24 hours', '72 hours', '7 days'], answer: 0 },
      { q: 'You think you might have caused a breach but are not sure. What should you do?', options: ['Wait until you are sure', 'Report it now', 'Delete the evidence', 'Fix it quietly yourself'], answer: 1 },
      { q: 'Which should you NOT do after spotting a breach?', options: ['Report it', 'Write down what you know', 'Delete the logs and emails involved', 'Disconnect an infected laptop'], answer: 2 },
    ],
  }),
  m({
    key: 'handling_requests',
    title: 'Handling privacy requests',
    audience: ['support', 'privacy_team'],
    minutes: 12,
    summary: 'How to recognise, verify and route requests to access, correct or erase personal data.',
    body: `
## Recognising a request
People rarely say "I am exercising my right of access under Article 15". A privacy request can arrive by email, chat, phone or social media, in any words:
- "What information do you have about me?" — **access**
- "My date of birth is wrong." — **correction**
- "Please delete my account and everything about me." — **erasure**
- "Stop using my data for marketing." — **objection** or **withdrawal of consent**
- "I want my data to move to another app." — **portability**
- "I'm unhappy with how you used my data." — a **grievance or complaint**

## What to do
1. **Log it the same day** in the privacy request tool, or forward it to the privacy team. The deadline starts when we receive it, not when it reaches the right person.
2. **Verify identity proportionately.** Usually a one-time code to the email or phone we already hold is enough. Do not ask for more than you need, and never ask for a full Aadhaar number.
3. **Do not promise** what you cannot deliver — for example, we may have to keep some records for tax or legal reasons.

## Deadlines
- **EU and UK:** one month (extendable by two months for complex cases if we explain in time). In the UK the clock pauses while we wait for ID.
- **India:** the period we publish — never more than 90 days.

## Good replies
A good reply is clear, complete and kind. It includes what we did, anything we could not do and why, and our privacy contact. It also says how to complain — first to our grievance officer, then to the regulator (the Data Protection Board of India or an EU or UK authority).

## Watch out for
Requests made on behalf of someone else need proof of authority. Requests from a parent about a child, and requests from nominees under DPDP, go to the privacy team.
`,
    quiz: [
      { q: 'A customer writes "What do you know about me?" What kind of request is it?', options: ['A complaint', 'An access request', 'A marketing opt-in', 'Not a privacy request'], answer: 1 },
      { q: 'When does the deadline start?', options: ['When the privacy team reads it', 'When we receive the request', 'After identity is verified, always', 'At the start of next month'], answer: 1 },
      { q: 'Which identity check is proportionate for most requests?', options: ['A full copy of the Aadhaar card', 'A one-time code to the email or phone we hold', 'An in-person visit', 'A notarised letter'], answer: 1 },
      { q: 'What is the maximum response time under DPDP?', options: ['30 days', '45 days', '90 days', '1 year'], answer: 2 },
      { q: 'What should every reply include?', options: ['Only a reference number', 'Our privacy contact and how to complain', 'A marketing offer', 'Nothing beyond the data'], answer: 1 },
    ],
  }),
  m({
    key: 'privacy_by_design',
    title: 'Privacy by design for product and engineering',
    audience: ['engineering', 'product'],
    minutes: 15,
    summary: 'Building privacy into features from the first sketch: minimisation, defaults, security and deletion.',
    body: `
## The idea
GDPR Art. 25 and DPDP s.8(4) expect privacy to be **designed in**, not bolted on. It is also cheaper: fixing a data model after launch costs far more than getting it right in the design review.

## Questions to ask at design time
1. **Do we need this data at all?** Every field has a purpose in the register. If not, drop it.
2. **Can we use less?** Age range instead of date of birth; city instead of GPS; a token instead of an Aadhaar number.
3. **Who needs access?** Default to least privilege. Support should not see clinical notes they do not need.
4. **How long do we keep it?** Build deletion into the feature — a scheduled job, not a someday ticket. Include backups and vendor copies.
5. **Where does it go?** New SDKs, analytics tools and AI APIs are often new vendors and cross-border transfers. Check with the privacy team first.
6. **Is it sensitive?** Health, reproductive health, biometrics and children's data need extra safeguards and often a DPIA.

## Defaults that protect people
- Optional sharing and marketing are **off by default**.
- Tracking SDKs load **only after consent**.
- For child accounts, there is **no behavioural tracking or targeted advertising** at all.
- Profiles are private unless the user chooses otherwise.

## Engineering safeguards
Encrypt in transit and at rest. Mask identifiers in logs. Keep access logs for at least a year, with a copy in India. Never use production personal data in test environments without approval and masking. Store secrets in a vault, not in code.

## AI features
If a feature uses AI to make or support decisions about people, it needs an entry in the AI inventory, human oversight and a clear statement to users. Customer data must not be sent to AI vendors that train on it.

## When to call the privacy team
New data categories, new vendors, new countries, profiling or automated decisions, children, or anything that "feels creepy" — call early.
`,
    quiz: [
      { q: 'Which design choice best follows data minimisation?', options: ['Collect date of birth just in case', 'Use an age range when that is all the feature needs', 'Store every field the API returns', 'Keep GPS location for all users'], answer: 1 },
      { q: 'When should tracking SDKs load?', options: ['Always, on app start', 'Only after the user consents', 'Only on weekends', 'Only for paying users'], answer: 1 },
      { q: 'How should deletion be handled for a new feature?', options: ['Add a ticket for later', 'Build it in from the start, including backups and vendors', 'Rely on users to delete their own data', 'Never delete anything'], answer: 1 },
      { q: 'Adding a new analytics SDK that sends data to the US is:', options: ['Just a library update', 'A new vendor and a cross-border transfer to check with privacy', 'Fine if it is free', 'Only a performance concern'], answer: 1 },
      { q: 'What is the default for child accounts?', options: ['Same as adults', 'No behavioural tracking or targeted ads', 'Ads allowed with parental consent only', 'Tracking on, marketing off'], answer: 1 },
    ],
  }),
]

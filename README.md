# Secomp demo

Secomp is a privacy-compliance workspace for a consulting firm and its clients. It covers the **EU GDPR** and **India's DPDP Act** (plus UK GDPR, CERT-In, RBI, SPDI, the EU AI Act and ISO 27001/27701/42001 and SOC 2 as extras). It follows a client through five phases:

| Phase | What happens | Where in the app |
| :--- | :--- | :--- |
| 1 · Scope | Work out which laws apply, appoint the right people, set up governance | Setup, Which laws apply, Appointments, RACI chart, Steering committee, Risk register, Roadmap |
| 2 · Discover & assess | Find the personal data, record every process, map transfers, assess risk and vendors | Gap assessment, Inventory, Discovery, Register (ROPA), Data flows, Transfer register, DPIAs, Vendors, AI systems |
| 3 · Design | Write the paperwork | Policies & standards, Privacy notices, Contracts, SCC assembler |
| 4 · Operate | Run privacy every day | Privacy requests, Incidents and breaches, Consent & cookies, Retention & safeguards, Privacy by design, Training & awareness |
| 5 · Assure | Prove it works and keep up with the law | Checks, Board report, Audits, Regulator pack, Certification, Law updates |

Throughout: **rules calculate, AI drafts, people decide.** Every AI draft is labelled and needs someone to accept it.

This is a **demo**, not a product. It runs on your computer, needs no internet once installed, and comes filled with three made-up clients so every screen has something to show:

- **Nirvaya Health** — a women's-health app company in Pune with users in India and the EU. The full story: 7 register entries at different stages, transfers to the US, a live breach, privacy requests, audits and more.
- **Kaveri Lifeline Hospitals** — a Bengaluru hospital group with a Frankfurt liaison office (lighter data).
- **Peridot Credit** — a cloud lender that has only half-finished setup (minimal data, shows the empty states).

## Run it

### What you need

- **[Bun](https://bun.sh) 1.4 or later.** The app and its database (Bun's built-in SQLite) both run on Bun, so nothing else needs installing.

  ```bash
  curl -fsSL https://bun.sh/install | bash   # macOS / Linux
  # Windows: powershell -c "irm bun.sh/install.ps1 | iex"
  bun --version                              # should print 1.4.x or later
  ```
- **Git**, to clone the repository.
- **No API key.** AI is mocked by default. See *Settings* to turn on live AI.

### Start

```bash
git clone https://github.com/mk4urbusiness-rgb/mugen-secomp.git
cd mugen-secomp
bun install
bun run dev
```

Then open **http://localhost:3000** and sign in as **admin@secomp.demo** with password **demo**. The sign-in page also has a one-click card for every demo user (see *Demo users* below). The first start creates the demo data in `data/secomp.sqlite`, which takes about a second.

| Command | What it does |
| :--- | :--- |
| `bun run dev` | Starts the demo on port 3000 with hot reload. Creates the demo data if the database is empty. |
| `bun run start` | The same without hot reload. |
| `bun run seed` | Wipes the database and creates fresh demo data. Run it with the server stopped. |

### Settings

All of these environment variables are optional.

| Variable | Default | What it does |
| :--- | :--- | :--- |
| `PORT` | `3000` | The port to listen on. |
| `SECOMP_DB` | `data/secomp.sqlite` | Where the database file is kept. |
| `SECOMP_AI` | mock | Set to `live` to call Claude. Without it, AI buttons return built-in sample drafts, which is free and works offline. |
| `ANTHROPIC_API_KEY` | none | Required when `SECOMP_AI=live`. |
| `SECOMP_AI_MODEL` | `claude-sonnet-5-5` | The model used in live mode. |

```bash
SECOMP_AI=live ANTHROPIC_API_KEY=sk-ant-... PORT=4000 bun run dev
```

### Reset before a demo

To start over while the app is running, open the sign-in page (user menu → **Switch demo user**) and press **Reset demo data** at the bottom. Do this before a demo: the seeded dates (for example the breach that started "5 hours ago" and its 6-hour CERT-In clock) are set relative to the moment the data is created.

### Troubleshooting

| Problem | Fix |
| :--- | :--- |
| `bun: command not found` | Install Bun (above), then open a new terminal so your `PATH` picks it up. |
| `EADDRINUSE` / port already in use | Something else is on port 3000. Run `PORT=3001 bun run dev`. |
| Screens are empty or the dates look stale | Reset the demo data (above), or stop the server and run `bun run seed`. |
| Live AI isn't being used | Both `SECOMP_AI=live` and `ANTHROPIC_API_KEY` must be set. The start-up line shows `AI mock` or `AI live`. Any API error falls back to the sample draft. |

`node_modules/`, `.env`, the `data/` folder and every `*.sqlite` file are git-ignored. They are created on your machine.

## Demo users

Every password is `demo`, and the sign-in page has one-click cards for everyone.

| Who | Email | Role |
| :--- | :--- | :--- |
| Midhun | admin@secomp.demo | Firm admin at Secomp Advisory (sees every client, the firm console and the law desk) |
| Anil Kumar | anil@secomp.demo | Consultant at Secomp Advisory (primary consultant for Nirvaya and Kaveri) |
| Ananya Iyer | ananya@nirvaya.demo | Nirvaya — privacy manager and DPO |
| Rhea Dsouza | rhea@nirvaya.demo | Nirvaya — privacy analyst |
| Imran Qureshi | imran@nirvaya.demo | Nirvaya — internal auditor |
| Vikram Sethi | vikram@nirvaya.demo | Nirvaya — CEO (signs records, reads the board report) |
| Dr. Lakshmi Rao | lakshmi@kaveri.demo | Kaveri — privacy manager (Chief Privacy Officer) |
| Neha Sharma | neha@peridot.demo | Peridot — privacy manager (Head of Compliance) |

People without an account (department heads, process owners, vendors, signers, employees) never sign in. They get a **private link** by email. In the demo every email lands in the **Mailbox** (top right), and the code they are asked for is always shown on screen: **246810** (any 6 digits work).

## Guided tour (about 25 minutes)

Sign in as **Ananya Iyer** unless a step says otherwise. Sidebar items are grouped by phase. Start from fresh demo data (see "Run it").

### Phase 1 · Scope — which laws apply and who is responsible

1. **Sign in.** Open http://localhost:3000 and click the **Ananya Iyer** card. **Home** shows how far Nirvaya is in each of the five phases, the DPDP countdown to 13 May 2027 and the most urgent **Next steps**. The numbers next to each phase in the sidebar (for example `5/7`) are that phase's checklist.
2. **Which laws apply.** Sidebar → **Which laws apply**. In the entity × law matrix, click **Likely** under **GDPR**: a panel explains why (the app is offered to and tracks people in the EU, Art. 3(2)), the legal basis, the exact answers that triggered it, and lets legal override the result with a reason. The **Questions** tab shows the 30 answers behind it.
3. **Appointments.** Sidebar → **Appointments**. The EU representative is required (GDPR Art. 27, because Nirvaya has no EU office) but not appointed yet, which is why phase 1 is not complete.

### Phase 2 · Discover & assess — find the data and record every process

4. **Discovery.** Sidebar → **Discovery** → **Pune office file server — first scan** → **Cluster with AI**. The scanner report holds only where, what kind and how many (for example 626 Aadhaar numbers on the office file server), never the values; AI groups the loose findings into clusters, each with a suggested system and register entry for you to accept or reject. Back on **Discovery**, scroll to **Try the detector** and paste any text: Aadhaar, PAN, card and IBAN numbers are recognised by their check digits.
5. **Gap assessment.** Sidebar → **Gap assessment** → **Privacy gap assessment 2026** → **Show them** (3 AI results are waiting for review) → click a control. The drawer shows which GDPR, DPDP and ISO requirements the one control covers; **Save & assess with AI** proposes scores that a person accepts or overrides. Try the **By law** and **Heat map** tabs.
6. **The register.** Sidebar → **Register (ROPA)** → **In-app analytics** (NV-02) → **Evaluation** tab. "Approval is blocked by 4 items": the CrashLens transfer breaks the CERT-In rule on keeping logs in India, the EU → US transfer has no assessment conclusion, an AI-suggested risk is unreviewed, and Imran's audit finding is still open. Rules decide this, not AI.
7. **Private links (no accounts).** Click **Mailbox** in the top bar → the email *Fill in the record "NV-02 In-app analytics"* → **Open the private link** → click the demo code **246810** → **Continue**. You are now Sahil, the process owner: he sees only this record, its questionnaire and the auditor's question. In the Mailbox, the email *Your department's records: Growth & Analytics* opens the department head's page, where **Allocate** hands NV-08 to someone in the team.
8. **Close a blocker.** Back in NV-02 → **Evaluation**, press **Open** next to the Germany → United States transfer. The transfer impact assessment has an AI draft in the EDPB structure, but the conclusion is "your words, not the model's": write a sentence or two, pick a **Residual risk**, press **Conclude the TIA**. NV-02 now shows "blocked by 3 items".
9. **DPIAs and vendors.** Sidebar → **DPIAs** → **In-app analytics** shows the screening score, the 11-step process and the EDPB-style document. Sidebar → **Vendors** → **Amplio Analytics Inc.**: the tier is explained rule by rule, and the **Questionnaire** tab shows the vendor's half-finished answers sent through its own link. **CrashLens Inc.** → **Documents** shows an AI review of its SOC 2 report.

### Phase 3 · Design — the paperwork, drafted from the register

10. **Notices, policies, contracts.** Sidebar → **Privacy notices** → **Privacy notice for app users**. It is flagged **Out of date** because the register changed after it was published (the reasons are listed). Press **Generate from the register** → **Generate**: version 3 is drafted from the activities, vendors, transfers and retention periods, with ⚠ marks wherever the register has a gap, and a checklist against GDPR Arts 13–14 and DPDP Rule 3. Approval stays blocked until every ⚠ is resolved. **Public page** shows the live version, also in Hindi. Then: **Policies & standards** → **Draft my policies**, and **Contracts** → **Amplio Data Processing Addendum v3.2** → **Review with AI** (missing and weak Art. 28 clauses, with suggested wording).

### Phase 4 · Operate — privacy every day

11. **A breach in progress.** Sidebar → **Incidents and breaches** → **CrashLens reports exposed crash logs**. The clock board counts down each deadline: CERT-In within 6 hours, the EU authority within 72 hours, while the DPDP Board clocks show "Not in force yet" until 13 May 2027. Press **High risk — tell them**, give a reason and **Save**: the clock for telling users starts. **Draft** on any card writes the notice (users can get theirs in German, Hindi, Marathi…).
12. **Privacy requests.** Sidebar → **Privacy requests** → **NV-DSR-0144** (an erasure request from Germany, GDPR one-month clock). The AI-drafted answer is waiting: **Approve** → **Send response (secure link)**. In the **Mailbox**, open *the answer to your request NV-DSR-0144* → **Open**: the requester's one-time, code-protected download page.
13. **Proof of consent and deletion.** Sidebar → **Consent & cookies** → **Consent ledger** → **Verify integrity** (every entry carries the hash of the one before) → **Tamper one entry (demo)** → **Tamper with an entry** → **Verify integrity** again: the chain is broken at entry #18. **Undo the tampering** repairs it. Then **Retention & safeguards** → **App events and cycle statistics** → **Dry run** lists what would be removed, without changing anything.

### Phase 5 · Assure — prove it and keep up with the law

14. **Checks and reports.** Sidebar → **Checks** → **Run all checks now**: five live tests (for example "No trackers fire before consent") plus every module's checklist; failures can become tasks. **Board report** → **Write board narrative with AI** (the privacy team edits and approves before the board sees it). **Regulator pack** → **Build regulator pack**: one report with everything, where anything unsigned or unpublished is marked DRAFT.

### The other people

15. **The CEO signs.** Open the user menu (top right) → **Switch demo user** → **Vikram Sethi** → **Register (ROPA)** → **India newsletter** (NV-05) → **Sign now** → type a short statement → **Sign**. The signature stores a fingerprint of the record; any later edit shows as "signed, then edited" (see NV-01).
16. **The firm.** **Switch demo user** → **Midhun**. **Overview** compares all three clients phase by phase, **Work queue** lists every client's open work, and **Law updates** → **Review** on the DPDP (Removal of Difficulties) Order shows the AI triage and the proposed law-library change, which only Midhun can **Accept** and then **Publish release** to the affected clients.
17. **Outside the workspace.** Open the privacy centre at http://localhost:3000/p/nirvaya (request portal, notices, the demo website with the live cookie banner) and the employee portal at http://localhost:3000/e/nirvaya (sign in as `meera.kulkarni@nirvaya.demo`, code 246810: training with a quiz and certificate, policies to accept, raise a concern).

Want a lighter client? Sign in as **Neha Sharma** (Peridot Credit): setup stopped at question 5 of 12, so **Setup** continues the one-question-per-screen wizard and shows the workspace being set up.

## Pages outside the workspace

| Page | Who sees it | Address |
| :--- | :--- | :--- |
| Privacy centre | Anyone | http://localhost:3000/p/nirvaya |
| Make a privacy request | App users | http://localhost:3000/p/nirvaya/request |
| Check a request | App users | http://localhost:3000/p/nirvaya/request-status |
| Privacy notice (English, Hindi, version history) | Anyone | http://localhost:3000/p/nirvaya/notice?audience=app_users (add `&lang=hi` for Hindi) |
| Demo website with the live cookie banner | Website visitors | http://localhost:3000/p/nirvaya/consent-demo |
| Employee portal | Nirvaya staff | http://localhost:3000/e/nirvaya (sign in with any staff email, e.g. `meera.kulkarni@nirvaya.demo`, code 246810) |
| Private links | Department heads, process owners, vendors, signers, system owners | Open them from the **Mailbox** (`/outbox`) |
| Firm console | Midhun and Anil | http://localhost:3000/firm |

Shortcuts for walkthroughs: `/l/<token>?code=246810` skips the code screen of a private link, and `/e/nirvaya?as=meera.kulkarni@nirvaya.demo` signs an employee straight in.

## Known demo limits

- **AI is simulated.** Every "with AI" button returns a believable draft built from the client's own records, after a short pause. Nothing is sent anywhere. A live mode exists (`SECOMP_AI=live` and `ANTHROPIC_API_KEY`) but has not been tested.
- **No real email, scanning or integrations.** Emails go to the Mailbox. Scan reports, Jira/GitHub tickets, webhooks, connectors and e-signatures are simulated inside the app. Uploaded files keep only their name.
- **No real security.** Passwords are all `demo`, any 6-digit code is accepted, and roles are only lightly enforced. Do not put real data in it.
- **Dates move.** The demo data is dated relative to when it was created, so countdowns run out after a while (the CERT-In clock on the open breach has about an hour). Reset the data before showing it.
- **The law library is fixed** at version 2026.10. "Law updates" records and publishes changes, but does not rewrite the library. The legal text and rules are demo content and need a lawyer's review before real use.
- **Translations are partly mocked.** The Hindi app-users notice is a full translation; other AI translations only translate headings and standard wording.
- **Single computer, single file.** All data lives in one SQLite file (`data/secomp.sqlite`). Delete it, or run `bun run seed`, to start again.
- Peridot Credit is deliberately almost empty, to show what a new client sees.

## Project layout

- `server/` — Bun server: `core/` (store, API, links, mailbox, mock AI), `catalog/` (the law library), `modules/` (one file per module), `seed/` (demo data).
- `web/` — React app: `ui/` (component kit), `shell/` (layouts, link pages, public pages, employee portal), `pages/` (core pages), `modules/` (one folder per module).
- `docs/DEMO.md` — how the demo is built; `docs/MODULES.md` — what each module does.

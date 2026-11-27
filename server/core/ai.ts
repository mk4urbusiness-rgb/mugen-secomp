// AI helper. Mock by default: waits 300–700 ms and returns the module's fallback() draft.
// Live mode (SECOMP_AI=live and ANTHROPIC_API_KEY set) calls Claude through the Anthropic SDK;
// any error falls back to the mock draft. Every call writes an `ai_usage` record.
import { isSeeding, store } from './store'
import { sleep } from './util'

export const AI_MODEL = process.env.SECOMP_AI_MODEL || 'claude-sonnet-5-5'

export function aiLive(): boolean {
  // Seeding always uses the demo drafts (fast, free, repeatable).
  return process.env.SECOMP_AI === 'live' && !!process.env.ANTHROPIC_API_KEY && !isSeeding()
}

const DEFAULT_SYSTEM =
  'You are the drafting assistant inside Secomp, a GDPR and India DPDP privacy-compliance workspace. ' +
  'Write in plain, specific language for a privacy team. Use the facts given; do not invent laws or numbers. ' +
  'Keep drafts concise and practical. Use Markdown headings and lists where helpful.'

let clientPromise: Promise<any> | null = null
async function getClient() {
  if (!clientPromise) {
    clientPromise = import('@anthropic-ai/sdk').then((m: any) => {
      const Anthropic = m.default || m.Anthropic
      return new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
    })
  }
  return clientPromise
}

async function callClaude(system: string, prompt: string): Promise<{ text: string; inputTokens: number; outputTokens: number }> {
  const client = await getClient()
  const base = {
    model: AI_MODEL,
    max_tokens: 16000,
    system,
    output_config: { effort: 'low' },
    messages: [{ role: 'user', content: prompt }],
  }
  let res: any
  try {
    // Server-side refusal fallback (Claude API): routes a declined request to a fallback model.
    res = await client.beta.messages.create({ ...base, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
  } catch (e: any) {
    if (e?.status === 400) res = await client.messages.create(base)
    else throw e
  }
  if (res?.stop_reason === 'refusal') throw new Error('Claude declined this request')
  const text = (res?.content || [])
    .filter((b: any) => b.type === 'text')
    .map((b: any) => b.text)
    .join('')
    .trim()
  if (!text) throw new Error('Empty response')
  return { text, inputTokens: res?.usage?.input_tokens ?? 0, outputTokens: res?.usage?.output_tokens ?? 0 }
}

function record(orgId: string | null, data: any) {
  try {
    store.create('ai_usage', orgId, data, { silent: true })
  } catch {}
}

function mockDelay() {
  if (isSeeding()) return Promise.resolve()
  return sleep(300 + Math.floor(Math.random() * 400))
}

export function makeAi(getOrgId: () => string | null, getActor: () => string) {
  return {
    async text(opts: { task: string; system?: string; prompt?: string; fallback: () => string }): Promise<string> {
      const started = Date.now()
      if (aiLive() && opts.prompt) {
        try {
          const r = await callClaude(opts.system || DEFAULT_SYSTEM, opts.prompt)
          record(getOrgId(), { task: opts.task, mode: 'live', model: AI_MODEL, inputTokens: r.inputTokens, outputTokens: r.outputTokens, ms: Date.now() - started, actor: getActor() })
          return r.text
        } catch (e: any) {
          console.warn(`[ai] live call failed for ${opts.task}, using the demo draft:`, e?.message || e)
        }
      }
      await mockDelay()
      const out = String(opts.fallback())
      record(getOrgId(), { task: opts.task, mode: 'mock', model: 'demo-template', inputTokens: 0, outputTokens: Math.ceil(out.length / 4), ms: Date.now() - started, actor: getActor() })
      return out
    },

    async json<T = any>(opts: { task: string; system?: string; prompt?: string; fallback: () => T }): Promise<T> {
      const started = Date.now()
      if (aiLive() && opts.prompt) {
        try {
          const r = await callClaude(
            (opts.system || DEFAULT_SYSTEM) + '\nReply with JSON only — no prose, no code fences.',
            opts.prompt,
          )
          const raw = r.text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim()
          const parsed = JSON.parse(raw) as T
          record(getOrgId(), { task: opts.task, mode: 'live', model: AI_MODEL, inputTokens: r.inputTokens, outputTokens: r.outputTokens, ms: Date.now() - started, actor: getActor() })
          return parsed
        } catch (e: any) {
          console.warn(`[ai] live JSON call failed for ${opts.task}, using the demo draft:`, e?.message || e)
        }
      }
      await mockDelay()
      const out = opts.fallback()
      record(getOrgId(), { task: opts.task, mode: 'mock', model: 'demo-template', inputTokens: 0, outputTokens: Math.ceil(JSON.stringify(out ?? null).length / 4), ms: Date.now() - started, actor: getActor() })
      return out
    },
  }
}

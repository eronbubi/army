export const meta = {
  name: 'army',
  description: 'Run an army of parallel soldier agents on orders from the general, with squad sergeants condensing the reports',
  whenToUse: 'Started by the /army command. The general (main model) passes the mission and the orders as args.',
  phases: [
    { title: 'Soldiers', detail: 'one agent per order', model: 'haiku' },
    { title: 'Sergeants', detail: 'one agent per squad condenses its reports', model: 'haiku' },
  ],
}

// @@EMBED@@

// ---------------------------------------------------------------------------
// args (passed by the general through the Workflow tool):
// {
//   mission:   string                     shared context every soldier sees
//   orders:    [{ id?, order, files? }]   explicit orders, or
//   template:  string                     order text with {item} and {i} placeholders, plus
//   items:     string[]                   one order per item, or
//   count:     number                     number of orders from the template alone
//   model:     'haiku' | 'sonnet' | 'opus'   soldier model, default 'haiku'
//   effort:    'low' | 'medium' | 'high'     soldier effort, default 'low'
//   write:     boolean                    soldiers may change the files named in their order
//   squadSize: number                     soldiers per sergeant, default 25
//   words:     number                     max words in each soldier's result, default 150
//   wave:      number                     wave number, only used in labels
//   battalion: number                     battalion number when several runs work in parallel
//   agentType: string | null              soldier agent type, default army:soldier (army:soldier-writer in write mode)
// }
// army-prep.js can also embed these args in a copy of this script (EMBEDDED_ARGS), so the
// general never has to type hundreds of orders into a tool call.
// ---------------------------------------------------------------------------

const MAX_SOLDIERS = 960 // the workflow runtime allows at most 1000 agents per run, sergeants included

const a = (typeof EMBEDDED_ARGS !== 'undefined' && EMBEDDED_ARGS) || args || {}
const mission = String(a.mission || '').trim()
const model = a.model || 'haiku'
const effort = a.effort || 'low'
const write = a.write === true
const squadSize = Math.max(5, Math.min(100, Number(a.squadSize) || 25))
const words = Math.max(20, Math.min(1000, Number(a.words) || 150))
const wave = Number(a.wave) || 1
const battalion = Number(a.battalion) || 0
const tag = battalion ? `w${wave}b${battalion}` : `w${wave}`
let soldierType = a.agentType === null || a.agentType === '' ? null : a.agentType || (write ? 'army:soldier-writer' : 'army:soldier')
let sergeantType = soldierType ? a.sergeantType || 'army:sergeant' : null

if (!mission) throw new Error('army: args.mission is required')

let orders = []
if (Array.isArray(a.orders) && a.orders.length) {
  orders = a.orders.map((o, i) => (typeof o === 'string' ? { order: o } : o))
    .map((o, i) => ({ id: o.id ?? i + 1, order: String(o.order || ''), files: Array.isArray(o.files) ? o.files : [] }))
} else if (a.template && Array.isArray(a.items) && a.items.length) {
  orders = a.items.map((item, i) => ({
    id: i + 1,
    order: String(a.template).split('{item}').join(String(item)).split('{i}').join(String(i + 1)),
    files: [],
  }))
} else if (a.template && Number(a.count) > 0) {
  orders = Array.from({ length: Number(a.count) }, (_, i) => ({
    id: i + 1,
    order: String(a.template).split('{i}').join(String(i + 1)),
    files: [],
  }))
} else {
  throw new Error('army: give args.orders, or args.template with args.items or args.count')
}

orders = orders.filter(o => o.order.trim())
if (!orders.length) throw new Error('army: every order is empty')
if (orders.length > MAX_SOLDIERS) {
  throw new Error(`army: ${orders.length} orders in one wave; the limit is ${MAX_SOLDIERS}. Split them into waves.`)
}
if (write) {
  const owner = new Map()
  for (const o of orders) {
    if (!o.files.length) throw new Error(`army: write mode needs files on every order; order ${o.id} has none`)
    for (const f of o.files) {
      const key = String(f).replace(/\\/g, '/').toLowerCase()
      if (owner.has(key)) throw new Error(`army: file ${f} is assigned to orders ${owner.get(key)} and ${o.id}; each file needs one owner`)
      owner.set(key, o.id)
    }
  }
}

const N = orders.length

const REPORT = {
  type: 'object',
  properties: {
    status: { type: 'string', enum: ['done', 'partial', 'failed'] },
    result: { type: 'string', description: `The outcome of the order, at most ${words} words, concrete facts only` },
    issues: { type: 'array', items: { type: 'string' }, description: 'Problems, blockers or doubts; empty if none' },
    files_changed: { type: 'array', items: { type: 'string' }, description: 'Files you changed; empty in read-only mode' },
  },
  required: ['status', 'result', 'issues', 'files_changed'],
}

const SQUAD_REPORT = {
  type: 'object',
  properties: {
    summary: { type: 'string', description: 'What the squad found or produced, at most 200 words' },
    key_points: { type: 'array', items: { type: 'string' }, description: 'The most important concrete results, each with the soldier id, e.g. "#12: ..."' },
    failed_ids: { type: 'array', items: { type: 'number' }, description: 'Ids of soldiers whose status was failed or who are missing' },
    conflicts: { type: 'array', items: { type: 'string' }, description: 'Reports that contradict each other, with ids; empty if none' },
  },
  required: ['summary', 'key_points', 'failed_ids', 'conflicts'],
}

function soldierPrompt(o) {
  const rules = write
    ? `- You may create or change ONLY these files: ${o.files.join(', ')}. Other soldiers own every other file; never touch them.\n- Do not delete files, commit, push or install anything.`
    : `- Read-only: do not create, change or delete any file, and do not run commands that change state.`
  return [
    `You are soldier #${o.id} of ${N} in an army of parallel agents commanded by a general (the main Claude model).`,
    ``,
    `MISSION (shared by all soldiers):`,
    mission,
    ``,
    `YOUR ORDER:`,
    o.order,
    ``,
    `RULES:`,
    `- Do only your order. Other soldiers cover the rest of the mission; do not widen your scope.`,
    rules,
    `- No network requests unless your order asks for them.`,
    `- Work fast: as few tool calls as the order needs.`,
    `- If the order is impossible or unclear, report status "failed" and say why in issues; do not guess.`,
    `- Your result goes to a sergeant and then to the general: at most ${words} words, concrete facts, no filler.`,
  ].join('\n')
}

function sergeantPrompt(squadNo, squadCount, items) {
  const lines = items.map(({ o, r }) =>
    r
      ? `#${o.id} [${r.status}] order: ${shortOrder(o.order)}\n  result: ${r.result}${r.issues.length ? `\n  issues: ${r.issues.join(' | ')}` : ''}${r.files_changed.length ? `\n  files: ${r.files_changed.join(', ')}` : ''}`
      : `#${o.id} [missing] order: ${shortOrder(o.order)}\n  (the soldier returned nothing)`
  )
  return [
    `You are the sergeant of squad ${squadNo} of ${squadCount} in an army commanded by a general (the main Claude model).`,
    `Condense your soldiers' reports for the general. Keep every concrete fact that matters for the mission, merge duplicates, and keep soldier ids so the general can look up details.`,
    `Do not use tools and do not do the work yourself; only condense.`,
    ``,
    `MISSION:`,
    mission,
    ``,
    `SOLDIER REPORTS:`,
    lines.join('\n'),
  ].join('\n')
}

// Squads of squadSize; a single squad skips the sergeant and returns raw reports.
const squads = []
for (let i = 0; i < N; i += squadSize) squads.push(orders.slice(i, i + squadSize))
const totalAgents = N + (squads.length > 1 ? squads.length : 0)
if (totalAgents > 1000) {
  throw new Error(`army: ${N} soldiers with squad size ${squadSize} need ${totalAgents} agents; one run allows 1000. Use a larger squad size or smaller waves.`)
}

log(`${battalion ? `Battalion ${battalion}, w` : 'W'}ave ${wave}: ${N} soldiers (${model}, effort ${effort}, ${write ? 'write' : 'read-only'}), ${squads.length} squad(s)`)

// Lean plugin agents (few tools, short system prompt) start much faster than the default
// workflow agent. If the plugin agents are not registered (for example before a restart),
// fall back to the default agent once and keep going.
async function spawn(prompt, opts, kind) {
  const type = kind === 'sergeant' ? sergeantType : soldierType
  if (!type) return agent(prompt, opts)
  try {
    return await agent(prompt, { ...opts, agentType: type })
  } catch (e) {
    if (!/agent ?type|not found|unknown|no such/i.test(String(e && e.message))) throw e
    if (soldierType || sergeantType) log(`Agent type ${type} not available (${e.message}); using the default workflow agent`)
    soldierType = null
    sergeantType = null
    return agent(prompt, opts)
  }
}

const runSoldier = o =>
  spawn(soldierPrompt(o), {
    label: `${tag} soldier #${o.id}`,
    phase: 'Soldiers',
    model,
    effort,
    schema: REPORT,
  }, 'soldier')

if (squads.length === 1) {
  const reports = await parallel(orders.map(o => () => runSoldier(o)))
  const out = orders.map((o, i) => ({ id: o.id, order: o.order, ...(reports[i] || { status: 'missing', result: '', issues: ['soldier returned nothing'], files_changed: [] }) }))
  const stats = countStats(out)
  log(`Wave ${wave} done: ${stats.done} done, ${stats.partial} partial, ${stats.failed} failed, ${stats.missing} missing`)
  return { mode: 'direct', wave, battalion, stats, reports: out }
}

const squadResults = await pipeline(
  squads,
  squad => parallel(squad.map(o => () => runSoldier(o))).then(rs => squad.map((o, i) => ({ o, r: rs[i] }))),
  (items, squad, idx) =>
    spawn(sergeantPrompt(idx + 1, squads.length, items), {
      label: `${tag} sergeant ${idx + 1}`,
      phase: 'Sergeants',
      model,
      effort,
      schema: SQUAD_REPORT,
    }, 'sergeant').then(rep => ({
      squad: idx + 1,
      ids: `${squad[0].id}-${squad[squad.length - 1].id}`,
      stats: countStats(items.map(({ r }) => r || { status: 'missing' })),
      report: rep || { summary: '(sergeant returned nothing)', key_points: [], failed_ids: [], conflicts: [] },
    }))
)

const done = squadResults.filter(Boolean)
const stats = done.reduce(
  (s, q) => ({ done: s.done + q.stats.done, partial: s.partial + q.stats.partial, failed: s.failed + q.stats.failed, missing: s.missing + q.stats.missing }),
  { done: 0, partial: 0, failed: 0, missing: 0 }
)
const lostSquads = squads.length - done.length
if (lostSquads) log(`${lostSquads} squad(s) returned nothing; their soldiers count as missing`)
stats.missing += squads.reduce((n, sq, i) => n + (squadResults[i] ? 0 : sq.length), 0)
log(`Wave ${wave} done: ${stats.done} done, ${stats.partial} partial, ${stats.failed} failed, ${stats.missing} missing`)

return { mode: 'squads', wave, battalion, soldiers: N, stats, squads: done }

function shortOrder(text) {
  return text.length > 300 ? `${text.slice(0, 300)} [order shortened for the sergeant]` : text
}

function countStats(rs) {
  const s = { done: 0, partial: 0, failed: 0, missing: 0 }
  for (const r of rs) {
    const k = r && r.status
    if (k === 'done' || k === 'partial' || k === 'failed') s[k]++
    else s.missing++
  }
  return s
}

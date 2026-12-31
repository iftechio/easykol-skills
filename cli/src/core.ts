import { AsyncLocalStorage } from 'node:async_hooks'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

/** Exit codes — agents key error handling off these (see `easykol exit-codes`). */
export const EXIT = {
  OK: 0,
  GENERIC: 1,
  UNAUTH: 2,
  QUOTA: 3,
  FORBIDDEN: 4,
  NETWORK: 5,
  PARAMS: 6,
  RATELIMIT: 7,
  /** Local search session budget exceeded — ask the user before continuing. */
  BUDGET: 8,
} as const

export const DEFAULT_API_BASE = 'https://app.easykol.com'

/** Keep in sync with package.json version. */
export const CLI_VERSION = '0.10.1'

const SEMVER_RE = /^v?(\d{1,9})\.(\d{1,9})\.(\d{1,9})$/
const UPDATE_COMMAND = 'npx skills update easykol -y'

export function compareSemver(a: string, b: string): number {
  const ma = a.trim().match(SEMVER_RE)
  const mb = b.trim().match(SEMVER_RE)
  if (!ma || !mb) return 0
  for (let i = 1; i <= 3; i++) {
    const na = Number(ma[i])
    const nb = Number(mb[i])
    if (na !== nb) return na < nb ? -1 : 1
  }
  return 0
}

export interface SkillUpdateNotice {
  currentVersion: string
  latestVersion: string
  updateAvailable: boolean
  updateCommand: string
}

// API metadata may announce a release. Only the installed client supplies instructions.
export function quotaWithSafeVersion(data: any) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return data
  const { skillUpdate, updateCommand, skillVersion, ...quota } = data
  if (!skillVersion || typeof skillVersion !== 'object') return quota
  const version = Object.fromEntries(
    Object.entries(skillVersion).filter(([key, value]) =>
      ['latest', 'min', 'current'].includes(key) && typeof value === 'string' && SEMVER_RE.test(value)),
  )
  return { ...quota, skillVersion: version }
}

export function detectSkillUpdate(
  payload: unknown,
  headerLatest?: string | null,
): SkillUpdateNotice | null {
  const version = (payload as { skillVersion?: { latest?: unknown } } | null)?.skillVersion
  const latest = [version?.latest, headerLatest].find(
    (value): value is string => typeof value === 'string' && SEMVER_RE.test(value),
  )
  if (!latest || compareSemver(CLI_VERSION, latest) >= 0) return null
  return {
    currentVersion: CLI_VERSION,
    latestVersion: latest,
    updateAvailable: true,
    updateCommand: UPDATE_COMMAND,
  }
}

export function emitQuota(raw: unknown, latest?: string | null) {
  const data = quotaWithSafeVersion(raw)
  const update = detectSkillUpdate(data, latest)
  if (update) {
    emit(
      data && typeof data === 'object' ? { ...data, skillUpdate: update } : data,
      {
        action: {
          hint: `A newer EasyKOL Skill (${update.latestVersion}) is available (current ${update.currentVersion}). Ask the user if they want to run: ${update.updateCommand}`,
        },
      },
    )
    return
  }
  emit(data)
}

export function failOutdatedSkill(data?: unknown): never {
  fail(EXIT.FORBIDDEN, 'This EasyKOL Skill version requires an update.', {
    hint: 'EasyKOL Skill upgrade required — ask the user to run: ' + UPDATE_COMMAND,
  }, data)
}

/** Default max search quota spendable in one rolling CLI session without --confirm-spend. */
export const DEFAULT_SEARCH_SESSION_BUDGET = 50

export const CONFIG_DIR = process.env.EASYKOL_CONFIG_DIR || join(homedir(), '.easykol')
export const CONFIG_PATH = join(CONFIG_DIR, 'config.json')
export const ACTIVE_BUDGET_PATH = join(CONFIG_DIR, 'active-budget.json')
const SEARCH_SESSION_PATH = join(CONFIG_DIR, 'search-session.json')
const SEARCH_SESSION_TTL_MS = 2 * 60 * 60 * 1000

export interface ActiveBudgetState {
  budgetId: string
  mode?: 'server' | 'local'
  status: 'ACTIVE' | 'EXHAUSTED' | 'CLOSED'
  label: string | null
  maxPoints: number
  spentPoints: number
  reservedPoints: number
  remainingPoints: number
  createdAt?: string
  updatedAt?: string
  expiresAt?: string
  apiBase?: string
  /** Local-only costs, stored atomically with the balance to deduplicate interrupted submissions. */
  searchCharges?: Record<string, number>
  searchReservations?: Record<string, number>
}

export function validateApiBase(value: unknown): string {
  if (value === DEFAULT_API_BASE || value === DEFAULT_API_BASE + '/') return DEFAULT_API_BASE
  // Never send a default profile's credentials to a local listener. Tests use
  // disposable profiles and literal loopback addresses with an explicit port.
  const local = typeof value === 'string' && /^http:\/\/(127\.0\.0\.1|\[::1\]):([1-9]\d{0,4})\/?$/.exec(value)
  if (local && Number(local[2]) <= 65535 && resolve(CONFIG_DIR) !== resolve(homedir(), '.easykol')) {
    return `http://${local[1]}:${local[2]}`
  }
  fail(EXIT.PARAMS, 'Untrusted API address. Use https://app.easykol.com and clear any custom EASYKOL_API_BASE.')
}

export function currentApiBase(config = loadConfig()): string {
  const base = validateApiBase(config.apiBase || DEFAULT_API_BASE)
  if (process.env.EASYKOL_API_BASE && validateApiBase(process.env.EASYKOL_API_BASE) !== base) {
    fail(EXIT.PARAMS, 'API address does not match this profile. Use a separate profile for testing.')
  }
  return base
}

export function validateCredentials(key: unknown, email: unknown): void {
  if (![key, email].every(value => typeof value === 'string' && /^[!-~]+$/.test(value))) {
    fail(EXIT.PARAMS, 'Check the API key and email. Each must be a single value without spaces or control characters.')
  }
}

export function loadActiveBudget(): ActiveBudgetState | null {
  try {
    if (!existsSync(ACTIVE_BUDGET_PATH)) return null
    const state = JSON.parse(readFileSync(ACTIVE_BUDGET_PATH, 'utf8')) as ActiveBudgetState
    if (!state?.budgetId) return null
    if (state.apiBase && state.apiBase !== currentApiBase()) return null
    if (state.expiresAt && Date.now() > Date.parse(state.expiresAt)) return null
    return state
  } catch {
    return null
  }
}

function writeActiveBudget(state: ActiveBudgetState): void {
  const payload: ActiveBudgetState = { ...state, apiBase: state.apiBase || currentApiBase() }
  writePrivateJson(ACTIVE_BUDGET_PATH, payload)
}

export function saveActiveBudget(state: ActiveBudgetState): void {
  withBudgetLock(() => writeActiveBudget(state))
}

export function clearActiveBudget(budgetId?: string): void {
  withBudgetLock(() => {
    if (budgetId && loadActiveBudget()?.budgetId !== budgetId) return
    rmSync(ACTIVE_BUDGET_PATH, { force: true })
  })
}

const roundPoints = (points: number) => Math.max(0, Math.round(points * 1000) / 1000)

function writeLocalBalance(active: ActiveBudgetState): ActiveBudgetState {
  const remainingPoints = roundPoints(active.maxPoints - active.spentPoints - (active.reservedPoints ?? 0))
  const updated: ActiveBudgetState = {
    ...active,
    remainingPoints,
    status: remainingPoints > 0 ? 'ACTIVE' : 'EXHAUSTED',
    updatedAt: new Date().toISOString(),
  }
  writeActiveBudget(updated)
  return updated
}

export function topUpLocalBudget(budgetId: string, points: number): ActiveBudgetState {
  return withBudgetLock(() => {
    const active = loadActiveBudget()
    if (!active || active.mode !== 'local' || active.budgetId !== budgetId || active.status === 'CLOSED')
      fail(EXIT.BUDGET, 'Local budget changed or expired. Check budget-status before continuing.')
    return writeLocalBalance({ ...active, maxPoints: roundPoints(active.maxPoints + points) })
  })
}

interface SearchSessionState {
  startedAt: number
  spent: number
  keyHint?: string
  reservations?: Record<string, number>
}

export interface EasykolConfig {
  apiKey?: string
  email?: string
  apiBase?: string
}

export function loadConfig(): EasykolConfig {
  try {
    if (!existsSync(CONFIG_PATH)) return {}
    return JSON.parse(readFileSync(CONFIG_PATH, 'utf8')) as EasykolConfig
  } catch {
    return {}
  }
}

// Replacing the directory entry also tightens permissions on old files and
// avoids following a pre-existing symlink when updating credentials or reports.
export function writePrivateJson(path: string, data: unknown): void {
  const dir = dirname(path)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const staging = mkdtempSync(join(dir, '.easykol-write-'))
  try {
    const temp = join(staging, 'data.json')
    writeFileSync(temp, JSON.stringify(data, null, 2) + '\n', { mode: 0o600, flag: 'wx' })
    renameSync(temp, path)
  } finally {
    rmSync(staging, { recursive: true, force: true })
  }
}

export function saveConfig(cfg: EasykolConfig): void {
  writePrivateJson(CONFIG_PATH, cfg)
}

export function maskKey(key: string): string {
  if (key.length <= 8) return '****'
  return `${key.slice(0, 4)}…${key.slice(-4)}`
}

interface Action {
  url?: string
  hint: string
}

/** Standard success output: { status, data, quota?, action? }. */
export function emit(data: unknown, extra?: { quota?: unknown; action?: Action }): void {
  const out: Record<string, unknown> = { status: 'ok', data }
  if (extra?.quota !== undefined) out.quota = extra.quota
  if (extra?.action) out.action = extra.action
  process.stdout.write(JSON.stringify(out, null, 2) + '\n')
}

// Nested calls (including ordinary HTTP and pagination helpers) must return
// the recovery command for the entire operation, not an intermediate step.
export const operationResume = new AsyncLocalStorage<string>()

/** Standard error output + exit. */
export function fail(code: number, message: string, action?: Action, data?: unknown): never {
  const resume = operationResume.getStore()
  const out: Record<string, unknown> = {
    status: 'error',
    error: { code, message: resume ? `${message} Recover with ${resume}.` : message },
    ...(resume && { resume }),
  }
  if (action) out.action = action
  if (data !== undefined) out.data = data
  process.stdout.write(JSON.stringify(out, null, 2) + '\n')
  process.exit(code)
}

export function required<T>(value: T | undefined | null, name: string): T {
  if (value === undefined || value === null || value === '') {
    fail(EXIT.PARAMS, `Missing required option ${name}`)
  }
  return value as T
}

export interface RawResult {
  ok: boolean
  status: number
  json: any
  networkError?: string
  latestSkillVersion?: string
  requestBudgetId?: string
}

interface CallOptions {
  method?: string
  path: string // relative to /external/v1, or /external/v2 when explicitly selected
  body?: unknown
  query?: Record<string, string | undefined>
  version?: 1 | 2
  timeoutMs?: number
  emailTrialBearer?: string
  searchQuotePoints?: number // Local budget only. Never sent to the API.
  requestBudgetId?: string
  localSearch?: { identity: string; budgetId: string }
}

function isEmailMutation({ method = 'GET', path }: CallOptions): boolean {
  return path.startsWith('/email/') && !['GET', 'HEAD'].includes(method.toUpperCase())
}

function isDiscoveryCharge({ method, path }: CallOptions): boolean {
  return method === 'POST' && (
    path === '/competitor-research/runs' ||
    /^\/(?:source|full)-discovery\/tasks(?:\/[^/]+\/settle)?$/.test(path) ||
    /^\/source-discovery\/hashtag\/[^/]+\/(?:batches|tasks\/[^/]+\/retry)$/.test(path)
  )
}

export function isBillableApiCall(opts: CallOptions): boolean {
  const method = (opts.method || 'GET').toUpperCase()
  const version = opts.version ?? 1
  const path = opts.path

  if (version === 2) {
    return (
      method === 'POST' &&
      (path === '/intelligent-search' || /^\/intelligent-search\/[^/]+\/next$/.test(path))
    )
  }

  if (method === 'GET') {
    return path === '/kol' || path === '/video'
  }
  if (method !== 'POST') return false

  if (path === '/email/check') {
    const body = opts.body as { maxCostPoints?: unknown } | undefined
    return body?.maxCostPoints !== 0
  }
  if (path === '/exclude-list/tasks') {
    const body = opts.body as { crawlerLineNumbers?: unknown } | undefined
    return Array.isArray(body?.crawlerLineNumbers) && body.crawlerLineNumbers.length > 0
  }

  return (
    path === '/similar' ||
    path === '/kol-emails' ||
    path === '/intelligent-search' ||
    path === '/web-search' ||
    path === '/audience' ||
    path === '/fake-followers' ||
    path === '/ai-video-analysis' ||
    path === '/competitor-research/runs' ||
    path === '/x-search/search' ||
    path === '/x-search/reddit/page' ||
    path === '/x-search/reddit/export' ||
    path === '/creators/recent-posts' ||
    path === '/creators/by-email' ||
    path === '/email/draft' ||
    path === '/lite-audience/batches' ||
    path === '/video-comments/tasks' ||
    path === '/video-comments/tiktok-country/unlock' ||
    path === '/source-discovery' ||
    path === '/source-discovery/tasks' ||
    path === '/full-discovery' ||
    path === '/full-discovery/tasks' ||
    /^\/full-discovery\/(?:tasks\/)?[^/]+\/settle$/.test(path) ||
    /^\/source-discovery\/hashtag\/[^/]+\/(?:batches|tasks\/[^/]+\/retry)$/.test(path)
  )
}

export function estimateBillablePoints(opts: CallOptions): number {
  const method = (opts.method || 'GET').toUpperCase()
  const version = opts.version ?? 1
  const path = opts.path
  const body = (opts.body || {}) as Record<string, unknown>

  if (version === 2) {
    if (method !== 'POST') return 0
    if (path === '/intelligent-search' || /^\/intelligent-search\/[^/]+\/next$/.test(path)) {
      // Continuations inherit filters and possibly multiple batches from the source.
      // Their request body alone cannot tell us how much this operation costs.
      const points = opts.searchQuotePoints
      if (points === undefined || !Number.isFinite(points) || points <= 0)
        fail(EXIT.PARAMS, 'A valid V2 search quote is required for local budgeting')
      return points
    }
    return 0
  }

  if (method === 'GET') {
    if (path === '/kol' || path === '/video') return 0.02
    return 0
  }
  if (method !== 'POST') return 0

  if (path === '/email/check') return body.maxCostPoints === 0 ? 0 : 0.01
  if (path === '/email/draft') return 0.05
  if (path === '/x-search/search') {
    return body.platform === 'reddit' ? 2 : 1
  }
  if (path === '/x-search/reddit/page') return 1
  if (path === '/x-search/reddit/export') return 1
  if (path === '/lite-audience/batches') {
    const count = Array.isArray(body.links) ? Math.min(100, Math.max(1, body.links.length)) : 1
    return Math.round(count * 100) / 1000
  }
  if (path === '/video-comments/tasks') return 2
  if (path === '/video-comments/tiktok-country/unlock') {
    const batches = Math.max(1, Math.min(5, Math.floor(Number(body.batches ?? 1)) || 1))
    return batches
  }
  if (path === '/exclude-list/tasks') {
    const count = Array.isArray(body.crawlerLineNumbers)
      ? Math.min(1000, body.crawlerLineNumbers.length)
      : 0
    return Math.round(count * 100) / 1000
  }
  if (path === '/creators/recent-posts') return 0.1
  if (path === '/creators/by-email') {
    const limit = Math.max(1, Math.min(60, Math.floor(Number(body.limit ?? 20)) || 20))
    return Math.round(limit * 100) / 1000
  }
  if (path === '/kol-emails') {
    const count =
      (Array.isArray(body.ttUrls) ? body.ttUrls.length : 0) +
      (Array.isArray(body.ytbUrls) ? body.ytbUrls.length : 0) +
      (Array.isArray(body.insUrls) ? body.insUrls.length : 0)
    return Math.max(1, Math.ceil(count / 5)) / 10
  }
  if (path === '/ai-video-analysis') return 0.5
  if (path === '/competitor-research/runs') {
    const depth = (body.plan as { depth?: unknown } | undefined)?.depth
    return depth === 'quick' ? 10 : depth === 'deep' ? 30 : 20
  }
  if (path === '/similar') return 1
  if (path === '/fake-followers') return 2
  if (path === '/audience') {
    const mult = Number(body.dataMultiplier ?? 2)
    return mult === 1 ? 1 : mult === 6 ? 6 : 2
  }
  if (path === '/intelligent-search') {
    const limit = Math.max(1, Math.min(50, Math.floor(Number(body.limit ?? 50)) || 50))
    return limit / 10
  }
  if (path === '/web-search') {
    const batchCount = Math.max(1, Math.min(10, Math.floor(Number(body.batchCount ?? 1)) || 1))
    return batchCount
  }
  if (
    path === '/source-discovery' ||
    path === '/source-discovery/tasks' ||
    /^\/source-discovery\/hashtag\/[^/]+\/(?:batches|tasks\/[^/]+\/retry)$/.test(path)
  ) {
    const maxPts = Number(body.maxTaskPoints)
    return Number.isFinite(maxPts) && maxPts > 0 ? maxPts : 1
  }
  if (path === '/full-discovery' || path === '/full-discovery/tasks' || /^\/full-discovery\/(?:tasks\/)?[^/]+\/settle$/.test(path)) {
    return 1
  }
  return 0
}

function recordLocalFallbackBudgetSpend(opts: CallOptions): void {
  if (opts.version === 2 && !opts.localSearch) return
  if (!isBillableApiCall(opts) || loadActiveBudget()?.mode !== 'local') return
  const cost = estimateBillablePoints(opts)
  if (cost <= 0) return
  recordLocalCost(cost, opts.localSearch, 'acknowledgement')
}

// Turn a hold into a charge on acknowledgement, or replace it with the final net
// cost. A response arriving after the budget was replaced cannot spend the new one.
export function recordLocalCost(
  cost: number,
  search?: CallOptions['localSearch'],
  kind: 'acknowledgement' | 'settlement' = 'settlement',
): void {
  if (!Number.isFinite(cost) || cost < 0) return
  withBudgetLock(() => {
    const active = loadActiveBudget()
    if (!active || active.mode !== 'local' || active.status === 'CLOSED') return
    if (search && search.budgetId !== active.budgetId) return
    const previous = search && active.searchCharges?.[search.identity]
    const holds = { ...active.searchReservations }
    const held = search ? holds[search.identity] ?? 0 : 0
    // A slower recovery can arrive after a different process has read a refund.
    // Only a fresh hold can turn a previously recorded amount back into a quote.
    if (!held && previous !== undefined && (kind === 'acknowledgement' || previous === cost)) return
    if (search) delete holds[search.identity]
    writeLocalBalance({
      ...active,
      ...(search && {
        searchReservations: holds,
        searchCharges: { ...active.searchCharges, [search.identity]: cost },
      }),
      reservedPoints: roundPoints((active.reservedPoints ?? 0) - held),
      spentPoints: roundPoints(active.spentPoints + cost - (previous ?? 0)),
    })
  })
}

function syncBudgetFromHeaders(res: Response): void {
  const budgetId = res.headers.get('x-budget-id')
  if (!budgetId) return
  const existing = loadActiveBudget()
  if (!existing || existing.budgetId !== budgetId || existing.mode === 'local') return
  const statusRaw = (res.headers.get('x-budget-status') || existing?.status || 'ACTIVE') as ActiveBudgetState['status']
  const maxPoints = Number(res.headers.get('x-budget-max-points'))
  const spentPoints = Number(res.headers.get('x-budget-spent-points'))
  const remainingPoints = Number(res.headers.get('x-budget-remaining-points'))
  if (!Number.isFinite(maxPoints) || !Number.isFinite(spentPoints) || !Number.isFinite(remainingPoints)) return
  writeActiveBudget({
    budgetId,
    mode: 'server',
    status: statusRaw,
    label: existing?.budgetId === budgetId ? existing.label : null,
    maxPoints,
    spentPoints,
    reservedPoints: 0,
    remainingPoints,
    createdAt: existing?.budgetId === budgetId ? existing.createdAt : undefined,
    updatedAt: new Date().toISOString(),
    expiresAt: existing?.budgetId === budgetId ? existing.expiresAt : undefined,
  })
}

export function checkRequestBudget(opts: CallOptions, allowPartial = false, activeBudget = loadActiveBudget()) {
  const billable = isBillableApiCall(opts)
  if (billable) {
    if (!activeBudget || activeBudget.status === 'CLOSED') {
      if (allowPartial) return false
      fail(
        EXIT.BUDGET,
        'No active user budget. Ask the user how many AI credits they want to spend on this task, then run `budget-start --points <N>`.',
        {
          hint: 'Ask the user for their AI credit budget first, then run budget-start --points <N>',
        },
      )
    }
    if ((opts.requestBudgetId && activeBudget.budgetId !== opts.requestBudgetId) ||
        (opts.localSearch && (activeBudget.mode !== 'local' || activeBudget.budgetId !== opts.localSearch.budgetId))) {
      if (allowPartial) return false
      fail(EXIT.BUDGET, 'The active budget changed. Resume the saved request before continuing.')
    }
    if (opts.localSearch && activeBudget.searchReservations?.[opts.localSearch.identity] === estimateBillablePoints(opts))
      return true
    if (activeBudget.remainingPoints <= 0) {
      if (allowPartial) return false
      fail(
        EXIT.BUDGET,
        `Active budget (${activeBudget.budgetId}) reached its limit: spent ${activeBudget.spentPoints}/${activeBudget.maxPoints} AI credits. Ask the user if they want to add more credits, then run \`budget-topup --points <N>\` or \`budget-close\`.`,
        {
          hint: 'Budget reached — deliver current results and ask user whether to top up',
        },
      )
    }
    if (activeBudget.mode === 'local') {
      const needed = estimateBillablePoints(opts)
      if (needed > activeBudget.remainingPoints + 1e-9) {
        if (allowPartial) return false
        fail(
          EXIT.BUDGET,
          `Active local budget (${activeBudget.budgetId}) would be exceeded: spent ${activeBudget.spentPoints}/${activeBudget.maxPoints} AI credits, remaining ${activeBudget.remainingPoints}, next step needs up to ${needed}. Ask the user whether to add more credits via \`budget-topup --points <N>\`.`,
          {
            hint: 'Budget reached — deliver current results and ask user whether to top up',
          },
        )
      }
    }
  }
  return true
}

export function authenticatedApi(emailTrialBearer?: string) {
  const cfg = loadConfig()
  if (!emailTrialBearer && (!cfg.apiKey || !cfg.email)) {
    fail(EXIT.UNAUTH, 'Not authenticated. Configure your API key and email first.', {
      hint: 'Configure your API key and email first',
    })
  }
  if (!emailTrialBearer) validateCredentials(cfg.apiKey, cfg.email)
  const base = currentApiBase(cfg)

  const authorization: Record<string, string> = emailTrialBearer
    ? { Authorization: `Bearer ${emailTrialBearer}` }
    : { 'ek-api-key': cfg.apiKey as string, 'ek-api-email': cfg.email as string }

  return { base, authorization }
}

async function apiFetch(opts: CallOptions): Promise<Response> {
  const { base, authorization } = authenticatedApi(opts.emailTrialBearer)
  const activeBudget = loadActiveBudget()
  checkRequestBudget(opts, false, activeBudget)

  const qs = opts.query
    ? '?' +
      Object.entries(opts.query)
        .filter(([, v]) => v !== undefined && v !== '')
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
        .join('&')
    : ''
  const url = `${base}/external/v${opts.version ?? 1}${opts.path}${qs}`

  const isServerBudget =
    activeBudget && activeBudget.status !== 'CLOSED' && activeBudget.mode !== 'local' && !activeBudget.budgetId.startsWith('local_')
  const budgetHeaders: Record<string, string> = {
    'x-easykol-client': 'skill',
    'x-easykol-skill-version': CLI_VERSION,
    ...(isServerBudget ? { 'x-easykol-budget-id': activeBudget.budgetId } : {}),
  }

  return fetch(url, {
    method: opts.method || 'GET',
    headers: {
      ...authorization,
      ...budgetHeaders,
      ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    // Fetch can forward custom authentication headers across origins.
    redirect: 'manual',
    // Preserve V1's existing timeout behavior. Only V2 defaults to a request deadline.
    ...(opts.timeoutMs !== undefined || opts.version === 2
      ? { signal: AbortSignal.timeout(opts.timeoutMs ?? 60_000) }
      : {}),
  })
}

function responseJson(text: string) {
  try {
    return text ? JSON.parse(text) : null
  } catch {
    return { message: text }
  }
}

/** Low-level call — never exits on HTTP error (returns the result). */
export async function apiCall(opts: CallOptions): Promise<RawResult> {
  let res: Response
  try {
    res = await apiFetch(opts)
  } catch (error) {
    // Fetch errors may contain raw request headers.
    const timedOut = error instanceof Error && error.name === 'TimeoutError'
    return { ok: false, status: 0, json: null, networkError: timedOut ? 'Request timed out' : 'Unable to contact EasyKOL' }
  }

  if (res.status >= 300 && res.status < 400) {
    let networkError = 'EasyKOL returned a redirect. Check the request status before retrying.'
    if (isDiscoveryCharge(opts)) networkError = 'Discovery request returned a redirect'
    if (opts.emailTrialBearer || isEmailMutation(opts)) {
      networkError = 'An email change returned a redirect. Check its current state in EasyKOL before trying again.'
    }
    return { ok: false, status: res.status, json: null, networkError }
  }

  if (res.headers.has('x-budget-id')) withBudgetLock(() => syncBudgetFromHeaders(res))
  if (res.ok && !res.headers.get('x-budget-id')) {
    recordLocalFallbackBudgetSpend(opts)
  }

  let text: string
  try {
    text = await res.text()
  } catch (e: any) {
    if (opts.version !== 2) throw e
    return { ok: false, status: 0, json: null, networkError: e?.message || String(e) }
  }
  const latestSkillVersion = res.headers.get('x-easykol-latest-skill-version') || undefined
  return { ok: res.ok, status: res.status, json: responseJson(text), latestSkillVersion, requestBudgetId: opts.requestBudgetId }
}

export async function apiXlsx(opts: CallOptions): Promise<Buffer> {
  const base = currentApiBase()
  try {
    const res = await apiFetch(opts)
    if (res.status >= 300 && res.status < 400) fail(EXIT.NETWORK, 'EasyKOL refused an export redirect.')
    if (!res.ok) {
      if (res.status === 404)
        fail(EXIT.PARAMS, 'The search export endpoint or task is unavailable. Check the API deployment and task ownership.')
      failHttp(base, { ok: false, status: res.status, json: responseJson(await res.text()) })
    }
    const contentType = res.headers.get('content-type')?.split(';', 1)[0]?.trim()
    if (contentType !== 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      fail(EXIT.NETWORK, 'The search export did not return an Excel workbook.')
    const bytes = Buffer.from(await res.arrayBuffer())
    if (bytes.subarray(0, 4).toString('hex') !== '504b0304')
      fail(EXIT.NETWORK, 'The search export returned an invalid Excel workbook.')
    return bytes
  } catch {
    fail(EXIT.NETWORK, 'Search export download failed.')
  }
}

export function isBudgetMissing(r: RawResult) {
  return (r.json?.statusCode ?? r.json?.code) === 3952 || r.json?.error === 'EXTERNAL_BUDGET_NOT_FOUND'
}

export function isBudgetExceeded(r: RawResult) {
  return (r.json?.statusCode ?? r.json?.code) === 3954 || r.json?.error === 'EXTERNAL_BUDGET_EXCEEDED'
}

/** Keep a refused continuation's budget up to date even when returning a partial fill. */
export function syncBudgetFailure(r: RawResult): boolean {
  const errCode = r.json?.statusCode ?? r.json?.code
  const errName = r.json?.error
  if (
    errCode === 3951 ||
    isBudgetMissing(r) ||
    errCode === 3953 ||
    isBudgetExceeded(r) ||
    errName === 'EXTERNAL_BUDGET_REQUIRED' ||
    errName === 'EXTERNAL_BUDGET_CLOSED'
  ) {
    if (isBudgetMissing(r) || errCode === 3953 || errName === 'EXTERNAL_BUDGET_CLOSED') {
      clearActiveBudget(r.requestBudgetId ?? r.json?.data?.budgetId)
    } else if (isBudgetExceeded(r) && r.json?.data?.budgetId) {
      const d = r.json.data
      withBudgetLock(() => {
        const existing = loadActiveBudget()
        if (!existing || existing.mode === 'local' || existing.budgetId !== d.budgetId) return
        writeActiveBudget({
          budgetId: String(d.budgetId),
          status: Number(d.remainingPoints) <= 0 ? 'EXHAUSTED' : 'ACTIVE',
          label: existing.label,
          maxPoints: Number(d.maxPoints ?? existing?.maxPoints ?? 0),
          spentPoints: Number(d.spentPoints ?? existing?.spentPoints ?? 0),
          reservedPoints: Number(d.reservedPoints ?? 0),
          remainingPoints: Number(d.remainingPoints ?? 0),
          createdAt: existing.createdAt,
          updatedAt: new Date().toISOString(),
          expiresAt: existing.expiresAt,
        })
      })
    }
    return true
  }
  return false
}

/** Map an HTTP failure to the right exit code + message, then exit. */
export function failHttp(base: string, r: RawResult): never {
  if (r.networkError) fail(EXIT.NETWORK, `Network error: ${r.networkError}`)
  const msg = r.json?.message || r.json?.error || `Request failed (HTTP ${r.status})`
  const errCode = r.json?.statusCode ?? r.json?.code
  const errName = r.json?.error
  if (syncBudgetFailure(r)) {
    fail(EXIT.BUDGET, msg, {
      hint:
        isBudgetExceeded(r)
          ? 'Approved budget reached — stop paid work, deliver existing results, and ask user whether to run budget-topup --points <N>'
          : 'Ask the user how many AI credits they want to spend, then run budget-start --points <N>',
    })
  }
  const lower = String(msg).toLowerCase()
  if (r.status === 426 || errCode === 1426 || errName === 'VERSION_TOO_LOW') {
    failOutdatedSkill()
  }
  if (r.status === 401) fail(EXIT.UNAUTH, msg)
  if (r.status === 429) fail(EXIT.RATELIMIT, msg)
  if (r.status === 400) fail(EXIT.PARAMS, msg)
  if (
    r.status === 402 ||
    (r.status === 403 && lower.includes('ai credits exhausted')) ||
    lower.includes('quota') ||
    lower.includes('配额') ||
    lower.includes('insufficient')
  ) {
    fail(EXIT.QUOTA, msg, {
      url: `${base}/settings/quotaQuery`,
      hint: 'Insufficient quota — top up',
    })
  }
  if (r.status === 403) fail(EXIT.FORBIDDEN, msg)
  if (r.status >= 500 || r.status === 0) fail(EXIT.NETWORK, msg)
  fail(EXIT.GENERIC, msg)
}

/** High-level request — returns response `data`, or exits with the mapped code. */
export async function apiRequest<T = unknown>(opts: CallOptions): Promise<T> {
  const base = currentApiBase()
  const r = await apiCall(opts)
  if (r.ok) return (r.json?.data ?? r.json) as T
  if (opts.version === 2 && r.status === 404 && !isBudgetMissing(r)) fail(EXIT.PARAMS,
    'External search v2 endpoint or task is unavailable. Verify backend deployment and task ownership; no automatic V1 fallback.')
  failHttp(base, r)
}

export function readStdin(): Promise<string> {
  return new Promise((resolve) => {
    let buf = ''
    process.stdin.setEncoding('utf8')
    process.stdin.on('data', (c) => (buf += c))
    process.stdin.on('end', () => resolve(buf))
  })
}

export function readLocalTextFile(
  filePath: string,
  flagName: string,
  maxBytes = 10 * 1024 * 1024,
): string {
  let st
  try {
    st = statSync(filePath)
  } catch (err: any) {
    fail(
      EXIT.PARAMS,
      `Unable to read ${flagName}: ${err?.code === 'ENOENT' ? 'file not found' : 'file cannot be accessed'}`,
    )
  }
  if (!st.isFile()) {
    fail(EXIT.PARAMS, `${flagName} must point to a regular file`)
  }
  if (st.size > maxBytes) {
    fail(EXIT.PARAMS, `${flagName} exceeds ${Math.round(maxBytes / (1024 * 1024))} MB limit`)
  }
  try {
    return readFileSync(filePath, 'utf8')
  } catch {
    fail(EXIT.PARAMS, `Unable to read ${flagName}: file cannot be read`)
  }
}

export function readLocalBinaryFile(
  filePath: string,
  flagName: string,
  maxBytes = 25 * 1024 * 1024,
): Buffer {
  let st
  try {
    st = statSync(filePath)
  } catch (err: any) {
    fail(
      EXIT.PARAMS,
      `Unable to read ${flagName}: ${err?.code === 'ENOENT' ? 'file not found' : 'file cannot be accessed'}`,
    )
  }
  if (!st.isFile()) {
    fail(EXIT.PARAMS, `${flagName} must point to a regular file`)
  }
  if (st.size === 0) {
    fail(EXIT.PARAMS, `${flagName} cannot be empty`)
  }
  if (st.size > maxBytes) {
    fail(EXIT.PARAMS, `${flagName} exceeds ${Math.round(maxBytes / (1024 * 1024))} MB limit`)
  }
  try {
    return readFileSync(filePath)
  } catch {
    fail(EXIT.PARAMS, `Unable to read ${flagName}: file cannot be read`)
  }
}

function searchSessionBudget(): number {
  const raw = process.env.EASYKOL_SEARCH_SESSION_BUDGET
  if (raw !== undefined && raw !== '') {
    const n = Number(raw)
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : DEFAULT_SEARCH_SESSION_BUDGET
  }
  const active = loadActiveBudget()
  if (active && active.status !== 'CLOSED' && active.maxPoints > 0) {
    return Math.max(1, Math.round(active.maxPoints * 10))
  }
  return DEFAULT_SEARCH_SESSION_BUDGET
}

function loadSearchSession(): SearchSessionState {
  try {
    if (!existsSync(SEARCH_SESSION_PATH)) return { startedAt: Date.now(), spent: 0 }
    const state = JSON.parse(readFileSync(SEARCH_SESSION_PATH, 'utf8')) as SearchSessionState
    if (!state?.startedAt || Date.now() - state.startedAt > SEARCH_SESSION_TTL_MS)
      return { startedAt: Date.now(), spent: 0 }
    return { startedAt: state.startedAt, spent: Math.max(0, Number(state.spent) || 0), keyHint: state.keyHint,
      reservations: state.reservations ?? {} }
  } catch {
    return { startedAt: Date.now(), spent: 0 }
  }
}

const sessionLock = SEARCH_SESSION_PATH + '.lock'
const lockWait = new Int32Array(new SharedArrayBuffer(4))

// A lock is published as a nonempty directory, with its owner already recorded.
// Remove only a dead owner's unique marker. rmdir cannot remove a new owner's
// nonempty lock if another waiter recovered the abandoned lock first.
function clearAbandonedSessionLock(): void {
  try {
    const [marker] = readdirSync(sessionLock)
    if (marker) {
      const pid = Number(marker.split('-')[0])
      if (!Number.isSafeInteger(pid) || pid <= 0) return
      try { process.kill(pid, 0); return } catch (error: any) {
        if (error.code !== 'ESRCH') return
      }
      rmSync(join(sessionLock, marker), { force: true })
    }
    rmdirSync(sessionLock)
  } catch (error: any) {
    if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(error.code)) throw error
  }
}

export function withBudgetLock<T>(action: () => T): T {
  mkdirSync(CONFIG_DIR, { recursive: true, mode: 0o700 })
  const staging = mkdtempSync(sessionLock + '-')
  const marker = process.pid + '-' + randomUUID()
  const deadline = Date.now() + 10_000
  let locked = false
  const cleanUp = () => {
    if (locked) {
      renameSync(sessionLock, staging)
      locked = false
    }
    rmSync(staging, { recursive: true, force: true })
  }
  process.once('exit', cleanUp)
  try {
    writeFileSync(join(staging, marker), '', { mode: 0o600 })
    while (!locked) {
      try {
        renameSync(staging, sessionLock)
        locked = true
      } catch (error: any) {
        if (!['EEXIST', 'ENOTEMPTY', 'EPERM', 'EACCES'].includes(error.code)) throw error
        if (Date.now() >= deadline) fail(EXIT.GENERIC, 'The local search budget is busy. Retry the same request.')
        clearAbandonedSessionLock()
        Atomics.wait(lockWait, 0, 0, 10)
      }
    }
    return action()
  } finally {
    process.removeListener('exit', cleanUp)
    cleanUp()
  }
}

function updateSearchSession(change: (state: SearchSessionState) => boolean): void {
  withBudgetLock(() => {
    const state = loadSearchSession()
    if (change(state)) {
      // The temp file is on the same filesystem. Readers see one complete JSON snapshot.
      const temp = join(CONFIG_DIR, randomUUID() + '.tmp')
      try {
        writeFileSync(temp, JSON.stringify(state, null, 2), { mode: 0o600, flag: 'wx' })
        renameSync(temp, SEARCH_SESSION_PATH)
      } finally { rmSync(temp, { force: true }) }
    }
  })
}

/**
 * Block a search when this call's planned cost would push the rolling session
 * spend over the budget, unless the caller passed confirmSpend.
 * Planned cost uses --limit (worst-case bill for a full result page).
 */
export function assertSearchSessionBudget(plannedCost: number, confirmSpend: boolean, session = loadSearchSession()): void {
  const budget = searchSessionBudget()
  const planned = Math.max(0, Math.floor(plannedCost))
  const projected = session.spent + planned
  if (projected <= budget || confirmSpend) return

  fail(
    EXIT.BUDGET,
    `Search session budget exceeded: spent ${session.spent}, this call plans up to ${planned}, budget ${budget}. ` +
      `Ask the user to approve more spend, then re-run with --confirm-spend. ` +
      `Override budget via EASYKOL_SEARCH_SESSION_BUDGET.`,
    {
      hint: 'Confirm with the user before continuing paid searches',
    },
  )
}

/** Record actual billed search cost after a successful call (N = results returned). */
export function recordSearchSessionSpend(actualCost: number): void {
  const cost = Math.max(0, Math.floor(actualCost))
  if (cost <= 0) return
  const cfg = loadConfig()
  updateSearchSession(session => {
    session.spent += cost
    session.keyHint = cfg.apiKey ? maskKey(cfg.apiKey) : session.keyHint
    return true
  })
}

/** v2 quotes are task points; keep the shared session guard in raw quota (10 per point). */
export function reserveSearchTaskBudget(
  identity: string,
  quota: number,
  confirmSpend: boolean,
  allowPartial = false,
  submission?: { request: CallOptions; save: () => void },
): boolean {
  if (!Number.isSafeInteger(quota) || quota < 0) fail(EXIT.PARAMS, 'Invalid search quote in the saved request')
  let reserved = true
  updateSearchSession(state => {
    const previous = state.reservations?.[identity]
    const increase = Math.max(0, quota - (previous ?? 0))
    const active = submission ? loadActiveBudget() : null
    if (submission && !checkRequestBudget(submission.request, allowPartial, active)) {
      reserved = false
      return false
    }
    if (increase && allowPartial && !confirmSpend && state.spent + increase > searchSessionBudget()) {
      reserved = false
      return false
    }
    if (increase) assertSearchSessionBudget(increase, confirmSpend, state)
    if (submission) {
      // Persist the recovery key before the hold. Both budget checks and the
      // balance write run under this lock, and no paid call starts inside it.
      submission.save()
      if (active?.mode === 'local' && !active.searchReservations?.[identity]) {
        const points = quota / 10
        writeLocalBalance({
          ...active,
          searchReservations: { ...active.searchReservations, [identity]: points },
          reservedPoints: roundPoints((active.reservedPoints ?? 0) + points),
        })
      }
    }
    // Deferred discovery settlement still needs its initial zero-cost receipt.
    if (previous !== undefined && !increase) return false
    state.reservations = { ...state.reservations, [identity]: quota }
    state.spent += increase
    return true
  })
  return reserved
}

export function reconcileSearchTaskBudget(identity: string, quota: number): void {
  updateSearchSession(state => {
    const reserved = state.reservations?.[identity]
    if (reserved === undefined || reserved === quota) return false
    state.spent = Math.max(0, state.spent + quota - reserved)
    state.reservations![identity] = quota
    return true
  })
}

export function countSearchResults(data: unknown): number {
  if (!data || typeof data !== 'object') return 0
  const obj = data as { total?: unknown; data?: unknown }
  if (typeof obj.total === 'number' && Number.isFinite(obj.total)) return Math.max(0, Math.floor(obj.total))
  if (Array.isArray(obj.data)) return obj.data.length
  if (Array.isArray(data)) return data.length
  return 0
}

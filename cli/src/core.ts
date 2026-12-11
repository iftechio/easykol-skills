import { AsyncLocalStorage } from 'node:async_hooks'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { join } from 'node:path'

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
export const CLI_VERSION = '0.5.0'

/** Default max search quota spendable in one rolling CLI session without --confirm-spend. */
export const DEFAULT_SEARCH_SESSION_BUDGET = 50

export const CONFIG_DIR = process.env.EASYKOL_CONFIG_DIR || join(homedir(), '.easykol')
export const CONFIG_PATH = join(CONFIG_DIR, 'config.json')
const SEARCH_SESSION_PATH = join(CONFIG_DIR, 'search-session.json')
const SEARCH_SESSION_TTL_MS = 2 * 60 * 60 * 1000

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

export function saveConfig(cfg: EasykolConfig): void {
  mkdirSync(CONFIG_DIR, { recursive: true })
  writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), { mode: 0o600 })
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
export function fail(code: number, message: string, action?: Action): never {
  const resume = operationResume.getStore()
  const out: Record<string, unknown> = {
    status: 'error',
    error: { code, message: resume ? `${message} Recover with ${resume}.` : message },
    ...(resume && { resume }),
  }
  if (action) out.action = action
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
}

interface CallOptions {
  method?: string
  path: string // relative to /external/v1, or /external/v2 when explicitly selected
  body?: unknown
  query?: Record<string, string | undefined>
  version?: 1 | 2
  timeoutMs?: number
  emailTrialBearer?: string
}

function isEmailMutation({ method = 'GET', path }: CallOptions): boolean {
  return path.startsWith('/email/') && !['GET', 'HEAD'].includes(method.toUpperCase())
}

function isDiscoveryCharge({ method, path }: CallOptions): boolean {
  return method === 'POST' && (
    /^\/(?:source|full)-discovery\/tasks(?:\/[^/]+\/settle)?$/.test(path) ||
    /^\/source-discovery\/hashtag\/[^/]+\/(?:batches|tasks\/[^/]+\/retry)$/.test(path)
  )
}

async function apiFetch(opts: CallOptions): Promise<Response> {
  const cfg = loadConfig()
  if (!opts.emailTrialBearer && (!cfg.apiKey || !cfg.email)) {
    fail(EXIT.UNAUTH, 'Not authenticated. Configure your API key and email first.', {
      url: 'https://app.easykol.com/settings/api-docs',
      hint: 'API keys require a Paid, Team, or Trial plan. Free users can ask product/onboarding questions from Skill docs without an API key, or run email-check --free-trial.',
    })
  }
  const base = process.env.EASYKOL_API_BASE || cfg.apiBase || DEFAULT_API_BASE
  const qs = opts.query
    ? '?' +
      Object.entries(opts.query)
        .filter(([, v]) => v !== undefined && v !== '')
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
        .join('&')
    : ''
  const url = `${base}/external/v${opts.version ?? 1}${opts.path}${qs}`

  const authorization: Record<string, string> = opts.emailTrialBearer
    ? { Authorization: `Bearer ${opts.emailTrialBearer}` }
    : { 'ek-api-key': cfg.apiKey as string, 'ek-api-email': cfg.email as string }

  return fetch(url, {
    method: opts.method || 'GET',
    headers: {
      ...authorization,
      'content-type': 'application/json',
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    ...((opts.emailTrialBearer || isEmailMutation(opts) || isDiscoveryCharge(opts)) ? { redirect: 'manual' as const } : {}),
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
  } catch (e: any) {
    return { ok: false, status: 0, json: null, networkError: e?.message || String(e) }
  }

  if (isDiscoveryCharge(opts) && res.status >= 300 && res.status < 400) {
    return { ok: false, status: res.status, json: null, networkError: 'Discovery request returned a redirect' }
  }
  if ((opts.emailTrialBearer || isEmailMutation(opts)) && res.status >= 300 && res.status < 400) {
    return {
      ok: false,
      status: res.status,
      json: null,
      networkError: 'An email change returned a redirect. Check its current state in EasyKOL before trying again.',
    }
  }

  let text: string
  try {
    text = await res.text()
  } catch (e: any) {
    if (opts.version !== 2) throw e
    return { ok: false, status: 0, json: null, networkError: e?.message || String(e) }
  }
  return { ok: res.ok, status: res.status, json: responseJson(text) }
}

export async function apiXlsx(opts: CallOptions): Promise<Buffer> {
  const base = process.env.EASYKOL_API_BASE || loadConfig().apiBase || DEFAULT_API_BASE
  try {
    const res = await apiFetch(opts)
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
  } catch (error: any) {
    fail(EXIT.NETWORK, `Search export download failed: ${error?.message || String(error)}`)
  }
}

/** Map an HTTP failure to the right exit code + message, then exit. */
export function failHttp(base: string, r: RawResult): never {
  if (r.networkError) fail(EXIT.NETWORK, `Network error: ${r.networkError}`)
  const msg = r.json?.message || r.json?.error || `Request failed (HTTP ${r.status})`
  const lower = String(msg).toLowerCase()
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
      url: `${base}/skills/dashboard#quota`,
      hint: 'Insufficient quota — top up',
    })
  }
  if (r.status === 403) fail(EXIT.FORBIDDEN, msg)
  if (r.status >= 500 || r.status === 0) fail(EXIT.NETWORK, msg)
  fail(EXIT.GENERIC, msg)
}

/** High-level request — returns response `data`, or exits with the mapped code. */
export async function apiRequest<T = unknown>(opts: CallOptions): Promise<T> {
  const base = loadConfig().apiBase || DEFAULT_API_BASE
  const r = await apiCall(opts)
  if (r.ok) return (r.json?.data ?? r.json) as T
  if (opts.version === 2 && r.status === 404) fail(EXIT.PARAMS,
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

function searchSessionBudget(): number {
  const raw = process.env.EASYKOL_SEARCH_SESSION_BUDGET
  if (raw === undefined || raw === '') return DEFAULT_SEARCH_SESSION_BUDGET
  const n = Number(raw)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : DEFAULT_SEARCH_SESSION_BUDGET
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

function updateSearchSession(change: (state: SearchSessionState) => boolean): void {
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
    const state = loadSearchSession()
    if (change(state)) {
      // The temp file is on the same filesystem. Readers see one complete JSON snapshot.
      const temp = join(CONFIG_DIR, marker + '.tmp')
      try {
        writeFileSync(temp, JSON.stringify(state, null, 2), { mode: 0o600, flag: 'wx' })
        renameSync(temp, SEARCH_SESSION_PATH)
      } finally { rmSync(temp, { force: true }) }
    }
  } finally {
    process.removeListener('exit', cleanUp)
    cleanUp()
  }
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
export function reserveSearchTaskBudget(identity: string, quota: number, confirmSpend: boolean, allowPartial = false): boolean {
  if (!Number.isSafeInteger(quota) || quota < 0) fail(EXIT.PARAMS, 'Invalid search quote in the saved request')
  let reserved = true
  updateSearchSession(state => {
    const previous = state.reservations?.[identity]
    if (previous !== undefined && previous >= quota) return false
    const increase = quota - (previous ?? 0)
    if (allowPartial && !confirmSpend && state.spent + increase > searchSessionBudget()) {
      reserved = false
      return false
    }
    assertSearchSessionBudget(increase, confirmSpend, state)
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

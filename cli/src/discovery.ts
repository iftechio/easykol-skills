import { existsSync, linkSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import type { CommandDef, OptionDef } from './commands'
import {
  apiCall, apiRequest, CONFIG_DIR, DEFAULT_API_BASE, emit, EXIT, fail, failHttp, loadConfig,
  reconcileSearchTaskBudget, required, reserveSearchTaskBudget,
} from './core'
import { searchRequestIdentity } from './search'

type Kind = 'source-discovery' | 'full-discovery'
type Options = Record<string, any>
const fullLaneOptions: Record<string, string[]> = {
  'youtube-keyword': ['geo', 'lang', 'duration', 'sort_by', 'upload_date'],
  'tiktok-keyword': ['region', 'sortType', 'publishTimeType'],
  'instagram-keyword': ['searchType', 'sortType'],
  'tiktok-hashtag': [],
  'instagram-hashtag': ['sortType'],
}
const fullFilters = ['countries', 'languages', 'followerRanges', 'viewCountRanges', 'averageLikeCountRanges',
  'hasEmail', 'isVerified', 'updatedWithin60Days', 'hasTkShop']
const sourceMethods: Record<string, { term: string; count?: string; options?: string[] }> = {
  tiktok_keyword: { term: 'searchInput', count: 'maxCount', options: ['sortType', 'publishTimeType'] },
  tiktok_hashtag: { term: 'tag', count: 'maxVideoCount' },
  tiktok_bgm: { term: 'musicUrl', count: 'maxVideoCount' },
  tiktok_following: { term: 'uniqueId', count: 'maxCount' },
  tiktok_followers: { term: 'uniqueId', count: 'maxCount' },
  instagram_keyword: { term: 'query', count: 'maxVideoCount', options: ['contentType', 'sortType'] },
  instagram_hashtag: { term: 'tag', count: 'maxVideoCount', options: ['sortType'] },
  instagram_following: { term: 'username', count: 'maxCount' },
  instagram_followers: { term: 'username', count: 'maxCount' },
  instagram_tagged: { term: 'username', count: 'maxVideoCount' },
  instagram_recommended_list: { term: 'profileUrls' },
  youtube_keyword: { term: 'searchInput', count: 'maxVideoCount', options: ['geo', 'lang', 'duration', 'sortBy', 'uploadDate'] },
}
const project = { flags: '--project-id <id>', description: 'own EasyKOL project ID (required for quote and submit)' }
const term = { flags: '--term <text>', description: 'search term, hashtag, username or music URL for this source' }
const options = { flags: '--options-json <json>', description: 'platform-specific options as a JSON object' }
const taskIdOption = { flags: '--task-id <id>', description: 'existing discovery task ID (required)' }
const sourceOptions = [
  project, { flags: '--method <name>', description: Object.keys(sourceMethods).join(' | ') }, term,
  { flags: '--seeds <list>', description: 'instead of --term: comma-separated TikTok following usernames or Instagram recommended-list profile URLs' },
  { flags: '--count <n>', description: 'website collection count for this source; omitted uses its normal default' }, options,
]
const fullOptions = [
  project, { flags: '--lane <name>', description: Object.keys(fullLaneOptions).join(' | ') }, term,
  { flags: '--filters-json <json>', description: 'website result filters as a JSON object' }, options,
]

export function intOption(raw: string | undefined, name: string, min: number, max = Number.MAX_SAFE_INTEGER) {
  if (raw === undefined) return undefined
  const n = Number(raw)
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(n) || n < min || n > max)
    fail(EXIT.PARAMS, `Invalid ${name}: expected a whole number from ${min} to ${max}`)
  return n
}

function objectOption(raw: string | undefined, name: string, allowed?: string[]) {
  if (raw === undefined) return undefined
  let value
  try { value = JSON.parse(raw) } catch { fail(EXIT.PARAMS, `Invalid JSON for ${name}`) }
  if (!value || typeof value !== 'object' || Array.isArray(value))
    fail(EXIT.PARAMS, `${name} requires a JSON object`)
  if (allowed && Object.keys(value).some(key => !allowed.includes(key)))
    fail(EXIT.PARAMS, `Unsupported property for ${name}; allowed: ${allowed.join(', ') || 'none'}`)
  return value as Record<string, unknown>
}

function resultFilters(raw: string) {
  const filters = objectOption(raw, '--filters-json', fullFilters)!
  for (const field of ['followerRanges', 'viewCountRanges', 'averageLikeCountRanges']) {
    const ranges = filters[field]
    if (ranges !== undefined && (!Array.isArray(ranges) || ranges.some(range =>
      !range || typeof range !== 'object' || Array.isArray(range) || Object.keys(range).length === 0 ||
      Object.keys(range).some(key => key !== 'min' && key !== 'max'))))
      fail(EXIT.PARAMS, `${field} requires ranges containing min and/or max`)
  }
  return filters
}

function requestBody(kind: Kind, opts: Options): Record<string, unknown> {
  const projectId = required(opts.projectId?.trim(), '--project-id')
  if (kind === 'full-discovery') {
    const lane = required(opts.lane, '--lane')
    if (!Object.hasOwn(fullLaneOptions, lane)) fail(EXIT.PARAMS, 'Unsupported full discovery lane')
    return { lane, projectId, term: required(opts.term?.trim(), '--term'),
      ...(opts.filtersJson === undefined ? {} : { filters: resultFilters(opts.filtersJson) }),
      ...(opts.optionsJson === undefined ? {} : { options: objectOption(opts.optionsJson, '--options-json', fullLaneOptions[lane]) }) }
  }
  const method: string = required(opts.method, '--method')
  if (!Object.hasOwn(sourceMethods, method)) fail(EXIT.PARAMS, 'Unsupported source discovery method')
  const spec = sourceMethods[method]
  const input: Record<string, unknown> = { method, projectId }
  if (opts.seeds !== undefined) {
    if (opts.term !== undefined || !['tiktok_following', 'instagram_recommended_list'].includes(method))
      fail(EXIT.PARAMS, '--seeds replaces --term for tiktok_following or instagram_recommended_list')
    const seeds = opts.seeds.split(',').map((s: string) => s.trim())
    if (seeds.some((s: string) => !s)) fail(EXIT.PARAMS, '--seeds contains an empty entry')
    input[method === 'tiktok_following' ? 'uniqueIds' : 'profileUrls'] = seeds
  } else {
    const value = required(opts.term?.trim(), '--term')
    input[spec.term] = spec.term === 'profileUrls' ? [value] : value
  }
  if (opts.count !== undefined) {
    if (!spec.count) fail(EXIT.PARAMS, 'This method uses the number of provided seeds; omit --count')
    input[spec.count] = intOption(opts.count, '--count', 1)
  }
  if (method === 'tiktok_keyword') Object.assign(input, { sortType: 0, publishTimeType: 0 })
  if (method === 'instagram_keyword') input.contentType = 'post'
  return Object.assign(input, objectOption(opts.optionsJson, '--options-json', spec.options ?? []))
}

const journal = join(CONFIG_DIR, 'discovery-tasks')
export const receiptPath = (identity: string, type: string) => join(journal, `${identity}.${type}.json`)

// Publish complete receipts atomically. Concurrent copies of the same request share the first receipt.
export function keepReceipt<T>(path: string, value: T): T {
  mkdirSync(journal, { recursive: true, mode: 0o700 })
  const tmp = join(journal, randomUUID())
  writeFileSync(tmp, JSON.stringify(value), { mode: 0o600, flag: 'wx' })
  try {
    try { linkSync(tmp, path) } catch (err: any) { if (err.code !== 'EEXIST') throw err }
    return JSON.parse(readFileSync(path, 'utf8'))
  } finally { rmSync(tmp, { force: true }) }
}

function taskPath(kind: Kind, id: string) { return `/${kind}/tasks/${encodeURIComponent(id)}` }
function settleFullTask(task: Options, id: string) {
  if (typeof task.chargedPoints !== 'number') return
  const actual = task.chargedPoints * 10
  if (Number.isSafeInteger(actual) && actual >= 0) reconcileSearchTaskBudget(id, actual)
}

async function status(kind: Kind, id: string) {
  const task = await apiRequest<Options>({ path: taskPath(kind, id), timeoutMs: 30_000 })
  if (kind === 'full-discovery' && task?.taskId === id) {
    const ref = receiptPath(searchRequestIdentity(`${kind}:task:${id}`), 'reservation')
    if (existsSync(ref)) settleFullTask(task, JSON.parse(readFileSync(ref, 'utf8')))
  }
  return task
}

function quote(kind: Kind, body: Record<string, unknown>) {
  return apiRequest<Options>({ method: 'POST', path: `/${kind}/quote`, body, timeoutMs: 30_000 })
}

export async function charge(path: string, body: unknown, reservation: string, recovery: string) {
  let response
  try { response = await apiCall({ method: 'POST', path, body, timeoutMs: 60_000 }) }
  catch { fail(EXIT.NETWORK, recovery) }
  if (!response.ok) {
    if (response.networkError || response.status >= 500 || [408, 429].includes(response.status))
      fail(EXIT.NETWORK, recovery)
    if (response.status !== 409) reconcileSearchTaskBudget(reservation, 0)
    failHttp(loadConfig().apiBase || DEFAULT_API_BASE, response)
  }
  return response.json?.data ?? response.json
}

async function submit(kind: Kind, opts: Options) {
  const key: string = required(opts.idempotencyKey, '--idempotency-key')
  const validKey = kind === 'full-discovery'
    ? /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    : /^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/
  if (!validKey.test(key)) fail(EXIT.PARAMS, kind === 'full-discovery'
    ? 'Full discovery requires a stable UUID for --idempotency-key'
    : '--idempotency-key must contain 8–128 letters, digits, periods, underscores, colons or hyphens and start with a letter or digit')
  const input = requestBody(kind, opts)
  const id = searchRequestIdentity(`${kind}:submission:${key}`)
  const receipt = receiptPath(id, 'intent')
  const conflict = 'This idempotency key belongs to a different discovery request'
  if (existsSync(receipt) && !isDeepStrictEqual(JSON.parse(readFileSync(receipt, 'utf8')), input))
    fail(EXIT.PARAMS, conflict)
  const created = receiptPath(id, 'created')
  if (existsSync(created)) return emit(await status(kind, JSON.parse(readFileSync(created, 'utf8'))))
  const price = await quote(kind, input)
  let quota = 0
  if (kind === 'source-discovery') {
    quota = price?.taskPoints * 10
    if (price?.method !== input.method || typeof price.taskPoints !== 'number' || !Number.isSafeInteger(quota) || quota <= 0)
      fail(EXIT.NETWORK, 'Invalid source discovery quote; no task was submitted')
  } else {
    if (price?.lane !== input.lane || price?.projectId !== input.projectId || price?.billingBasis !== 'delivered_creators' ||
      price?.totalPoints !== null || !Number.isSafeInteger(price.creatorsPerUnit) || price.creatorsPerUnit <= 0 ||
      !Number.isFinite(price.pointsPerUnit) || price.pointsPerUnit <= 0)
      fail(EXIT.NETWORK, 'Invalid full discovery quote; no task was submitted')
    if (!opts.confirmSpend)
      fail(EXIT.BUDGET, `Full discovery bills ${price.pointsPerUnit} AI credits per ${price.creatorsPerUnit} delivered creators; the total has no quoted cap. Use --confirm-spend only with approval for that billing basis.`)
  }
  if (!isDeepStrictEqual(keepReceipt(receipt, input), input)) fail(EXIT.PARAMS, conflict)
  reserveSearchTaskBudget(id, quota, Boolean(opts.confirmSpend))
  const body = { ...input, [kind === 'full-discovery' ? 'submissionId' : 'idempotencyKey']: key }
  const recover = `Outcome uncertain. Repeat the same command with --idempotency-key ${key} to recover this task.`
  const task = await charge(`/${kind}/tasks`, body, id, recover)
  if (typeof task?.taskId !== 'string' || !task.taskId || typeof task.status !== 'string' ||
    task.projectId !== input.projectId || (kind === 'full-discovery' ? task.lane !== input.lane : task.method !== input.method))
    fail(EXIT.NETWORK, recover)
  if (kind === 'full-discovery') {
    keepReceipt(receiptPath(searchRequestIdentity(`${kind}:task:${task.taskId}`), 'reservation'), id)
    settleFullTask(task, id)
  }
  keepReceipt(created, task.taskId)
  emit(task)
}

async function settle(opts: Options) {
  const taskId: string = required(opts.taskId?.trim(), '--task-id')
  const max = opts.maxPoints === undefined ? undefined : Number(opts.maxPoints)
  if (max !== undefined && (!opts.maxPoints.trim() || !Number.isFinite(max) || max < 0))
    fail(EXIT.PARAMS, '--max-points must be a nonnegative number')
  const task = await status('full-discovery', taskId)
  if (task?.taskId !== taskId) fail(EXIT.NETWORK, 'The API did not confirm the requested task ID')
  if (task.status === 'COMPLETED') return emit(task)
  if (task.status !== 'RESULT_READY') fail(EXIT.PARAMS, 'This task has no result awaiting settlement')
  const pending = task.pendingSettlement
  const quota = pending?.points * 10
  if (typeof pending?.points !== 'number' || !Number.isSafeInteger(quota) || quota < 0 ||
    !Number.isSafeInteger(pending?.creators) || pending.creators < 0)
    fail(EXIT.NETWORK, 'Unable to verify the frozen settlement amount; read the existing task status')
  if (!opts.confirmSpend || (max !== undefined && pending.points > max))
    fail(EXIT.BUDGET, `The existing task has ${pending.creators} creators awaiting settlement for ${pending.points} AI credits. Use --confirm-spend with approval for this amount and an adequate --max-points if provided.`)

  const byTask = searchRequestIdentity(`full-discovery:task:${taskId}`)
  const reservation = keepReceipt(receiptPath(byTask, 'reservation'), byTask)
  reserveSearchTaskBudget(reservation, quota, true)
  const path = taskPath('full-discovery', taskId)
  const recover = `Settlement outcome uncertain. Read full-discovery-status --task-id ${taskId} before retrying settlement on the same task.`
  const result = await charge(`${path}/settle`, {}, reservation, recover)
  if (result?.taskId !== taskId || result.status !== 'COMPLETED' || typeof result.chargedPoints !== 'number')
    fail(EXIT.NETWORK, recover)
  settleFullTask(result, reservation)
  emit(result)
}

function commands(kind: Kind): CommandDef[] {
  const full = kind === 'full-discovery'
  const input = full ? fullOptions : sourceOptions
  const pageOptions: OptionDef[] = full ? [
    { flags: '--offset <n>', description: 'nextOffset from the previous page (default 0)' },
    { flags: '--limit <n>', description: 'page size 1–100 (default 50)' },
  ] : [
    { flags: '--page <n>', description: 'page number starting at 1' },
    { flags: '--page-size <n>', description: 'page size 1–100 (default 20)' },
  ]
  return [
    { name: `${kind}-quote`, summary: 'Quote the website collection parameters', billing: 'free', options: input,
      async run(opts) { emit(await quote(kind, requestBody(kind, opts))) } },
    { name: `${kind}-submit`, summary: 'Submit once and return the task ID for checking progress',
      billing: full ? 'website rate per delivered creator; final total depends on results' : 'website source-discovery quote',
      options: [...input,
        { flags: '--idempotency-key <key>', description: full ? 'stable UUID required for submission and retries' : 'stable 8–128 character key required for submission and retries' },
        { flags: '--confirm-spend', description: full ? 'approve a result-based total without a quoted maximum' : 'use granted approval to exceed the local search session budget' }],
      async run(opts) { await submit(kind, opts) } },
    { name: `${kind}-status`, summary: 'Read status and available progress for an existing task', billing: 'free', options: [taskIdOption],
      async run(opts) { emit(await status(kind, required(opts.taskId, '--task-id'))) } },
    { name: `${kind}-results`, summary: 'Read a page of results from an existing task', billing: 'free', options: [taskIdOption, ...pageOptions],
      async run(opts) {
        const query = full ? { offset: intOption(opts.offset, '--offset', 0)?.toString(), limit: intOption(opts.limit, '--limit', 1, 100)?.toString() } :
          { page: intOption(opts.page, '--page', 1)?.toString(), pageSize: intOption(opts.pageSize, '--page-size', 1, 100)?.toString() }
        emit(await apiRequest({ path: `${taskPath(kind, required(opts.taskId, '--task-id'))}/results`, query, timeoutMs: 30_000 }))
      } },
  ]
}

export const DISCOVERY_COMMANDS: CommandDef[] = [
  ...commands('source-discovery'), ...commands('full-discovery'),
  { name: 'full-discovery-settle', summary: 'Settle frozen results on the same task after the prior balance was insufficient',
    billing: 'pendingSettlement.points shown by status; already completed tasks are read for free',
    options: [taskIdOption,
      { flags: '--confirm-spend', description: 'use existing user approval for the exact outstanding settlement amount' },
      { flags: '--max-points <n>', description: 'optional maximum authorized outstanding charge in AI credits' }],
    async run(opts) { await settle(opts) } },
  { name: 'full-discovery-list', summary: 'List your background discovery tasks', billing: 'free', options: [project,
    { flags: '--cursor <cursor>', description: 'opaque nextCursor from the previous page' },
    { flags: '--limit <n>', description: 'page size 1–50 (default 20)' }],
    async run(opts) { emit(await apiRequest({ path: '/full-discovery/tasks', timeoutMs: 30_000, query: {
      projectId: opts.projectId, cursor: opts.cursor, limit: intOption(opts.limit, '--limit', 1, 50)?.toString(),
    } })) } },
]

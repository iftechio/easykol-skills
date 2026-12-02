import { existsSync, readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import type { CommandDef } from './commands'
import {
  apiCall, apiRequest, DEFAULT_API_BASE, emit, EXIT, fail, failHttp, loadConfig,
  reconcileSearchTaskBudget, required, reserveSearchTaskBudget,
} from './core'
import { charge, intOption, keepReceipt, receiptPath } from './discovery'
import { searchRequestIdentity } from './search'

type Options = Record<string, any>
type Item = { tag: string; maxVideoCount: number }
type Round = { mode: 'select' | 'continue'; items: Item[] }
type Price = Item & { taskPoints: number }
type Batch = {
  rootTaskId: string; batchId: string; mode: string; requestedItems?: Item[] | null; items: Price[]; totalTaskPoints: number
  tasks: {taskId: string; tag: string; status: string; isTerminated: boolean; manualRetryOfTaskId?: string}[]
}

const rootOption = { flags: '--root-task-id <id>', description: 'original TikTok or Instagram source-discovery hashtag task ID' }
const batchOption = { flags: '--batch-id <id>', description: 'stable batch ID (1–100 characters); reuse the same ID to recover a round' }
const childOption = { flags: '--task-id <id>', description: 'child task ID from this batch' }
const roundOptions = [rootOption,
  { flags: '--mode <name>', description: 'select (first batch) or continue (another round)' },
  { flags: '--items-json <array>', description: 'selected tags and per-tag counts: [{"tag":"fern","maxVideoCount":300}]' },
]
const spendOptions = [
  { flags: '--max-points <n>', description: 'maximum AI credits authorized for this operation' },
  { flags: '--confirm-spend', description: 'use existing authorization to exceed the rolling session budget' },
]
function rootId(opts: Options): string { return required(opts.rootTaskId?.trim(), '--root-task-id') }
function batchId(opts: Options): string {
  const value: string = required(opts.batchId?.trim(), '--batch-id')
  if (value.length > 100) fail(EXIT.PARAMS, '--batch-id is longer than 100 characters')
  return value
}
const rootPath = (id: string) => `/source-discovery/hashtag/${encodeURIComponent(id)}`
const batchPath = (id: string, batch: string) => `${rootPath(id)}/batches/${encodeURIComponent(batch)}`
const normalize = (tag: string) => tag.replace('#', '').trim().replace(/ /g, '').toLowerCase()

function roundInput(opts: Options): Round {
  if (!['select', 'continue'].includes(opts.mode)) fail(EXIT.PARAMS, '--mode must be select or continue')
  const raw: string = required(opts.itemsJson, '--items-json')
  let values
  try { values = JSON.parse(raw) } catch { fail(EXIT.PARAMS, 'Invalid JSON for --items-json') }
  if (!Array.isArray(values) || !values.length || values.length > 51) fail(EXIT.PARAMS, 'Select 1–51 tags')
  const seen = new Set<string>()
  const items = values.map((v): Item => {
    if (typeof v?.tag !== 'string' || !Number.isSafeInteger(v.maxVideoCount) || v.maxVideoCount < 1 ||
      Object.keys(v).some(k => !['tag', 'maxVideoCount'].includes(k))) fail(EXIT.PARAMS, 'Each item requires tag and a positive integer maxVideoCount')
    const tag = normalize(v.tag)
    if (!tag || seen.has(tag)) fail(EXIT.PARAMS, 'Selected tags must be nonempty and unique')
    seen.add(tag)
    return { tag, maxVideoCount: v.maxVideoCount }
  })
  if (opts.mode === 'select' && items.some(i => i.maxVideoCount !== items[0].maxVideoCount))
    fail(EXIT.PARAMS, 'First-batch selections use the same count per tag')
  return { mode: opts.mode, items }
}

function rawQuota(points: number): number {
  const value = points * 10
  if (typeof points !== 'number' || !Number.isSafeInteger(value) || value <= 0)
    fail(EXIT.NETWORK, 'The hashtag collection price is missing or invalid')
  return value
}

async function quoteRound(root: string, input: Round) {
  const state = await apiRequest<Options>({ path: rootPath(root), timeoutMs: 30_000 })
  if (state?.rootTaskId !== root || !['TIKTOK', 'INSTAGRAM'].includes(state.platform) || !Array.isArray(state.tags))
    fail(EXIT.NETWORK, 'The response did not identify the requested hashtag root')
  if (!state.canCreateBatch || state.superseded) fail(EXIT.PARAMS, 'This root task cannot start another batch; read its status and superseded flag')
  if (!Number.isSafeInteger(state.videoStep) || state.videoStep <= 0 || !Number.isSafeInteger(state.maxVideoCount))
    fail(EXIT.NETWORK, 'Invalid hashtag discovery pricing metadata')
  const perStep = rawQuota(state.pointsPerStep)
  const items = input.items.map(item => {
    const tag = state.tags.find((t: Options) => t.tag === item.tag)
    if (!tag || tag.running || tag.hasMore !== true) fail(EXIT.PARAMS, `Tag unavailable for collection: ${item.tag}`)
    if (item.maxVideoCount % state.videoStep !== 0 || item.maxVideoCount > state.maxVideoCount)
      fail(EXIT.PARAMS, `Count for ${item.tag} must be a multiple of ${state.videoStep}, up to ${state.maxVideoCount}`)
    return { ...item, taskPoints: item.maxVideoCount / state.videoStep * perStep / 10 }
  })
  const totalTaskPoints = items.reduce((sum, item) => sum + rawQuota(item.taskPoints), 0) / 10
  return { rootTaskId: root, mode: input.mode, items, totalTaskPoints }
}

function checkPrice(points: number, max: string | undefined) {
  const quota = rawQuota(points)
  if (max !== undefined) {
    if (!max.trim() || !Number.isFinite(Number(max)) || Number(max) < 0) fail(EXIT.PARAMS, '--max-points must be a nonnegative number')
    if (points > Number(max)) fail(EXIT.BUDGET, `This operation costs ${points} AI credits, above --max-points ${max}`)
  }
  return quota
}

async function readBatch(root: string, batch: string, optional = false): Promise<Batch | undefined> {
  const r = await apiCall({ path: batchPath(root, batch), timeoutMs: 30_000 })
  if (!r.ok) {
    if (optional && r.status === 404) return undefined
    failHttp(loadConfig().apiBase || DEFAULT_API_BASE, r)
  }
  const data = r.json?.data ?? r.json
  if (data?.rootTaskId !== root || data.batchId !== batch || !Array.isArray(data.items) || !Array.isArray(data.tasks))
    fail(EXIT.NETWORK, 'The response did not identify the requested hashtag batch')
  return data
}

function matchesRound(batch: Batch, input: Round, hasReceipt: boolean): boolean {
  const accepted = batch.items.map(({ tag, maxVideoCount }) => ({ tag, maxVideoCount }))
  // Older batches sometimes retained only the accepted tags. Trust a locally recorded
  // selection for that batch ID, or require a complete match before returning it as recovered.
  const requested = batch.requestedItems ?? (hasReceipt ? input.items : accepted)
  return batch.mode === input.mode && isDeepStrictEqual(requested, input.items) &&
    accepted.length > 0 && new Set(accepted.map(i => i.tag)).size === accepted.length &&
    accepted.every(i => input.items.some(selection => selection.tag === i.tag && selection.maxVideoCount === i.maxVideoCount)) &&
    rawQuota(batch.totalTaskPoints) === batch.items.reduce((sum, i) => sum + rawQuota(i.taskPoints), 0)
}

async function submitRound(opts: Options) {
  const root = rootId(opts), batch = batchId(opts), input = roundInput(opts)
  const id = searchRequestIdentity(`hashtag:batch:${batch}`)
  const path = receiptPath(id, 'intent')
  const request = { rootTaskId: root, ...input }
  const prior = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : undefined
  if (prior && !isDeepStrictEqual(prior.request, request)) fail(EXIT.PARAMS, 'This batch ID belongs to another round')
  const existing = await readBatch(root, batch, true)
  if (existing) {
    if (!matchesRound(existing, input, Boolean(prior))) fail(EXIT.PARAMS, 'This batch ID already has different selections')
    reconcileSearchTaskBudget(id, rawQuota(existing.totalTaskPoints))
    return emit(existing)
  }
  // A lost acknowledgement can leave the selected tags running. A persisted quote lets the
  // server recover the same batch ID without trying to price it again as new work.
  const points: number = prior?.points ?? (await quoteRound(root, input)).totalTaskPoints
  const quota = checkPrice(points, opts.maxPoints)
  const saved = keepReceipt(path, { request, points })
  if (!isDeepStrictEqual(saved.request, request) || saved.points !== points) fail(EXIT.PARAMS, 'This batch ID belongs to another quote')
  reserveSearchTaskBudget(id, quota, Boolean(opts.confirmSpend))
  const recover = `Outcome uncertain. Read hashtag-discovery-batch --root-task-id ${root} --batch-id ${batch}; recover only with the original batch ID.`
  const result = await charge(`${rootPath(root)}/batches`, { batchId: batch, ...input, maxTaskPoints: points }, id, recover)
  if (result?.rootTaskId !== root || result.batchId !== batch || !Array.isArray(result.items) || !Array.isArray(result.tasks) ||
    !matchesRound(result, input, true) || result.totalTaskPoints > points)
    fail(EXIT.NETWORK, recover)
  reconcileSearchTaskBudget(id, rawQuota(result.totalTaskPoints))
  emit(result)
}

async function retryChild(opts: Options) {
  const root = rootId(opts), batch = batchId(opts), child: string = required(opts.taskId?.trim(), '--task-id')
  const id = searchRequestIdentity(`hashtag:retry:${root}:${child}`)
  const state = (await readBatch(root, batch))!
  const acknowledged = receiptPath(id, 'created')
  const knownId = existsSync(acknowledged) ? JSON.parse(readFileSync(acknowledged, 'utf8')) : undefined
  const replacement = state.tasks.find(t => t.manualRetryOfTaskId === child || t.taskId === knownId)
  if (replacement) return emit({ task: replacement, batch: state })
  const previous = state.tasks.find(t => t.taskId === child)
  const path = receiptPath(id, 'intent')
  const prior = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : undefined
  if (prior && prior.batch !== batch) fail(EXIT.PARAMS, 'This child retry belongs to a different batch')
  if (!prior && (!previous || previous.status !== 'FAILED' || previous.isTerminated))
    fail(EXIT.PARAMS, 'The selected child is not a failed, retryable task in this batch')
  const points = prior?.points ?? state.items.find(i => i.tag === previous?.tag)?.taskPoints
  const quota = checkPrice(points, opts.maxPoints)
  const saved = keepReceipt(path, { batch, points })
  if (saved.batch !== batch || saved.points !== points) fail(EXIT.PARAMS, 'Different outstanding retry quote for this child')
  reserveSearchTaskBudget(id, quota, Boolean(opts.confirmSpend))
  const recover = `Retry outcome uncertain. Read hashtag-discovery-batch --root-task-id ${root} --batch-id ${batch}. Recover only with the same failed child ID ${child}.`
  const data = await charge(`${rootPath(root)}/tasks/${encodeURIComponent(child)}/retry`, { maxTaskPoints: points }, id, recover)
  if (typeof data?.task?.taskId !== 'string' || data.task.taskId === child || data.batch?.batchId !== batch ||
    data.batch.rootTaskId !== root || !data.batch.tasks?.some((t: Options) => t.taskId === data.task.taskId))
    fail(EXIT.NETWORK, recover)
  keepReceipt(acknowledged, data.task.taskId)
  emit(data)
}

export const HASHTAG_COMMANDS: CommandDef[] = [
  { name: 'hashtag-discovery-tags', summary: 'Read the source hashtag, related suggestions and continuation availability', billing: 'free', options: [rootOption],
    async run(opts) { emit(await apiRequest({ path: rootPath(rootId(opts)), timeoutMs: 30_000 })) } },
  { name: 'hashtag-discovery-quote', summary: 'Quote the exact tags and quantities for one selection or continuation', billing: 'free', options: roundOptions,
    async run(opts) { emit(await quoteRound(rootId(opts), roundInput(opts))) } },
  { name: 'hashtag-discovery-submit', summary: 'Create or recover one batch for the original hashtag task', billing: 'sum of the per-tag prices in the round quote',
    options: [...roundOptions, batchOption, ...spendOptions], run: submitRound },
  { name: 'hashtag-discovery-batch', summary: 'Read a batch and its child task IDs and statuses', billing: 'free', options: [rootOption, batchOption],
    async run(opts) { emit(await readBatch(rootId(opts), batchId(opts))) } },
  { name: 'hashtag-discovery-results', summary: 'Read one page of a child task’s matched creators', billing: 'free', options: [rootOption, childOption,
    { flags: '--page <n>', description: 'page number, starting at 1' }, { flags: '--page-size <n>', description: 'page size, 1–100' }],
    async run(opts) {
      const task: string = required(opts.taskId?.trim(), '--task-id')
      emit(await apiRequest({ path: `${rootPath(rootId(opts))}/tasks/${encodeURIComponent(task)}/results`, timeoutMs: 30_000, query: {
        page: intOption(opts.page, '--page', 1, 21474836)?.toString(), pageSize: intOption(opts.pageSize, '--page-size', 1, 100)?.toString(),
      } }))
    } },
  { name: 'hashtag-discovery-retry', summary: 'Retry the original failed child once at its saved per-tag price',
    billing: 'one new collection for the failed tag; reuses the original failed task ID on recovery',
    options: [rootOption, batchOption, childOption, ...spendOptions], run: retryChild },
]

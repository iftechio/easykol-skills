import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { CommandDef, OptionDef } from './commands'
import {
  apiCall,
  apiRequest,
  currentApiBase,
  emit,
  EXIT,
  fail,
  failHttp,
  required,
} from './core'

const PLATFORMS = ['TIKTOK', 'INSTAGRAM', 'YOUTUBE'] as const
const DEPTHS = ['quick', 'standard', 'deep'] as const
const CATEGORIES = ['disclosed', 'signal', 'mention'] as const
const RELATIONSHIPS = ['paid', 'affiliate', 'gifted', 'partnership', 'unconfirmed'] as const
const ITEM_SORTS = ['default', 'views', 'likes', 'comments', 'publishedAt'] as const
const CREATOR_SORTS = ['default', 'followers', 'posts', 'disclosed', 'views'] as const
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const REQUEST_ID_RE = /^[a-zA-Z0-9_-]{8,100}$/
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const DEFAULT_WINDOW_DAYS = 90

type Platform = (typeof PLATFORMS)[number]
type Depth = (typeof DEPTHS)[number]

function parseCsv(raw?: string): string[] | undefined {
  if (!raw) return undefined
  const items = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  return items.length ? items : undefined
}

function parsePlatforms(raw: string | undefined, requiredFlag = false): Platform[] | undefined {
  const list = parseCsv(raw)
  if (!list) {
    if (requiredFlag) fail(EXIT.PARAMS, 'Missing required option --platforms (e.g. TIKTOK,INSTAGRAM,YOUTUBE)')
    return undefined
  }
  const normalized: Platform[] = []
  const seen = new Set<string>()
  for (const item of list) {
    const up = item.toUpperCase()
    if (!PLATFORMS.includes(up as Platform)) {
      fail(EXIT.PARAMS, `Unsupported platform "${item}". Use TIKTOK, INSTAGRAM, and/or YOUTUBE.`)
    }
    if (!seen.has(up)) {
      seen.add(up)
      normalized.push(up as Platform)
    }
  }
  return normalized
}

function parseDepth(raw?: string, fallback?: Depth): Depth | undefined {
  if (raw === undefined) return fallback
  const low = raw.trim().toLowerCase()
  if (!DEPTHS.includes(low as Depth)) {
    fail(EXIT.PARAMS, `--depth must be quick (10 credits), standard (20 credits), or deep (30 credits)`)
  }
  return low as Depth
}

function parseScope(raw?: string): 'brand' | 'product' | undefined {
  if (raw === undefined) return undefined
  const low = raw.trim().toLowerCase()
  if (low !== 'brand' && low !== 'product') {
    fail(EXIT.PARAMS, '--scope must be brand or product')
  }
  return low
}

function parseEnumCsv(
  raw: string | undefined,
  allowed: readonly string[],
  flag: string,
  uppercase = false,
): string | undefined {
  const list = parseCsv(raw)
  if (!list) return undefined
  const normalized = list.map((v) => (uppercase ? v.toUpperCase() : v.toLowerCase()))
  for (const item of normalized) {
    if (!allowed.includes(item)) {
      fail(EXIT.PARAMS, `Invalid ${flag} value "${item}". Allowed: ${allowed.join(', ')}`)
    }
  }
  return [...new Set(normalized)].join(',')
}

function parseIntRange(raw: string | undefined, flag: string, min: number, max: number): number | undefined {
  if (raw === undefined) return undefined
  const n = Number(raw)
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(n) || n < min || n > max) {
    fail(EXIT.PARAMS, `${flag} must be an integer between ${min} and ${max}`)
  }
  return n
}

function parseUuid(raw: string | undefined, flag: string): string {
  const value = required<string>(raw?.trim(), flag)
  if (!UUID_RE.test(value)) {
    fail(EXIT.PARAMS, `${flag} must be a valid UUID`)
  }
  return value
}

function parseIsoDate(raw: string, flag: string): string {
  if (!DATE_RE.test(raw)) {
    fail(EXIT.PARAMS, `${flag} must use YYYY-MM-DD format`)
  }
  const dt = new Date(`${raw}T00:00:00Z`)
  if (!Number.isFinite(dt.getTime()) || dt.toISOString().slice(0, 10) !== raw) {
    fail(EXIT.PARAMS, `${flag} is not a valid calendar date`)
  }
  return raw
}

function defaultDateRange(): { fromDate: string; toDate: string } {
  const now = new Date()
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  const start = new Date(end.getTime() - (DEFAULT_WINDOW_DAYS - 1) * 24 * 60 * 60 * 1000)
  return {
    fromDate: start.toISOString().slice(0, 10),
    toDate: end.toISOString().slice(0, 10),
  }
}

function readJsonFile(path: string, flag: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch (err: any) {
    fail(EXIT.PARAMS, `Unable to read JSON from ${flag} (${path}): ${err?.message || String(err)}`)
  }
}

function unwrapPlanObject(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    fail(EXIT.PARAMS, 'Research plan must be a JSON object')
  }
  let candidate = raw as Record<string, unknown>
  if (candidate.status === 'ok' && candidate.data && typeof candidate.data === 'object' && !Array.isArray(candidate.data)) {
    candidate = candidate.data as Record<string, unknown>
  }
  if (candidate.plan && typeof candidate.plan === 'object' && !Array.isArray(candidate.plan)) {
    candidate = candidate.plan as Record<string, unknown>
  }
  const { charge: _c, suggestedDateRange: _d, ...plan } = candidate
  return plan
}

function parseCreatorsInput(opts: Record<string, any>, maxCount: number): Array<{ platform: Platform; creatorId: string }> {
  if (opts.creators && opts.creatorsJson) {
    fail(EXIT.PARAMS, 'Provide either --creators or --creators-json, not both')
  }
  let rawItems: Array<{ platform: string; creatorId: string }>
  if (opts.creatorsJson) {
    let parsed: unknown
    try {
      parsed = JSON.parse(opts.creatorsJson)
    } catch {
      fail(EXIT.PARAMS, 'Invalid JSON for --creators-json')
    }
    if (!Array.isArray(parsed)) {
      fail(EXIT.PARAMS, '--creators-json must be a JSON array of { platform, creatorId }')
    }
    rawItems = parsed.map((entry: any) => ({
      platform: String(entry?.platform ?? '').toUpperCase(),
      creatorId: String(entry?.creatorId ?? '').trim(),
    }))
  } else {
    const entries = parseCsv(opts.creators)
    if (!entries?.length) {
      fail(EXIT.PARAMS, 'Provide --creators (e.g. TIKTOK:12345,INSTAGRAM:67890) or --creators-json')
    }
    rawItems = entries.map((entry) => {
      const idx = entry.indexOf(':')
      if (idx <= 0) {
        fail(EXIT.PARAMS, `Invalid --creators entry "${entry}". Use PLATFORM:creatorId (e.g. TIKTOK:12345).`)
      }
      return {
        platform: entry.slice(0, idx).trim().toUpperCase(),
        creatorId: entry.slice(idx + 1).trim(),
      }
    })
  }
  if (!rawItems.length || rawItems.length > maxCount) {
    fail(EXIT.PARAMS, `Provide between 1 and ${maxCount} creators`)
  }
  const validated: Array<{ platform: Platform; creatorId: string }> = []
  for (const item of rawItems) {
    if (!PLATFORMS.includes(item.platform as Platform)) {
      fail(EXIT.PARAMS, `Unsupported platform "${item.platform}". Use TIKTOK, INSTAGRAM, or YOUTUBE.`)
    }
    if (!item.creatorId || item.creatorId.length > 256) {
      fail(EXIT.PARAMS, `Invalid creatorId for ${item.platform}`)
    }
    validated.push({ platform: item.platform as Platform, creatorId: item.creatorId })
  }
  return validated
}

function writeJsonFile(path: string, data: unknown): void {
  const dir = dirname(path)
  if (dir && dir !== '.') mkdirSync(dir, { recursive: true })
  writeFileSync(path, JSON.stringify(data, null, 2) + '\n', 'utf8')
}

async function pollCompetitorRun(runId: string, timeoutMs: number): Promise<any> {
  const base = currentApiBase()
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const res = await apiCall({
      path: `/competitor-research/runs/${encodeURIComponent(runId)}`,
      query: { summaryOnly: 'true' },
      timeoutMs: Math.max(5000, Math.min(30_000, deadline - Date.now())),
    })
    if (res.networkError) fail(EXIT.NETWORK, `Network error: ${res.networkError}`)
    if (!res.ok) failHttp(base, res)
    const run = res.json?.data ?? res.json
    const status = String(run?.status ?? '')
    if (status === 'completed' || status === 'partial' || status === 'failed') {
      return run
    }
    const waitMs = Math.min(10_000, Math.max(0, deadline - Date.now()))
    if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs))
  }
  fail(
    EXIT.GENERIC,
    `Competitor research run ${runId} is still running after ${Math.round(timeoutMs / 1000)}s. Poll later with competitor-research-status --run-id ${runId}`,
  )
}

const runIdOption: OptionDef = {
  flags: '--run-id <uuid>',
  description: 'competitor research run ID (UUID)',
}

export const COMPETITOR_RESEARCH_COMMANDS: CommandDef[] = [
  {
    name: 'competitor-research-plan',
    summary: 'Generate a competitor research plan (keywords, hashtags, official accounts) and AI credit quote',
    billing: 'free (0 AI credits)',
    options: [
      { flags: '--platforms <list>', description: 'comma-separated platforms: TIKTOK,INSTAGRAM,YOUTUBE (required)' },
      { flags: '--brand <name>', description: 'competitor brand name' },
      { flags: '--url <url>', description: 'competitor official website, App Store, or social profile URL' },
      { flags: '--brief <text>', description: 'campaign or competitor brief text' },
      { flags: '--brief-file <path>', description: 'read brief text from a local UTF-8 file' },
      { flags: '--products <list>', description: 'comma-separated target product names or models' },
      { flags: '--market <text>', description: 'target market (e.g. US, JP, DE)' },
      { flags: '--positioning <text>', description: 'optional brand or product positioning note' },
      { flags: '--scope <brand|product>', description: 'analysis scope: brand or product' },
      { flags: '--depth <tier>', description: 'quick (10 credits), standard (20 credits, default), or deep (30 credits)' },
      { flags: '--output <path>', description: 'optional path to save the generated plan JSON for review and submission' },
    ],
    async run(opts) {
      if (opts.brief && opts.briefFile) {
        fail(EXIT.PARAMS, 'Provide either --brief or --brief-file, not both')
      }
      let brief: string | undefined = opts.brief?.trim() || undefined
      if (opts.briefFile) {
        try {
          brief = readFileSync(opts.briefFile, 'utf8').trim()
        } catch (err: any) {
          fail(EXIT.PARAMS, `Unable to read --brief-file (${opts.briefFile}): ${err?.message || String(err)}`)
        }
      }
      const platforms = parsePlatforms(opts.platforms, true)!
      const depth = parseDepth(opts.depth, 'standard')!
      const scope = parseScope(opts.scope)
      const brand = opts.brand?.trim() || undefined
      const url = opts.url?.trim() || undefined
      if (!brand && !url && !brief) {
        fail(EXIT.PARAMS, 'Provide at least one of --brand, --url, --brief, or --brief-file')
      }
      const body: Record<string, unknown> = {
        platforms,
        depth,
        ...(brand ? { brand } : {}),
        ...(url ? { url } : {}),
        ...(brief ? { brief } : {}),
        ...(parseCsv(opts.products) ? { products: parseCsv(opts.products) } : {}),
        ...(opts.market?.trim() ? { market: opts.market.trim() } : {}),
        ...(opts.positioning?.trim() ? { positioning: opts.positioning.trim() } : {}),
        ...(scope ? { scope } : {}),
      }
      const data = await apiRequest<Record<string, unknown>>({
        method: 'POST',
        path: '/competitor-research/plans',
        body,
        timeoutMs: 60_000,
      })
      if (opts.output) {
        writeJsonFile(opts.output, data)
      }
      emit(opts.output ? { ...data, savedPlanPath: opts.output } : data)
    },
  },
  {
    name: 'competitor-research-submit',
    summary: 'Submit an asynchronous competitor research run across TikTok, Instagram and/or YouTube',
    billing: 'quick = 10 AI credits, standard = 20 AI credits, deep = 30 AI credits (same as web; no auto-refund on failure)',
    options: [
      { flags: '--plan-file <path>', description: 'path to plan JSON from competitor-research-plan (recommended)' },
      { flags: '--plan-json <json>', description: 'inline plan JSON object from competitor-research-plan' },
      { flags: '--brand <name>', description: 'competitor brand name (when submitting without --plan-file/--plan-json)' },
      { flags: '--platforms <list>', description: 'comma-separated TIKTOK,INSTAGRAM,YOUTUBE (required without plan; overrides plan platforms if set)' },
      { flags: '--depth <tier>', description: 'quick (10), standard (20), or deep (30) AI credits (overrides plan depth if set)' },
      { flags: '--url <url>', description: 'optional official website URL (direct mode)' },
      { flags: '--products <list>', description: 'comma-separated target products (direct mode)' },
      { flags: '--keywords <list>', description: 'comma-separated search keywords (direct mode)' },
      { flags: '--hashtags <list>', description: 'comma-separated hashtags (direct mode)' },
      { flags: '--accounts <list>', description: 'comma-separated official social profile URLs (direct mode)' },
      { flags: '--market <text>', description: 'optional target market (direct mode)' },
      { flags: '--scope <brand|product>', description: 'analysis scope: brand or product (direct mode)' },
      { flags: '--from-date <YYYY-MM-DD>', description: 'inclusive start date (defaults to last 90 days UTC)' },
      { flags: '--to-date <YYYY-MM-DD>', description: 'inclusive end date (defaults to today UTC)' },
      { flags: '--request-id <id>', description: 'stable 8–100 char idempotency key for safe retries (auto-generated UUID if omitted)' },
      { flags: '--wait', description: 'poll status until completed, partial, or failed (default submits and returns immediately)' },
      { flags: '--timeout <s>', description: 'poll timeout in seconds when --wait is set (default 600)' },
    ],
    async run(opts) {
      if (opts.planFile && opts.planJson) {
        fail(EXIT.PARAMS, 'Provide either --plan-file or --plan-json, not both')
      }
      let plan: Record<string, unknown>
      let suggestedRange: { fromDate?: string; toDate?: string } | undefined
      if (opts.planFile || opts.planJson) {
        let rawObj: unknown
        if (opts.planFile) {
          rawObj = readJsonFile(opts.planFile, '--plan-file')
        } else {
          try {
            rawObj = JSON.parse(opts.planJson)
          } catch {
            fail(EXIT.PARAMS, 'Invalid JSON for --plan-json')
          }
        }
        const maybeEnvelope = rawObj as { data?: { suggestedDateRange?: any }; suggestedDateRange?: any }
        suggestedRange = maybeEnvelope?.suggestedDateRange ?? maybeEnvelope?.data?.suggestedDateRange
        plan = unwrapPlanObject(rawObj)
        const overridePlatforms = parsePlatforms(opts.platforms, false)
        if (overridePlatforms) plan.platforms = overridePlatforms
        const overrideDepth = parseDepth(opts.depth)
        if (overrideDepth) plan.depth = overrideDepth
      } else {
        const brand = required<string>(opts.brand?.trim(), '--brand (or provide --plan-file / --plan-json)')
        const platforms = parsePlatforms(opts.platforms, true)!
        const depth = parseDepth(opts.depth, 'standard')!
        const scope = parseScope(opts.scope)
        plan = {
          brand,
          platforms,
          depth,
          ...(opts.url?.trim() ? { url: opts.url.trim() } : {}),
          ...(parseCsv(opts.products) ? { products: parseCsv(opts.products) } : {}),
          ...(parseCsv(opts.keywords) ? { keywords: parseCsv(opts.keywords) } : {}),
          ...(parseCsv(opts.hashtags) ? { hashtags: parseCsv(opts.hashtags) } : {}),
          ...(parseCsv(opts.accounts) ? { accounts: parseCsv(opts.accounts) } : {}),
          ...(opts.market?.trim() ? { market: opts.market.trim() } : {}),
          ...(scope ? { scope } : {}),
        }
      }

      if (!plan.brand || typeof plan.brand !== 'string' || !plan.brand.trim()) {
        fail(EXIT.PARAMS, 'Research plan must include a non-empty brand')
      }
      if (!Array.isArray(plan.platforms) || plan.platforms.length === 0) {
        fail(EXIT.PARAMS, 'Research plan must include at least one platform (TIKTOK, INSTAGRAM, YOUTUBE)')
      }
      const depth = parseDepth(typeof plan.depth === 'string' ? plan.depth : undefined, 'standard')!
      plan.depth = depth

      const defaults = defaultDateRange()
      const fromDate = parseIsoDate(
        opts.fromDate?.trim() || suggestedRange?.fromDate || defaults.fromDate,
        '--from-date',
      )
      const toDate = parseIsoDate(
        opts.toDate?.trim() || suggestedRange?.toDate || defaults.toDate,
        '--to-date',
      )
      if (fromDate > toDate) {
        fail(EXIT.PARAMS, '--from-date must be on or before --to-date')
      }

      const requestId = (opts.requestId?.trim() || randomUUID()).toLowerCase()
      if (!REQUEST_ID_RE.test(requestId)) {
        fail(EXIT.PARAMS, '--request-id must be 8–100 characters of letters, digits, hyphens, or underscores')
      }
      const timeoutSec = parseIntRange(opts.timeout, '--timeout', 10, 3600) ?? 600

      process.stderr.write(
        `Competitor research requestId ${requestId}. Recover with competitor-research-status --request-id ${requestId}\n`,
      )
      const created = await apiRequest<{ id: string; status: string; webUrl?: string }>({
        method: 'POST',
        path: '/competitor-research/runs',
        body: { requestId, plan, fromDate, toDate },
        timeoutMs: 60_000,
      })

      if (!opts.wait || created.status === 'completed' || created.status === 'partial' || created.status === 'failed') {
        emit(created)
        return
      }
      const settled = await pollCompetitorRun(created.id, timeoutSec * 1000)
      emit(settled)
    },
  },
  {
    name: 'competitor-research-list',
    summary: 'List your competitor research runs with status, charge and web report links',
    billing: 'free (0 AI credits)',
    options: [
      { flags: '--page <n>', description: 'page number starting at 1 (default 1)' },
      { flags: '--page-size <n>', description: 'runs per page, 1–100 (default 20)' },
    ],
    async run(opts) {
      const page = parseIntRange(opts.page, '--page', 1, 10_000)
      const pageSize = parseIntRange(opts.pageSize, '--page-size', 1, 100)
      emit(
        await apiRequest({
          path: '/competitor-research/runs',
          query: {
            page: page?.toString(),
            pageSize: pageSize?.toString(),
          },
          timeoutMs: 30_000,
        }),
      )
    },
  },
  {
    name: 'competitor-research-status',
    summary: 'Check lightweight status, progress, counts summary and webUrl of a run (or recover by --request-id)',
    billing: 'free (0 AI credits)',
    options: [
      runIdOption,
      { flags: '--request-id <id>', description: 'recover a run using the client requestId from submission' },
    ],
    async run(opts) {
      if (!opts.runId && !opts.requestId) {
        fail(EXIT.PARAMS, 'Provide either --run-id <uuid> or --request-id <id>')
      }
      let runId: string
      if (opts.runId) {
        runId = parseUuid(opts.runId, '--run-id')
      } else {
        const requestId = opts.requestId.trim().toLowerCase()
        if (!REQUEST_ID_RE.test(requestId)) {
          fail(EXIT.PARAMS, 'Invalid --request-id format')
        }
        const receipt = await apiRequest<{ id: string } | null>({
          path: `/competitor-research/runs/by-request/${encodeURIComponent(requestId)}`,
          timeoutMs: 30_000,
        })
        if (!receipt?.id) {
          emit({ found: false, requestId })
          return
        }
        runId = receipt.id
      }
      emit(
        await apiRequest({
          path: `/competitor-research/runs/${encodeURIComponent(runId)}`,
          query: { summaryOnly: 'true' },
          timeoutMs: 30_000,
        }),
      )
    },
  },
  {
    name: 'competitor-research-items',
    summary: 'Read paginated matched works (original posts, disclosure category, relationship, evidence and metrics)',
    billing: 'free (0 AI credits)',
    options: [
      runIdOption,
      { flags: '--platform <list>', description: 'filter by platform(s): TIKTOK,INSTAGRAM,YOUTUBE' },
      { flags: '--category <list>', description: 'filter by category: disclosed,signal,mention (comma-separated)' },
      { flags: '--relationship <list>', description: 'filter by relationship: paid,affiliate,gifted,partnership,unconfirmed' },
      { flags: '--creator-id <id>', description: 'filter works belonging to one platform creatorId' },
      { flags: '--sort-by <field>', description: 'default | views | likes | comments | publishedAt (default: default)' },
      { flags: '--offset <n>', description: 'pagination offset (default 0)' },
      { flags: '--limit <n>', description: 'page size, 1–200 (default 50)' },
    ],
    async run(opts) {
      const runId = parseUuid(opts.runId, '--run-id')
      const platform = parseEnumCsv(opts.platform, PLATFORMS, '--platform', true)
      const category = parseEnumCsv(opts.category, CATEGORIES, '--category')
      const relationship = parseEnumCsv(opts.relationship, RELATIONSHIPS, '--relationship')
      const sortBy = opts.sortBy
        ? parseEnumCsv(opts.sortBy, ITEM_SORTS, '--sort-by')
        : undefined
      const offset = parseIntRange(opts.offset, '--offset', 0, 1_000_000)
      const limit = parseIntRange(opts.limit, '--limit', 1, 200)
      emit(
        await apiRequest({
          path: `/competitor-research/runs/${encodeURIComponent(runId)}/items`,
          query: {
            platform,
            category,
            relationship,
            creatorId: opts.creatorId?.trim() || undefined,
            sortBy,
            offset: offset?.toString(),
            limit: limit?.toString(),
          },
          timeoutMs: 30_000,
        }),
      )
    },
  },
  {
    name: 'competitor-research-creators',
    summary: 'Read paginated creators from a competitor research report with post category counts',
    billing: 'free (0 AI credits)',
    options: [
      runIdOption,
      { flags: '--platform <list>', description: 'filter by platform(s): TIKTOK,INSTAGRAM,YOUTUBE' },
      { flags: '--category <list>', description: 'filter creators with works in: disclosed,signal,mention' },
      { flags: '--sort-by <field>', description: 'default | followers | posts | disclosed | views (default: default)' },
      { flags: '--offset <n>', description: 'pagination offset (default 0)' },
      { flags: '--limit <n>', description: 'page size, 1–200 (default 50)' },
    ],
    async run(opts) {
      const runId = parseUuid(opts.runId, '--run-id')
      const platform = parseEnumCsv(opts.platform, PLATFORMS, '--platform', true)
      const category = parseEnumCsv(opts.category, CATEGORIES, '--category')
      const sortBy = opts.sortBy
        ? parseEnumCsv(opts.sortBy, CREATOR_SORTS, '--sort-by')
        : undefined
      const offset = parseIntRange(opts.offset, '--offset', 0, 1_000_000)
      const limit = parseIntRange(opts.limit, '--limit', 1, 200)
      emit(
        await apiRequest({
          path: `/competitor-research/runs/${encodeURIComponent(runId)}/creators`,
          query: {
            platform,
            category,
            sortBy,
            offset: offset?.toString(),
            limit: limit?.toString(),
          },
          timeoutMs: 30_000,
        }),
      )
    },
  },
  {
    name: 'competitor-research-report',
    summary: 'Fetch the complete competitor research report (or save directly to a JSON file with --output)',
    billing: 'free (0 AI credits)',
    options: [
      runIdOption,
      { flags: '--output <path>', description: 'write the full report JSON to a local file instead of printing all rows' },
    ],
    async run(opts) {
      const runId = parseUuid(opts.runId, '--run-id')
      const report = await apiRequest<Record<string, unknown>>({
        path: `/competitor-research/runs/${encodeURIComponent(runId)}`,
        timeoutMs: 60_000,
      })
      if (opts.output) {
        writeJsonFile(opts.output, report)
        emit({
          id: report.id,
          status: report.status,
          webUrl: report.webUrl,
          summary: report.summary,
          outputPath: opts.output,
        })
        return
      }
      emit(report)
    },
  },
  {
    name: 'competitor-research-contacts',
    summary: 'Read verified public contact channels and membership-gated emails for up to 500 creators in a report',
    billing: 'free (0 AI credits)',
    options: [
      runIdOption,
      { flags: '--creators <list>', description: 'comma-separated PLATFORM:creatorId pairs (e.g. TIKTOK:12345,INSTAGRAM:67890)' },
      { flags: '--creators-json <json>', description: 'JSON array of { platform, creatorId } objects (1–500)' },
      { flags: '--include-emails', description: 'include verified emails when allowed by account membership (default false)' },
    ],
    async run(opts) {
      const runId = parseUuid(opts.runId, '--run-id')
      const creators = parseCreatorsInput(opts, 500)
      emit(
        await apiRequest({
          method: 'POST',
          path: `/competitor-research/runs/${encodeURIComponent(runId)}/contacts`,
          body: { creators, includeEmails: Boolean(opts.includeEmails) },
          timeoutMs: 30_000,
        }),
      )
    },
  },
  {
    name: 'competitor-research-shortlist',
    summary: 'Add up to 100 verified creators from a competitor research report into an owned EasyKOL project',
    billing: 'free (0 AI credits)',
    options: [
      runIdOption,
      { flags: '--project-id <id>', description: 'owned EasyKOL project ID (required)' },
      { flags: '--creators <list>', description: 'comma-separated PLATFORM:creatorId pairs (1–100)' },
      { flags: '--creators-json <json>', description: 'JSON array of { platform, creatorId } objects (1–100)' },
    ],
    async run(opts) {
      const runId = parseUuid(opts.runId, '--run-id')
      const projectId = required<string>(opts.projectId?.trim(), '--project-id')
      const creators = parseCreatorsInput(opts, 100)
      emit(
        await apiRequest({
          method: 'POST',
          path: `/competitor-research/runs/${encodeURIComponent(runId)}/shortlist`,
          body: { projectId, creators },
          timeoutMs: 30_000,
        }),
      )
    },
  },
]

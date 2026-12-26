import { randomUUID } from 'node:crypto'
import { existsSync, linkSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import type { CommandDef } from './commands'
import { apiRequest, emit, EXIT, fail, readLocalTextFile, readStdin, required } from './core'

function parseList(raw?: string): string[] | undefined {
  if (!raw) return undefined
  const items = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  return items.length ? items : undefined
}

function parseIntOpt(raw: string | undefined, flag: string, min = 0): number | undefined {
  if (raw === undefined) return undefined
  const n = Number(raw)
  if (!Number.isInteger(n) || n < min) fail(EXIT.PARAMS, `${flag} must be an integer >= ${min}`)
  return n
}

async function readOptionalJsonBody(opts: Record<string, any>): Promise<Record<string, unknown>> {
  if (opts.body !== undefined && opts.bodyFile !== undefined) {
    fail(EXIT.PARAMS, 'Pass either --body or --body-file, not both')
  }
  let raw: string | undefined
  if (opts.body !== undefined) raw = String(opts.body)
  else if (opts.bodyFile !== undefined) {
    raw = opts.bodyFile === '-' ? await readStdin() : readLocalTextFile(String(opts.bodyFile), '--body-file')
  }
  if (raw === undefined) return {}
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (err: any) {
    fail(EXIT.PARAMS, `Invalid JSON body: ${err?.message || String(err)}`)
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    fail(EXIT.PARAMS, 'JSON body must be an object')
  }
  return { ...(parsed as Record<string, unknown>) }
}

export const X_SEARCH_COMMANDS: CommandDef[] = [
  {
    name: 'x-search-pricing',
    summary: 'Get X (Twitter) and Reddit creator search pricing in AI credits and free-trial balance',
    billing: 'free (0 AI credits)',
    options: [
      { flags: '--platform <p>', description: 'twitter (default) | reddit' },
      { flags: '--search-mode <m>', description: 'smart | keyword' },
    ],
    async run(opts) {
      if (opts.platform && !['twitter', 'reddit'].includes(opts.platform)) {
        fail(EXIT.PARAMS, '--platform must be twitter or reddit')
      }
      if (opts.searchMode && !['smart', 'keyword'].includes(opts.searchMode)) {
        fail(EXIT.PARAMS, '--search-mode must be smart or keyword')
      }
      emit(
        await apiRequest({
          path: '/x-search/pricing',
          query: { platform: opts.platform, searchMode: opts.searchMode },
        }),
      )
    },
  },
  {
    name: 'x-search',
    summary: 'Search X (Twitter) or Reddit creators with filters and idempotent requestId',
    billing: 'X Smart Search / Reddit search AI credits (check x-search-pricing)',
    options: [
      { flags: '--query <text>', description: 'semantic brief or keyword query (required unless in --body)' },
      { flags: '--platform <p>', description: 'twitter (default) | reddit' },
      { flags: '--search-mode <m>', description: 'smart (default) | keyword' },
      { flags: '--request-id <uuid>', description: 'UUIDv4 for idempotent submit/replay (auto-generated if omitted)' },
      { flags: '--countries <list>', description: 'comma-separated ISO Alpha-2 country codes, e.g. US,GB (maps to accountCountries)' },
      { flags: '--languages <list>', description: 'comma-separated 2-letter ISO language codes, e.g. en' },
      { flags: '--min-followers <n>', description: 'minimum follower count' },
      { flags: '--max-followers <n>', description: 'maximum follower count' },
      { flags: '--min-avg-views <n>', description: 'minimum average post views (maps to minViews + viewMetric=average)' },
      { flags: '--min-median-views <n>', description: 'minimum median post views (maps to minViews + viewMetric=median)' },
      { flags: '--max-views <n>', description: 'maximum post views' },
      { flags: '--only-with-email', description: 'return only creators with a stored/bio contact email (maps to hasEmail=true)' },
      { flags: '--verified-only', description: 'return only verified accounts' },
      { flags: '--public-only', description: 'return only public accounts' },
      { flags: '--days <n>', description: 'recent lookback window in days (1–365)' },
      { flags: '--limit <n>', description: 'candidate limit' },
      { flags: '--body <json>', description: 'optional JSON payload merged with CLI flags' },
      { flags: '--body-file <path>', description: 'optional JSON file or - for stdin' },
    ],
    async run(opts) {
      const body = await readOptionalJsonBody(opts)
      const query = opts.query ?? body.query
      if (typeof query !== 'string' || !query.trim()) {
        fail(EXIT.PARAMS, '--query is required')
      }
      const platform = opts.platform ?? body.platform ?? 'twitter'
      if (!['twitter', 'reddit'].includes(String(platform))) {
        fail(EXIT.PARAMS, '--platform must be twitter or reddit')
      }
      const searchMode = opts.searchMode ?? body.searchMode ?? 'smart'
      if (!['smart', 'keyword'].includes(String(searchMode))) {
        fail(EXIT.PARAMS, '--search-mode must be smart or keyword')
      }
      if (opts.minAvgViews !== undefined && opts.minMedianViews !== undefined) {
        fail(EXIT.PARAMS, 'Pass either --min-avg-views or --min-median-views, not both')
      }
      const payload: Record<string, unknown> = {
        ...body,
        requestId: String(opts.requestId ?? body.requestId ?? randomUUID()),
        platform,
        searchMode,
        query: query.trim(),
      }
      const countries = parseList(opts.countries)
      if (countries) payload.accountCountries = countries.map((c) => c.toUpperCase())
      const languages = parseList(opts.languages)
      if (languages) payload.languages = languages.map((l) => l.toLowerCase())
      const minFollowers = parseIntOpt(opts.minFollowers, '--min-followers')
      if (minFollowers !== undefined) payload.minFollowers = minFollowers
      const maxFollowers = parseIntOpt(opts.maxFollowers, '--max-followers')
      if (maxFollowers !== undefined) payload.maxFollowers = maxFollowers
      const minAverageViews = parseIntOpt(opts.minAvgViews, '--min-avg-views')
      if (minAverageViews !== undefined) {
        payload.minViews = minAverageViews
        payload.viewMetric = 'average'
      }
      const minMedianViews = parseIntOpt(opts.minMedianViews, '--min-median-views')
      if (minMedianViews !== undefined) {
        payload.minViews = minMedianViews
        payload.viewMetric = 'median'
      }
      const maxViews = parseIntOpt(opts.maxViews, '--max-views')
      if (maxViews !== undefined) payload.maxViews = maxViews
      if (opts.onlyWithEmail) payload.hasEmail = true
      if (opts.verifiedOnly) payload.verifiedOnly = true
      if (opts.publicOnly) payload.publicOnly = true
      const days = parseIntOpt(opts.days, '--days', 1)
      if (days !== undefined) payload.days = days
      const limit = parseIntOpt(opts.limit, '--limit', 1)
      if (limit !== undefined) payload.limit = limit

      emit(
        await apiRequest({
          method: 'POST',
          path: '/x-search/search',
          body: payload,
          timeoutMs: 120_000,
        }),
      )
    },
  },
  {
    name: 'x-search-result',
    summary: 'Read a saved X (Twitter) or Reddit creator search result by requestId',
    billing: 'free (0 AI credits)',
    options: [
      { flags: '--request-id <uuid>', description: 'original search requestId (required)' },
      { flags: '--query <text>', description: 'original query string (required)' },
      { flags: '--platform <p>', description: 'twitter (default) | reddit' },
      { flags: '--search-mode <m>', description: 'smart (default) | keyword' },
    ],
    async run(opts) {
      const requestId = required<string>(opts.requestId, '--request-id').trim()
      const query = required<string>(opts.query, '--query').trim()
      emit(
        await apiRequest({
          method: 'POST',
          path: '/x-search/search/result',
          body: {
            requestId,
            query,
            platform: opts.platform ?? 'twitter',
            searchMode: opts.searchMode ?? 'smart',
          },
          timeoutMs: 45_000,
        }),
      )
    },
  },
  {
    name: 'x-search-history',
    summary: 'List recent X creator searches or read one saved search detail by requestId',
    billing: 'free (0 AI credits)',
    options: [
      { flags: '--request-id <uuid>', description: 'optional specific requestId to read full detail' },
      { flags: '--offset <n>', description: 'pagination offset for history list' },
      { flags: '--include-total', description: 'include total count in history list' },
    ],
    async run(opts) {
      if (opts.requestId) {
        emit(
          await apiRequest({
            path: `/x-search/history/${encodeURIComponent(String(opts.requestId).trim())}`,
          }),
        )
        return
      }
      emit(
        await apiRequest({
          path: '/x-search/history',
          query: {
            offset: opts.offset,
            includeTotal: opts.includeTotal ? 'true' : undefined,
          },
        }),
      )
    },
  },
  {
    name: 'x-search-project-status',
    summary: 'Check project favorite status for creators in authorized X searches',
    billing: 'free (0 AI credits)',
    options: [
      { flags: '--request-ids <list>', description: 'comma-separated X search requestIds (required)' },
    ],
    async run(opts) {
      const requestIds = parseList(required<string>(opts.requestIds, '--request-ids'))
      if (!requestIds?.length) fail(EXIT.PARAMS, '--request-ids must contain at least one ID')
      emit(
        await apiRequest({
          method: 'POST',
          path: '/x-search/project-status',
          body: { requestIds },
        }),
      )
    },
  },
  {
    name: 'x-search-favorite',
    summary: 'Save or update X creator search results in an owned EasyKOL project',
    billing: 'free (0 AI credits)',
    options: [
      { flags: '--project-id <id>', description: 'owned EasyKOL project ID (required)' },
      { flags: '--request-ids <list>', description: 'comma-separated X search requestIds (required)' },
      { flags: '--creator-ids <list>', description: 'comma-separated X creator IDs (1–200, required)' },
      { flags: '--attitude <val>', description: 'LIKE (default) | DISLIKE | NORATE' },
    ],
    async run(opts) {
      const projectId = required<string>(opts.projectId, '--project-id').trim()
      const requestIds = parseList(required<string>(opts.requestIds, '--request-ids'))
      const creatorIds = parseList(required<string>(opts.creatorIds, '--creator-ids'))
      const attitude = String(opts.attitude ?? 'LIKE').toUpperCase()
      if (!requestIds?.length) fail(EXIT.PARAMS, '--request-ids must contain at least one ID')
      if (!creatorIds?.length || creatorIds.length > 200) {
        fail(EXIT.PARAMS, '--creator-ids must contain 1–200 IDs')
      }
      if (!['LIKE', 'DISLIKE', 'NORATE'].includes(attitude)) {
        fail(EXIT.PARAMS, '--attitude must be LIKE, DISLIKE, or NORATE')
      }
      emit(
        await apiRequest({
          method: 'POST',
          path: '/x-search/project-favorite',
          body: { projectId, requestIds, creatorIds, attitude },
        }),
      )
    },
  },
  {
    name: 'x-search-reddit-page',
    summary: 'Load an additional page (page >= 2) of a saved Reddit creator search',
    billing: '1.0 AI credit per new page (replays with the same requestId/page are free)',
    options: [
      { flags: '--search-id <id>', description: 'redditPage.searchId returned by x-search --platform reddit (required)' },
      { flags: '--page <n>', description: 'page number to load, integer >= 2 (required)' },
      { flags: '--request-id <uuid>', description: 'idempotent request ID (auto-generated UUID if omitted)' },
    ],
    async run(opts) {
      const searchId = required<string>(opts.searchId, '--search-id').trim()
      const pageNumber = parseIntOpt(required<string>(opts.page, '--page'), '--page', 2)!
      const requestId = String(opts.requestId ?? randomUUID()).trim()
      if (!requestId) fail(EXIT.PARAMS, '--request-id cannot be empty')
      emit(
        await apiRequest({
          method: 'POST',
          path: '/x-search/reddit/page',
          body: { requestId, searchId, pageNumber },
          timeoutMs: 120_000,
        }),
      )
    },
  },
  {
    name: 'x-search-reddit-export',
    summary: 'Export all matching creators from a saved Reddit creator search as CSV',
    billing: '1.0 AI credit per new export (replays with the same searchId are free)',
    options: [
      { flags: '--search-id <id>', description: 'redditPage.searchId returned by x-search --platform reddit (required)' },
      { flags: '--request-id <uuid>', description: 'idempotent request ID (auto-generated UUID if omitted)' },
      { flags: '--output <path>', description: 'optional new local .csv file path to save the exported CSV' },
    ],
    async run(opts) {
      const searchId = required<string>(opts.searchId, '--search-id').trim()
      const requestId = String(opts.requestId ?? randomUUID()).trim()
      if (!requestId) fail(EXIT.PARAMS, '--request-id cannot be empty')
      let output: string | undefined
      if (opts.output !== undefined) {
        output = resolve(required<string>(opts.output, '--output'))
        if (!output.toLowerCase().endsWith('.csv')) {
          fail(EXIT.PARAMS, '--output must be a .csv file')
        }
        if (existsSync(output)) {
          fail(EXIT.PARAMS, 'The output file already exists')
        }
      }
      const data = await apiRequest<{
        csv: string
        rowCount: number
        chargedPoints: number
        replayed?: boolean
      }>({
        method: 'POST',
        path: '/x-search/reddit/export',
        body: { requestId, searchId },
        timeoutMs: 120_000,
      })
      if (output) {
        if (typeof data?.csv !== 'string') {
          fail(EXIT.NETWORK, 'The Reddit export endpoint did not return CSV content')
        }
        mkdirSync(dirname(output), { recursive: true })
        const tempDir = mkdtempSync(join(dirname(output), '.easykol-reddit-export-'))
        try {
          const temp = join(tempDir, 'export.csv')
          writeFileSync(temp, data.csv, { encoding: 'utf8', mode: 0o600 })
          linkSync(temp, output)
        } finally {
          rmSync(tempDir, { recursive: true, force: true })
        }
        emit({
          saved: true,
          output,
          bytes: Buffer.byteLength(data.csv, 'utf8'),
          rowCount: data.rowCount,
          chargedPoints: data.chargedPoints,
          ...(data.replayed !== undefined ? { replayed: data.replayed } : {}),
        })
        return
      }
      emit(data)
    },
  },
]

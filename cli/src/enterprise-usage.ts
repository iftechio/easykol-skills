import type { CommandDef, OptionDef } from './commands'
import { apiRequest, emit, EXIT, fail, required } from './core'

const DAY_MS = 86_400_000
const SOURCES = new Set(['all', 'web', 'api'])
const SORTS = new Set(['highest_cost', 'recent'])

function parseOptionalInt(value: unknown, name: string, min: number, max?: number): number | undefined {
  if (value === undefined) return undefined
  const raw = String(value).trim()
  if (!raw) fail(EXIT.PARAMS, `${name} must not be empty`)
  const n = Number(raw)
  if (!Number.isInteger(n) || n < min || (max !== undefined && n > max)) {
    const range = max !== undefined ? `between ${min} and ${max}` : `>= ${min}`
    fail(EXIT.PARAMS, `${name} must be an integer ${range}`)
  }
  return n
}

function parseDateString(value: unknown, name: string): string {
  const raw = String(value ?? '').trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    fail(EXIT.PARAMS, `${name} must be in YYYY-MM-DD format`)
  }
  const date = new Date(`${raw}T00:00:00Z`)
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== raw) {
    fail(EXIT.PARAMS, `${name} is not a valid calendar date: ${raw}`)
  }
  return raw
}

function parseDateWindow(opts: Record<string, any>): { days?: string; from?: string; to?: string } {
  const hasDays = opts.days !== undefined
  const hasFrom = opts.from !== undefined
  const hasTo = opts.to !== undefined
  if (hasDays && (hasFrom || hasTo)) {
    fail(EXIT.PARAMS, '--days is mutually exclusive with --from and --to')
  }
  if (hasDays) {
    const days = parseOptionalInt(opts.days, '--days', 1, 90)
    return { days: String(days) }
  }
  if (hasFrom !== hasTo) {
    fail(EXIT.PARAMS, 'Provide both --from and --to together')
  }
  if (hasFrom && hasTo) {
    const from = parseDateString(opts.from, '--from')
    const to = parseDateString(opts.to, '--to')
    const fromMs = Date.parse(`${from}T00:00:00Z`)
    const toMs = Date.parse(`${to}T00:00:00Z`)
    if (fromMs > toMs) {
      fail(EXIT.PARAMS, '--from must be on or before --to')
    }
    if ((toMs - fromMs) / DAY_MS > 90) {
      fail(EXIT.PARAMS, 'Date range between --from and --to cannot exceed 90 days')
    }
    return { from, to }
  }
  return {}
}

function parseSource(value: unknown): string | undefined {
  if (value === undefined) return undefined
  const source = String(value).trim()
  if (!SOURCES.has(source)) {
    fail(EXIT.PARAMS, `--source must be one of all, web, or api (got ${source || 'empty'})`)
  }
  return source
}

function parseSort(value: unknown): string | undefined {
  if (value === undefined) return undefined
  const sort = String(value).trim()
  if (!SORTS.has(sort)) {
    fail(EXIT.PARAMS, `--sort must be one of highest_cost or recent (got ${sort || 'empty'})`)
  }
  return sort
}

function parseMinCredits(value: unknown): string | undefined {
  if (value === undefined) return undefined
  const raw = String(value).trim()
  if (!raw) fail(EXIT.PARAMS, '--min-credits must not be empty')
  const n = Number(raw)
  if (!Number.isFinite(n) || n < 0) {
    fail(EXIT.PARAMS, '--min-credits must be a finite number >= 0')
  }
  return String(n)
}

function parseDailyLimit(value: unknown): number {
  const raw = String(value ?? '').trim()
  if (!raw) fail(EXIT.PARAMS, '--daily-limit must not be empty')
  const n = Number(raw)
  if (!Number.isFinite(n)) {
    fail(EXIT.PARAMS, '--daily-limit must be -1 or a number >= 0 with at most 1 decimal place')
  }
  if (n === -1) return -1
  if (n < 0 || Math.abs(n * 10 - Math.round(n * 10)) > 1e-9) {
    fail(EXIT.PARAMS, '--daily-limit must be -1 (unlimited) or a number >= 0 with at most 1 decimal place')
  }
  return n
}

const WINDOW_OPTIONS: OptionDef[] = [
  { flags: '--days <n>', description: 'lookback window in days (1–90; mutually exclusive with --from/--to)' },
  { flags: '--from <YYYY-MM-DD>', description: 'start date in YYYY-MM-DD (requires --to, max span 90 days)' },
  { flags: '--to <YYYY-MM-DD>', description: 'end date in YYYY-MM-DD (requires --from, max span 90 days)' },
]

export const ENTERPRISE_USAGE_COMMANDS: CommandDef[] = [
  {
    name: 'enterprise-usage-summary',
    summary: 'Enterprise admin team quota, credit-burn summary, channel split, members, features and anomalies',
    billing: 'free',
    options: [
      ...WINDOW_OPTIONS,
      { flags: '--member <query>', description: 'filter by member userId or email' },
      { flags: '--source <all|web|api>', description: 'filter by channel: all (default), web, or api' },
      { flags: '--limit <n>', description: 'top items limit per breakdown (1–50, default 10)' },
      { flags: '--timezone <tz>', description: 'IANA timezone for daily trend buckets, e.g. Asia/Shanghai' },
    ],
    async run(opts) {
      const window = parseDateWindow(opts)
      const source = parseSource(opts.source)
      const limit = parseOptionalInt(opts.limit, '--limit', 1, 50)
      emit(await apiRequest({
        path: '/enterprise/usage-summary',
        query: {
          ...window,
          member: opts.member,
          source,
          limit: limit !== undefined ? String(limit) : undefined,
          timezone: opts.timezone,
        },
      }))
    },
  },
  {
    name: 'enterprise-usage-events',
    summary: 'Enterprise admin itemized credit-burn events for drilling into spikes and high-cost tasks',
    billing: 'free',
    options: [
      ...WINDOW_OPTIONS,
      { flags: '--member <query>', description: 'filter by member userId or email' },
      { flags: '--feature <name>', description: 'filter by feature name' },
      { flags: '--source <all|web|api>', description: 'filter by channel: all, web, or api' },
      { flags: '--min-credits <n>', description: 'minimum AI credits per event (>= 0)' },
      { flags: '--sort <highest_cost|recent>', description: 'sort order: highest_cost (default) or recent' },
      { flags: '--page <n>', description: 'page number (>= 1)' },
      { flags: '--page-size <n>', description: 'items per page (1–100)' },
      { flags: '--timezone <tz>', description: 'IANA timezone for event timestamps' },
    ],
    async run(opts) {
      const window = parseDateWindow(opts)
      const source = parseSource(opts.source)
      const minCredits = parseMinCredits(opts.minCredits)
      const sort = parseSort(opts.sort)
      const page = parseOptionalInt(opts.page, '--page', 1)
      const pageSize = parseOptionalInt(opts.pageSize, '--page-size', 1, 100)
      emit(await apiRequest({
        path: '/enterprise/usage-events',
        query: {
          ...window,
          member: opts.member,
          feature: opts.feature,
          source,
          minCredits,
          sort,
          page: page !== undefined ? String(page) : undefined,
          pageSize: pageSize !== undefined ? String(pageSize) : undefined,
          timezone: opts.timezone,
        },
      }))
    },
  },
  {
    name: 'enterprise-members',
    summary: 'List enterprise members, their usage in the window, and current daily credit limits',
    billing: 'free',
    options: [
      { flags: '--days <n>', description: 'lookback window in days (1–90)' },
      { flags: '--email <query>', description: 'filter by member email' },
      { flags: '--page <n>', description: 'page number (>= 1)' },
      { flags: '--page-size <n>', description: 'items per page (1–100)' },
    ],
    async run(opts) {
      const days = parseOptionalInt(opts.days, '--days', 1, 90)
      const page = parseOptionalInt(opts.page, '--page', 1)
      const pageSize = parseOptionalInt(opts.pageSize, '--page-size', 1, 100)
      emit(await apiRequest({
        path: '/enterprise/members',
        query: {
          days: days !== undefined ? String(days) : undefined,
          email: opts.email,
          page: page !== undefined ? String(page) : undefined,
          pageSize: pageSize !== undefined ? String(pageSize) : undefined,
        },
      }))
    },
  },
  {
    name: 'enterprise-member-limit-set',
    summary: 'Set or reset a member daily AI credit limit (requires explicit --confirm-limit-change)',
    billing: 'free',
    options: [
      { flags: '--user-id <id>', description: 'target enterprise member userId (required)' },
      { flags: '--daily-limit <credits>', description: 'daily limit in AI credits (>= 0, or -1 for unlimited; 0 freezes spend)' },
      { flags: '--use-team-default', description: 'revert member to the enterprise default daily limit' },
      { flags: '--confirm-limit-change', description: 'explicit confirmation after admin approves target member, previous limit, and new limit' },
    ],
    async run(opts) {
      const userId = required<string>(opts.userId?.trim(), '--user-id')
      const hasDailyLimit = opts.dailyLimit !== undefined
      const useTeamDefault = Boolean(opts.useTeamDefault)
      if (hasDailyLimit && useTeamDefault) {
        fail(EXIT.PARAMS, '--daily-limit and --use-team-default are mutually exclusive')
      }
      if (!hasDailyLimit && !useTeamDefault) {
        fail(EXIT.PARAMS, 'Specify either --daily-limit <credits> or --use-team-default')
      }
      const dailyLimitCredits = hasDailyLimit ? parseDailyLimit(opts.dailyLimit) : undefined
      if (!opts.confirmLimitChange) {
        fail(
          EXIT.PARAMS,
          'Confirmation required: inspect the member\'s current limit first, confirm the target member, previous limit, and new daily limit with the enterprise admin, then re-run with --confirm-limit-change.',
        )
      }
      const body = useTeamDefault
        ? { enabled: false }
        : { enabled: true, dailyLimitCredits }
      emit(await apiRequest({
        method: 'PUT',
        path: `/enterprise/members/${encodeURIComponent(userId)}/daily-limit`,
        body,
      }))
    },
  },
]

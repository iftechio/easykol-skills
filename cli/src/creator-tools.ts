import { randomUUID } from 'node:crypto'
import { createInterface } from 'node:readline'
import { Readable } from 'node:stream'
import type { ReadableStream } from 'node:stream/web'
import type { CommandDef } from './commands'
import {
  authenticatedApi,
  CLI_VERSION,
  emit,
  emitQuota,
  EXIT,
  fail,
  failOutdatedSkill,
  readStdin,
  required,
} from './core'

const tools = [
  'account',
  'discover_creators',
  'get_social_data',
  'inspect_creators',
  'inspect_content',
  'analyze_audience',
  'manage_project',
  'outreach',
]
const inputOptions = [
  {
    flags: '--input-json <json>',
    description: 'one JSON object, including action unless the command fixes it',
  },
  {
    flags: '--input-stdin',
    description: 'read the JSON object from stdin, recommended for private briefs and messages',
  },
]
const budgetOption = {
  flags: '--budget-id <id>',
  description: 'explicit owner-reviewed creator budget ID',
}
const modes = ['keyword', 'tag', 'fast', 'standard', 'beta']
const params = (text: string): never => fail(EXIT.PARAMS, text)
const isRecord = (value: unknown): value is Record<string, any> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

function parseJson(raw: string, flag: string): unknown {
  try {
    return JSON.parse(raw)
  } catch {
    return params('Invalid JSON for ' + flag)
  }
}

async function readObject(opts: Record<string, any>) {
  if ((opts.inputJson !== undefined) === Boolean(opts.inputStdin)) {
    return params('Provide exactly one of --input-json and --input-stdin.')
  }
  const data = parseJson(opts.inputStdin ? await readStdin() : opts.inputJson, 'input')
  if (!isRecord(data)) return params('Expected a JSON object.')
  return data
}

function integer(raw: string, flag: string, min: number, max: number): number {
  const n = Number(raw)
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(n) || n < min || n > max)
    params(`Expected ${flag} from ${min} to ${max}.`)
  return n
}

function budgetId(value: unknown) {
  if (typeof value !== 'string' || !/^bgt_core_[a-f0-9]{32}$/.test(value))
    return params(
      'Specify a creator budget ID from creator-plan. Legacy and local budgets are not accepted.',
    )
  return value
}

type ToolError = { code?: number; statusCode?: number; error?: string }

function isOutdated(error: ToolError) {
  return error?.statusCode === 1426 || error?.code === 1426 || error?.error === 'VERSION_TOO_LOW'
}

// Use one set of exit codes for HTTP, MCP and batch failures. A budget stop
// applies to the entire command even when individual profiles also failed.
function failCreator(
  errors: ToolError[],
  message: string,
  fallback: number,
  data?: unknown,
): never {
  const codes = errors.flatMap((e) => [e?.code, e?.statusCode])
  const has = (...values: number[]) => values.some((value) => codes.includes(value))
  let exit = fallback
  if (
    has(3951, 3952, 3953, 3954) ||
    errors.some((e) => typeof e?.error === 'string' && e.error.startsWith('EXTERNAL_BUDGET_'))
  ) {
    exit = EXIT.BUDGET
    message = 'Stop paid work and check creator-budget.' + (data ? ' ' + message : '')
  } else if (has(426) || errors.some(isOutdated)) failOutdatedSkill(data)
  else if (has(401, 1401)) exit = EXIT.UNAUTH
  else if (has(402, 1910, 1911, 1912, 1913, 1914, 1921, 1922, 1927, 1928, 1935)) exit = EXIT.QUOTA
  else if (has(429, 1429)) exit = EXIT.RATELIMIT
  else if (has(403, 1403)) exit = EXIT.FORBIDDEN
  else if (has(400, 404, 422, 1400, 1404, -32601, -32602)) exit = EXIT.PARAMS
  else if (codes.some((n) => n != null && n >= 500 && n < 600)) exit = EXIT.NETWORK
  fail(exit, message, undefined, data)
}

// The stateless EasyKOL endpoint normally returns a JSON object. A stream can
// also contain notifications and unrelated messages before the requested ID.
async function readRpc(res: Response, id: string) {
  const mime = res.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  if (mime !== 'text/event-stream') return res.json()
  if (!res.body) throw Error('Missing response stream')
  const input = Readable.fromWeb(res.body as ReadableStream<Uint8Array>)
  const lines = createInterface({ input, crlfDelay: Infinity })
  let event = ''
  let data: string[] = []
  try {
    for await (const line of lines) {
      if (line !== '') {
        if (line.startsWith('event:')) event = line.slice(6).trim()
        if (line === 'event') event = ''
        if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''))
        continue
      }
      const frame = !event || event === 'message' ? data.join('\n') : ''
      event = ''
      data = []
      if (!frame.trim()) continue
      let message
      try {
        message = JSON.parse(frame)
      } catch {
        // Heartbeats and connection hints need not carry a JSON-RPC message.
        continue
      }
      if (message?.jsonrpc === '2.0' && message.id === id && !('method' in message)) return message
    }
    throw Error('Missing response frame')
  } finally {
    lines.close()
    input.destroy()
  }
}

// Use the same eight tool groups and schemas as MCP. This transport deliberately
// never reads, updates or falls back to active-budget.json, including on error.
async function call(name: string, args: Record<string, any>) {
  if (
    !tools.includes(name) ||
    typeof args.action !== 'string' ||
    !args.action ||
    args.action !== args.action.trim()
  )
    params('Specify a core --tool and an action. See creator-tools --help.')
  if (
    '_budgetId' in args ||
    (isRecord(args.params) && ('budgetId' in args.params || '_budgetId' in args.params))
  )
    params('Pass one top-level budgetId.')
  if ('budgetId' in args) budgetId(args.budgetId)
  const batchProfiles = name === 'inspect_creators' && args.action === 'profiles'
  const sending = name === 'outreach' && args.action === 'send'
  if (sending && args.params?.confirmSend !== true)
    params('Sending requires explicit user confirmation and params.confirmSend=true.')
  const uncertain = sending
    ? 'Delivery is uncertain. Do not retry. Inspect sent records and the thread first.'
    : 'Check the task and budget before repeating an operation. No legacy fallback.'
  const { base, authorization } = authenticatedApi()
  const id = randomUUID()
  let rpc
  let res: Response
  try {
    res = await fetch(base + '/mcp/core', {
      method: 'POST',
      redirect: 'manual',
      // Sequential video + profile lookups can use the gateway's full read timeout.
      signal: AbortSignal.timeout(batchProfiles ? 210_000 : 60_000),
      headers: {
        ...authorization,
        accept: 'application/json, text/event-stream',
        'content-type': 'application/json',
        'x-easykol-skill-version': CLI_VERSION,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id,
        method: 'tools/call',
        params: { name, arguments: args },
      }),
    })
    rpc = res.ok ? await readRpc(res, id) : await res.json().catch(() => null)
  } catch {
    fail(EXIT.NETWORK, 'No valid creator tools response. ' + uncertain)
  }
  if (res.ok && (rpc?.jsonrpc !== '2.0' || rpc.id !== id || 'method' in rpc))
    fail(EXIT.NETWORK, 'Unexpected response. ' + uncertain)
  if (!res.ok || rpc.error) {
    // Never echo raw gateway responses or arbitrary JSON-RPC messages.
    const error = rpc?.jsonrpc === '2.0' ? rpc.error : rpc
    // Older servers expose only the full tool set. Legacy direct parsing can
    // quote a direction, but it cannot count inventory or apply this contract.
    if (
      name === 'discover_creators' &&
      args.action === 'explore' &&
      Array.isArray(args.queries) &&
      (res.status === 404 ||
        res.status === 405 ||
        (error?.code === -32602 &&
          ['Unknown tool: discover_creators', 'Unknown MCP profile'].includes(error.message)))
    ) {
      return emit({
        degraded: true,
        platform: args.platform,
        searchMode: args.searchMode ?? 'keyword',
        filters: args.filters ?? {},
        directions: args.queries.map((query: string) => ({
          query,
          status: 'unknown',
          count: null,
        })),
        hint: 'Batch exploration is unavailable. Inventory and overlap are unknown. Use parse-v2 for a free preview only. Keep every hard filter. No search was started.',
      })
    }
    const detail = Number.isSafeInteger(error?.code)
      ? 'Error code ' + error.code
      : 'HTTP ' + res.status
    failCreator(
      [error, error?.data, { statusCode: res.status }],
      detail + '. ' + uncertain,
      EXIT.NETWORK,
    )
  }

  const result = rpc.result
  let payload = result?.structuredContent
  if (!payload) {
    // MCP tool errors can be returned as JSON in a text block.
    try {
      payload = JSON.parse(result?.content?.[0]?.text)
    } catch {
      fail(EXIT.NETWORK, 'Incomplete creator tools response. ' + uncertain)
    }
  }
  if (!isRecord(payload)) fail(EXIT.NETWORK, 'Incomplete creator tools response. ' + uncertain)
  const data = Object.hasOwn(payload, 'data') ? payload.data : payload
  if (batchProfiles && Array.isArray(data?.items)) {
    const failures: ToolError[] = []
    for (const item of data.items) {
      if (!item.isError) continue
      // Keep successful profiles and strip server-supplied upgrade commands.
      if (isOutdated(item.result)) item.result = { statusCode: 1426, error: 'VERSION_TOO_LOW' }
      failures.push(item.result)
    }
    if (result.isError)
      failCreator(failures, 'Profile lookup failed. Inspect data.items.', EXIT.GENERIC, data)
  }
  if (result.isError) {
    const messages = [payload.message ?? payload.error].flat().filter((v) => typeof v === 'string')
    const message = messages.join(' · ') || 'Creator tool failed.'
    failCreator([payload], sending ? message + ' ' + uncertain : message, EXIT.GENERIC)
  }
  if (name === 'account' && args.action === 'balance')
    return emitQuota(data, res.headers.get('x-easykol-latest-skill-version'))
  emit(data)
}

export const CREATOR_TOOL_COMMANDS: CommandDef[] = [
  {
    name: 'creator-tools',
    summary:
      'Run one core action. Use account with action=capabilities or describe(tool,operation) to inspect inputs',
    billing: 'per action, paid calls require an approved budgetId',
    options: [{ flags: '--tool <name>', description: tools.join(', ') }, ...inputOptions],
    run: async (opts) => call(required(opts.tool, '--tool'), await readObject(opts)),
  },
  {
    name: 'creator-explore',
    summary:
      'Compare inventory, contacts, activity, overlap, samples and quotes for up to 8 directions',
    billing: 'free',
    options: [
      { flags: '--platform <platform>', description: 'YOUTUBE, INSTAGRAM or TIKTOK' },
      { flags: '--queries <list>', description: 'one to eight comma-separated directions' },
      {
        flags: '--queries-json <array>',
        description: 'alternative JSON array for terms containing commas',
      },
      {
        flags: '--filters-json <object>',
        description: 'all hard filters, including required evidence',
      },
      { flags: '--mode <name>', description: 'keyword (default) or tag' },
    ],
    run: async (opts) => {
      const platform = required(opts.platform, '--platform').toUpperCase()
      if ((opts.queries === undefined) === (opts.queriesJson === undefined))
        params('Use exactly one of --queries or --queries-json.')
      const queries =
        opts.queries === undefined
          ? parseJson(opts.queriesJson, '--queries-json')
          : opts.queries.split(',').map((q: string) => q.trim())
      const filters = parseJson(opts.filtersJson ?? '{}', '--filters-json')
      const searchMode = opts.mode ?? 'keyword'
      if (
        !['YOUTUBE', 'INSTAGRAM', 'TIKTOK'].includes(platform) ||
        !['keyword', 'tag'].includes(searchMode) ||
        !Array.isArray(queries) ||
        !queries.length ||
        queries.length > 8 ||
        !queries.every((value) => typeof value === 'string' && value.trim()) ||
        !isRecord(filters)
      )
        params('Check platform, mode, queries and filters. Use creator-explore --help.')
      await call('discover_creators', { action: 'explore', platform, queries, filters, searchMode })
    },
  },
  {
    name: 'inspect-creators',
    summary:
      'Inspect 1–10 profiles, labelled handles or video links and retain completed results on a budget stop',
    billing: 'profiles approval required, videos also use a separate content lookup',
    options: [
      budgetOption,
      {
        flags: '--targets <list>',
        description: 'comma-separated URLs or handles such as Instagram @bean, YouTube @roast',
      },
      {
        flags: '--platform <name>',
        description: 'default for bare handles: INSTAGRAM, YOUTUBE, TIKTOK or TWITTER',
      },
    ],
    run: async (opts) => {
      const urls = required<string>(opts.targets, '--targets')
        .split(',')
        .map((value) => value.trim())
      if (urls.length > 10 || urls.some((url) => !url)) params('Provide 1–10 non-empty targets.')
      await call('inspect_creators', {
        action: 'profiles',
        budgetId: budgetId(opts.budgetId),
        params: { urls, platform: opts.platform?.toUpperCase() },
      })
    },
  },
  {
    name: 'creator-plan',
    summary:
      'Freeze the original brief, maxPoints, discovery constraints and/or allowed scopes for owner review',
    billing: 'free',
    options: inputOptions,
    run: async (opts) => {
      const input = await readObject(opts)
      if ('action' in input || 'budgetId' in input)
        params('Pass a new plan without action or budgetId.')
      await call('account', { action: 'request_budget', ...input })
    },
  },
  {
    name: 'creator-budget',
    summary: 'Read owner approval and remaining credits or close a creator budget',
    billing: 'free',
    options: [budgetOption, { flags: '--close', description: 'close this budget after delivery' }],
    run: async (opts) =>
      call('account', {
        action: opts.close ? 'close' : 'budget',
        budgetId: budgetId(opts.budgetId),
      }),
  },
  {
    name: 'creator-search',
    summary:
      'Submit or resume one approved query and mode. Reuse the same selection after a timeout',
    billing: 'up to the approved quote',
    options: [
      budgetOption,
      {
        flags: '--query-index <index>',
        description: 'zero-based direction from the approved plan',
      },
      { flags: '--mode <mode>', description: modes.join(', ') },
    ],
    run: async (opts) => {
      if (!modes.includes(opts.mode)) params('Pass an approved --mode.')
      await call('discover_creators', {
        action: 'search',
        budgetId: budgetId(opts.budgetId),
        queryIndex: integer(opts.queryIndex, '--query-index', 0, 7),
        searchMode: opts.mode,
      })
    },
  },
  {
    name: 'creator-page',
    summary: 'Wait for and read a verified page without repeating the search',
    billing: 'free',
    options: [
      { flags: '--task-id <id>', description: 'task from creator-search or project history' },
      { flags: '--offset <n>', description: 'nextOffset from previous page, default 0' },
      { flags: '--limit <n>', description: '1–40, default 10' },
      { flags: '--wait-ms <n>', description: '0–20000 server-side wait, default 15000' },
    ],
    run: async (opts) =>
      call('discover_creators', {
        action: 'page',
        taskId: required(opts.taskId, '--task-id'),
        offset: integer(opts.offset ?? '0', '--offset', 0, Number.MAX_SAFE_INTEGER),
        limit: integer(opts.limit ?? '10', '--limit', 1, 40),
        waitMs: integer(opts.waitMs ?? '15000', '--wait-ms', 0, 20000),
      }),
  },
]

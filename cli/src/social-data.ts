import type { CommandDef } from './commands'
import { apiRequest, emit, EXIT, fail, readLocalTextFile, readStdin, required } from './core'

interface SocialDataRoute {
  path: string
  targetField?: string
  limitField?: 'count' | 'limit'
  maxLimit?: number
}

export const SOCIAL_DATA_ROUTES: readonly SocialDataRoute[] = [
  // YouTube (5)
  { path: 'youtube/resolve', targetField: 'idOrName' },
  { path: 'youtube/channel', targetField: 'idOrName' },
  { path: 'youtube/channel-videos', targetField: 'idOrName' },
  { path: 'youtube/video', targetField: 'videoId' },
  { path: 'youtube/related', targetField: 'videoId', limitField: 'count', maxLimit: 20 },
  // Instagram (3)
  { path: 'instagram/user', targetField: 'username' },
  { path: 'instagram/posts', targetField: 'username' },
  { path: 'instagram/post', targetField: 'shortcode' },
  // TikTok (4)
  { path: 'tiktok/resolve', targetField: 'userId' },
  { path: 'tiktok/user', targetField: 'uniqueId' },
  { path: 'tiktok/videos', targetField: 'handle' },
  { path: 'tiktok/video', targetField: 'url' },
  // X / Twitter (2)
  { path: 'x/user', targetField: 'username' },
  { path: 'x/tweets' },
  // Threads (3)
  { path: 'threads/user', targetField: 'username' },
  { path: 'threads/posts', targetField: 'username' },
  { path: 'threads/post', targetField: 'url' },
  // Reddit (3)
  { path: 'reddit/user', targetField: 'username' },
  { path: 'reddit/posts', targetField: 'username', limitField: 'limit', maxLimit: 12 },
  { path: 'reddit/post', targetField: 'url' },
  // Facebook (3)
  { path: 'facebook/page', targetField: 'page' },
  { path: 'facebook/videos', targetField: 'page', limitField: 'limit', maxLimit: 12 },
  { path: 'facebook/post', targetField: 'url' },
  // LinkedIn (3)
  { path: 'linkedin/company', targetField: 'companySlug' },
  { path: 'linkedin/profile', targetField: 'username' },
  { path: 'linkedin/post', targetField: 'url' },
]

const ROUTE_MAP = new Map(SOCIAL_DATA_ROUTES.map((route) => [route.path, route]))

function normalizeEndpoint(raw?: string): SocialDataRoute {
  const cleaned = required<string>(raw, '--endpoint')
    .trim()
    .replace(/^\/+/, '')
    .replace(/^external\/v1\/(?:data|crawler)\//, '')
    .replace(/\/+$/, '')
    .toLowerCase()
  const route = ROUTE_MAP.get(cleaned)
  if (!route) {
    fail(
      EXIT.PARAMS,
      `Unsupported --endpoint "${raw}". Use social-data-limits to see available paths, e.g. youtube/channel, instagram/user, tiktok/user, x/user, x/tweets, threads/user, reddit/posts, facebook/page, linkedin/company.`,
    )
  }
  return route
}

function parseJsonObject(raw: string, flagName: string): Record<string, unknown> {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (error: any) {
    fail(EXIT.PARAMS, `Invalid JSON in ${flagName}: ${error?.message || String(error)}`)
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    fail(EXIT.PARAMS, `${flagName} must be a JSON object`)
  }
  return { ...(parsed as Record<string, unknown>) }
}

function parsePositiveInt(raw: string | undefined, flagName: string, min: number, max: number): number | undefined {
  if (raw === undefined) return undefined
  const n = Number(raw)
  if (!Number.isInteger(n) || n < min || n > max) {
    fail(EXIT.PARAMS, `${flagName} must be an integer between ${min} and ${max}`)
  }
  return n
}

export const SOCIAL_DATA_COMMANDS: CommandDef[] = [
  {
    name: 'social-data-limits',
    summary: 'Check 0-credit Social Data API QPS/QPM/daily limits and supported 8-platform endpoints',
    billing: 'free (0 AI credits)',
    options: [],
    async run() {
      emit(await apiRequest({ path: '/data/limits', timeoutMs: 20_000 }))
    },
  },
  {
    name: 'social-data',
    summary: 'Query public basic profiles, bio contacts, and recent works across 8 platforms (YouTube, TikTok, Instagram, X, Threads, Reddit, Facebook, LinkedIn)',
    billing: 'free (0 AI credits; subject to QPS/QPM/daily caps)',
    options: [
      { flags: '--endpoint <path>', description: 'whitelisted route path, e.g. youtube/channel, x/user, x/tweets, threads/user, reddit/posts, facebook/page, linkedin/company (required)' },
      { flags: '--target <value>', description: 'primary handle, URL, channel ID, page, company slug, or shortcode for the selected endpoint' },
      { flags: '--ids <list>', description: 'comma-separated tweet IDs (1–10) for x/tweets' },
      { flags: '--subreddit <name>', description: 'subreddit name for reddit/posts (without r/)' },
      { flags: '--sort <mode>', description: 'sort order for reddit/posts, e.g. new, hot, top' },
      { flags: '--code <code>', description: 'post shortcode for threads/post when paired with --target username' },
      { flags: '--limit <n>', description: 'optional result cap (youtube/related 1–20; reddit/posts or facebook/videos 1–12)' },
      { flags: '--body <json>', description: 'raw JSON object payload (alternative to convenience flags)' },
      { flags: '--body-file <path>', description: 'JSON file path or - for stdin (alternative to --body)' },
      { flags: '--timeout <seconds>', description: 'request timeout in seconds, 1–120 (default 30)' },
    ],
    async run(opts) {
      const route = normalizeEndpoint(opts.endpoint)
      if (opts.body !== undefined && opts.bodyFile !== undefined) {
        fail(EXIT.PARAMS, 'Pass either --body or --body-file, not both')
      }

      let body: Record<string, unknown> = {}
      if (opts.body !== undefined) {
        body = parseJsonObject(String(opts.body), '--body')
      } else if (opts.bodyFile !== undefined) {
        const raw = opts.bodyFile === '-'
          ? await readStdin()
          : readLocalTextFile(String(opts.bodyFile), '--body-file')
        body = parseJsonObject(raw, '--body-file')
      }

      if (opts.target !== undefined) {
        const value = String(opts.target).trim()
        if (!value) fail(EXIT.PARAMS, '--target cannot be empty')
        if (route.path === 'x/tweets') {
          if (opts.ids !== undefined) {
            fail(EXIT.PARAMS, 'Pass either --target or --ids for x/tweets, not both')
          }
          const tweetIds = value
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
          if (tweetIds.length < 1 || tweetIds.length > 10) {
            fail(EXIT.PARAMS, '--target for x/tweets must contain 1 to 10 tweet IDs or status URLs')
          }
          body.tweetIds = tweetIds
        } else if (!route.targetField) {
          fail(EXIT.PARAMS, `Endpoint ${route.path} does not accept --target; use --ids or --body`)
        } else if (
          route.path === 'reddit/posts' &&
          (/^\/?r\/[A-Za-z0-9_]+\/?$/i.test(value) || /reddit\.com\/r\/([A-Za-z0-9_]+)/i.test(value))
        ) {
          const m = value.match(/reddit\.com\/r\/([A-Za-z0-9_]+)/i)
          body.subreddit = m?.[1] ?? value.replace(/^\/?r\//i, '').replace(/\/+$/, '')
        } else if (route.path === 'threads/post' && opts.code !== undefined) {
          body.username = value
        } else {
          body[route.targetField] = value
        }
      }

      if (opts.code !== undefined) {
        if (route.path !== 'threads/post') {
          fail(EXIT.PARAMS, '--code is only valid for threads/post')
        }
        const code = String(opts.code).trim()
        if (!code) fail(EXIT.PARAMS, '--code cannot be empty')
        body.code = code
      }

      if (opts.ids !== undefined) {
        if (route.path !== 'x/tweets') {
          fail(EXIT.PARAMS, '--ids is only valid for x/tweets')
        }
        const tweetIds = String(opts.ids)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
        if (tweetIds.length < 1 || tweetIds.length > 10) {
          fail(EXIT.PARAMS, '--ids must contain 1 to 10 comma-separated tweet IDs')
        }
        body.tweetIds = tweetIds
      }

      if (opts.subreddit !== undefined) {
        if (route.path !== 'reddit/posts') {
          fail(EXIT.PARAMS, '--subreddit is only valid for reddit/posts')
        }
        const sub = String(opts.subreddit).trim().replace(/^r\//i, '')
        if (!sub) fail(EXIT.PARAMS, '--subreddit cannot be empty')
        body.subreddit = sub
      }

      if (opts.sort !== undefined) {
        if (route.path !== 'reddit/posts') {
          fail(EXIT.PARAMS, '--sort is only valid for reddit/posts')
        }
        const sort = String(opts.sort).trim()
        if (!sort) fail(EXIT.PARAMS, '--sort cannot be empty')
        body.sort = sort
      }

      if (opts.limit !== undefined) {
        if (!route.limitField || !route.maxLimit) {
          fail(EXIT.PARAMS, `Endpoint ${route.path} does not support --limit`)
        }
        const limit = parsePositiveInt(opts.limit, '--limit', 1, route.maxLimit)
        if (limit !== undefined) body[route.limitField] = limit
      }

      if (Object.keys(body).length === 0) {
        fail(EXIT.PARAMS, `Provide request inputs for ${route.path} via --target, --ids, --subreddit, --body, or --body-file`)
      }

      const timeoutSec = parsePositiveInt(opts.timeout, '--timeout', 1, 120) ?? 30
      emit(await apiRequest({
        method: 'POST',
        path: `/data/${route.path}`,
        body,
        timeoutMs: timeoutSec * 1000,
      }))
    },
  },
]

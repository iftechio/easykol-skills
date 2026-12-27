import { existsSync, linkSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import type { CommandDef } from './commands'
import {
  apiCall,
  apiRequest,
  CLI_VERSION,
  currentApiBase,
  emit,
  EXIT,
  fail,
  failHttp,
  loadConfig,
  readStdin,
  required,
  validateCredentials,
} from './core'

async function downloadBinaryExport(opts: {
  path: string
  query?: Record<string, string | undefined>
  outPath: string
  expectedFormat?: 'xlsx' | 'csv'
}): Promise<void> {
  const cfg = loadConfig()
  if (!cfg.apiKey || !cfg.email) {
    fail(EXIT.UNAUTH, 'Not authenticated. Configure your API key and email first.')
  }
  validateCredentials(cfg.apiKey, cfg.email)
  const output = resolve(opts.outPath)
  const format = opts.expectedFormat ?? 'xlsx'
  if (format === 'xlsx' && !output.toLowerCase().endsWith('.xlsx')) {
    fail(EXIT.PARAMS, '--output must be an .xlsx file')
  }
  if (format === 'csv' && !output.toLowerCase().endsWith('.csv')) {
    fail(EXIT.PARAMS, '--output must be a .csv file')
  }
  if (existsSync(output)) {
    fail(EXIT.PARAMS, 'The output file already exists')
  }
  const base = currentApiBase(cfg)
  const qs = opts.query
    ? '?' +
      Object.entries(opts.query)
        .filter(([, v]) => v !== undefined && v !== '')
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
        .join('&')
    : ''
  const url = `${base}/external/v1${opts.path}${qs}`
  let res: Response
  try {
    res = await fetch(url, {
      headers: {
        'ek-api-key': cfg.apiKey,
        'ek-api-email': cfg.email,
        'x-easykol-client': 'skill',
        'x-easykol-skill-version': CLI_VERSION,
      },
      // Prevent fetch from forwarding custom authentication headers across redirects.
      redirect: 'manual',
      signal: AbortSignal.timeout(60_000),
    })
  } catch (err: unknown) {
    const timedOut = err instanceof Error && err.name === 'TimeoutError'
    fail(EXIT.NETWORK, timedOut ? 'Export request timed out' : 'Unable to contact EasyKOL')
  }
  if (res.status >= 300 && res.status < 400) {
    fail(EXIT.NETWORK, 'EasyKOL refused an export redirect.')
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    let json: any = null
    try {
      json = text ? JSON.parse(text) : null
    } catch {
      json = text ? { message: text.slice(0, 200) } : null
    }
    failHttp(base, { ok: false, status: res.status, json })
  }
  const contentType = (res.headers.get('content-type') || '').split(';', 1)[0].trim().toLowerCase()
  const buf = Buffer.from(await res.arrayBuffer())
  if (format === 'xlsx') {
    if (
      contentType !== 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
      buf.subarray(0, 4).toString('hex') !== '504b0304'
    ) {
      fail(EXIT.NETWORK, 'The export endpoint did not return a valid Excel workbook.')
    }
  } else if (!contentType.includes('csv') && !contentType.startsWith('text/plain')) {
    fail(EXIT.NETWORK, 'The export endpoint did not return a CSV document.')
  }
  mkdirSync(dirname(output), { recursive: true })
  const tempDir = mkdtempSync(join(dirname(output), '.easykol-export-'))
  try {
    const temp = join(tempDir, `export.${format}`)
    writeFileSync(temp, buf, { mode: 0o600 })
    linkSync(temp, output)
  } finally {
    rmSync(tempDir, { recursive: true, force: true })
  }
  emit({ saved: true, output, bytes: buf.length })
}

const VALID_MARKETS = new Set(['tier1_western', 'latam', 'sea', 'global'])

async function readLinksOption(opts: Record<string, any>): Promise<string[]> {
  if (opts.links !== undefined && opts.linksStdin) {
    fail(EXIT.PARAMS, 'Pass either --links or --links-stdin, not both')
  }
  const raw = opts.linksStdin ? await readStdin() : required<string>(opts.links, '--links or --links-stdin')
  const items = raw
    .split(/[\r\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean)
  if (!items.length) {
    fail(EXIT.PARAMS, 'Provide at least one creator profile URL or handle')
  }
  return items
}

function parseTargetMarket(raw?: string): string {
  if (!raw) return 'tier1_western'
  const clean = raw.trim().toLowerCase()
  if (!VALID_MARKETS.has(clean)) {
    fail(EXIT.PARAMS, '--target-market must be one of tier1_western|latam|sea|global')
  }
  return clean
}

function parseTikTokVideoIdOrUrl(raw: string): { videoId: string; videoUrl?: string } {
  const trimmed = raw.trim()
  if (/^[0-9]{6,25}$/.test(trimmed)) return { videoId: trimmed }
  const m = trimmed.match(/tiktok\.com\/.*\/(?:video|photo)\/([0-9]{6,25})(?:[/?#]|$)/i)
  if (m?.[1]) return { videoId: m[1], videoUrl: trimmed }
  fail(EXIT.PARAMS, '--video-id must be a numeric TikTok video ID or full tiktok.com/@user/video/<id> URL')
}

function parseCommentPlatform(raw?: string): 'TIKTOK' | 'YOUTUBE' | 'INSTAGRAM' {
  const up = String(raw ?? '').trim().toUpperCase()
  if (up === 'TIKTOK' || up === 'YOUTUBE' || up === 'INSTAGRAM') return up
  fail(EXIT.PARAMS, '--platform must be TIKTOK, YOUTUBE, or INSTAGRAM')
}

export const CAMPAIGN_OPS_COMMANDS: CommandDef[] = [
  // ── Batch Lite Audience Triage (0.1 AI credit/creator) ───────────────
  {
    name: 'lite-audience-preview',
    summary: 'Preview and quote a batch Lite Audience triage list across YouTube, TikTok, and Instagram (up to 100 profiles)',
    billing: 'free (0 AI credits)',
    options: [
      { flags: '--links <list>', description: 'comma- or newline-separated profile URLs or tt:@handle / ig:@handle / yt:@handle' },
      { flags: '--links-stdin', description: 'read profile URLs/handles from stdin (one per line)' },
      { flags: '--target-market <market>', description: 'tier1_western (default) | latam | sea | global' },
    ],
    async run(opts) {
      const links = await readLinksOption(opts)
      const targetMarket = parseTargetMarket(opts.targetMarket)
      emit(await apiRequest({
        method: 'POST',
        path: '/lite-audience/preview',
        body: { links, targetMarket },
        timeoutMs: 30_000,
      }))
    },
  },
  {
    name: 'lite-audience-submit',
    summary: 'Submit a fast batch Lite Audience triage run across up to 100 mixed YT/TT/IG creators',
    billing: '0.1 AI credits per uncached creator (1.0 credit per 10 creators); cached hits free',
    options: [
      { flags: '--links <list>', description: 'comma- or newline-separated profile URLs or handles (up to 100)' },
      { flags: '--links-stdin', description: 'read profile URLs/handles from stdin' },
      { flags: '--target-market <market>', description: 'tier1_western (default) | latam | sea | global' },
    ],
    async run(opts) {
      const links = await readLinksOption(opts)
      if (links.length > 100) {
        fail(EXIT.PARAMS, 'Lite Audience accepts at most 100 creators per batch')
      }
      const targetMarket = parseTargetMarket(opts.targetMarket)
      emit(await apiRequest({
        method: 'POST',
        path: '/lite-audience/batches',
        body: { links, targetMarket },
        timeoutMs: 45_000,
      }))
    },
  },
  {
    name: 'lite-audience-list',
    summary: 'List recent Lite Audience triage batches for the authenticated account',
    billing: 'free (0 AI credits)',
    options: [],
    async run() {
      emit(await apiRequest({ path: '/lite-audience/batches' }))
    },
  },
  {
    name: 'lite-audience-get',
    summary: 'Poll status and CLEAN_PASS / NEEDS_REVIEW / HIGH_RISK results for a Lite Audience batch',
    billing: 'free (0 AI credits)',
    options: [
      { flags: '--batch-id <id>', description: 'batchId returned by lite-audience-submit (required)' },
    ],
    async run(opts) {
      const batchId = encodeURIComponent(required(opts.batchId, '--batch-id'))
      emit(await apiRequest({ path: `/lite-audience/batches/${batchId}` }))
    },
  },
  {
    name: 'lite-audience-export',
    summary: 'Download a completed Lite Audience batch report as an XLSX spreadsheet',
    billing: 'free (0 AI credits)',
    options: [
      { flags: '--batch-id <id>', description: 'batchId returned by lite-audience-submit (required)' },
      { flags: '--output <path>', description: 'destination .xlsx file path (required)' },
      { flags: '--lang <lang>', description: 'en or zh (default en)' },
    ],
    async run(opts) {
      const batchId = encodeURIComponent(required(opts.batchId, '--batch-id'))
      const outPath = required<string>(opts.output, '--output')
      const lang = opts.lang === 'zh' ? 'zh' : 'en'
      await downloadBinaryExport({
        path: `/lite-audience/batches/${batchId}/export`,
        query: { lang },
        outPath,
      })
    },
  },

  // ── Video Comment Mining & TikTok Commenter Country ──────────────────
  {
    name: 'video-comments-precheck',
    summary: 'Check shared comment snapshot status and estimated AI credit cost before scraping video comments',
    billing: 'free (0 AI credits)',
    options: [
      { flags: '--platform <name>', description: 'TIKTOK | YOUTUBE | INSTAGRAM (required)' },
      { flags: '--url <url>', description: 'video or post URL (required)' },
      { flags: '--analysis-count <n>', description: 'comments to analyze with AI, 1–2000 (default 500)' },
    ],
    async run(opts) {
      const platform = parseCommentPlatform(opts.platform)
      const url = required<string>(opts.url, '--url')
      const analysisCommentCount = opts.analysisCount === undefined ? undefined : Number(opts.analysisCount)
      emit(await apiRequest({
        method: 'POST',
        path: '/video-comments/pre-check',
        body: {
          platform,
          url,
          ...(analysisCommentCount !== undefined ? { analysisCommentCount } : {}),
          resolveCommentTotal: true,
        },
        timeoutMs: 30_000,
      }))
    },
  },
  {
    name: 'video-comments-submit',
    summary: 'Submit an idempotent video comment scraping & AI pain-point/sentiment insight task',
    billing: '1.0 AI credit comment fetch (free on fresh snapshot reuse) + 1.0 AI credit structured insight',
    options: [
      { flags: '--platform <name>', description: 'TIKTOK | YOUTUBE | INSTAGRAM (required)' },
      { flags: '--url <url>', description: 'video or post URL (required)' },
      { flags: '--idempotency-key <key>', description: 'optional idempotency key for safe retries' },
      { flags: '--analysis-count <n>', description: 'comments to analyze, 1–2000 (default 500)' },
    ],
    async run(opts) {
      const platform = parseCommentPlatform(opts.platform)
      const url = required<string>(opts.url, '--url')
      const analysisCommentCount = opts.analysisCount === undefined ? undefined : Number(opts.analysisCount)
      if (
        analysisCommentCount !== undefined &&
        (!Number.isInteger(analysisCommentCount) || analysisCommentCount < 1 || analysisCommentCount > 2000)
      ) {
        fail(EXIT.PARAMS, '--analysis-count must be an integer between 1 and 2000')
      }
      emit(await apiRequest({
        method: 'POST',
        path: '/video-comments/tasks',
        body: {
          platform,
          url,
          ...(opts.idempotencyKey ? { idempotencyKey: String(opts.idempotencyKey) } : {}),
          ...(analysisCommentCount !== undefined ? { analysisCommentCount } : {}),
        },
        timeoutMs: 45_000,
      }))
    },
  },
  {
    name: 'video-comments-get',
    summary: 'Read status and structured sentiment, pain-points, and buyer needs of a video comment task',
    billing: 'free (0 AI credits)',
    options: [
      { flags: '--task-id <id>', description: 'task ID returned by video-comments-submit (required)' },
    ],
    async run(opts) {
      const taskId = encodeURIComponent(required(opts.taskId, '--task-id'))
      emit(await apiRequest({ path: `/video-comments/tasks/${taskId}` }))
    },
  },
  {
    name: 'video-comments-latest',
    summary: 'Read the latest completed comment insight task for a video/post URL',
    billing: 'free (0 AI credits)',
    options: [
      { flags: '--platform <name>', description: 'TIKTOK | YOUTUBE | INSTAGRAM (required)' },
      { flags: '--url <url>', description: 'video or post URL (required)' },
    ],
    async run(opts) {
      const platform = parseCommentPlatform(opts.platform)
      const url = required<string>(opts.url, '--url')
      emit(await apiRequest({ path: '/video-comments/latest', query: { platform, url } }))
    },
  },
  {
    name: 'video-comments-export',
    summary: 'Download scraped comments of a completed video comment task as an XLSX spreadsheet',
    billing: 'free (0 AI credits)',
    options: [
      { flags: '--task-id <id>', description: 'task ID returned by video-comments-submit (required)' },
      { flags: '--output <path>', description: 'destination .xlsx file path (required)' },
    ],
    async run(opts) {
      const taskId = encodeURIComponent(required(opts.taskId, '--task-id'))
      const outPath = required<string>(opts.output, '--output')
      await downloadBinaryExport({
        path: `/video-comments/tasks/${taskId}/export`,
        outPath,
      })
    },
  },
  {
    name: 'tiktok-comment-country',
    summary: 'Read TikTok video commenter country distribution status and unlocked regional shares',
    billing: 'free (0 AI credits)',
    options: [
      { flags: '--video-id <id>', description: 'numeric TikTok video ID or full tiktok.com/@user/video/<id> URL (required)' },
      { flags: '--request-id <hex>', description: 'optional 64-char analysisRequestId' },
    ],
    async run(opts) {
      const { videoId } = parseTikTokVideoIdOrUrl(required<string>(opts.videoId, '--video-id'))
      emit(await apiRequest({
        path: '/video-comments/tiktok-country',
        query: { videoId, analysisRequestId: opts.requestId },
      }))
    },
  },
  {
    name: 'tiktok-comment-country-unlock',
    summary: 'Unlock TikTok video commenter country distribution in batches of 100 commenters',
    billing: '1.0 AI credit per batch of 100 commenters',
    options: [
      { flags: '--video-id <id>', description: 'numeric TikTok video ID or full tiktok.com/@user/video/<id> URL (required)' },
      { flags: '--url <url>', description: 'optional full TikTok video URL' },
      { flags: '--batches <n>', description: 'number of 100-commenter batches to unlock, 1–5 (default 1)' },
      { flags: '--expected-unlocked-count <n>', description: 'optional displayed unlockedCount guard' },
    ],
    async run(opts) {
      const { videoId, videoUrl: derivedUrl } = parseTikTokVideoIdOrUrl(
        required<string>(opts.videoId, '--video-id'),
      )
      const batches = opts.batches === undefined ? 1 : Number(opts.batches)
      if (!Number.isInteger(batches) || batches < 1 || batches > 5) {
        fail(EXIT.PARAMS, '--batches must be an integer between 1 and 5')
      }
      const expectedUnlockedCount =
        opts.expectedUnlockedCount === undefined ? undefined : Number(opts.expectedUnlockedCount)
      const effectiveUrl = opts.url ? String(opts.url) : derivedUrl
      emit(await apiRequest({
        method: 'POST',
        path: '/video-comments/tiktok-country/unlock',
        body: {
          videoId,
          batches,
          ...(effectiveUrl ? { videoUrl: effectiveUrl } : {}),
          ...(expectedUnlockedCount !== undefined ? { expectedUnlockedCount } : {}),
        },
        timeoutMs: 45_000,
      }))
    },
  },

  // ── Account / Team Creator Exclusion Blocklists ──────────────────────
  {
    name: 'exclude-list-stats',
    summary: 'Show account/team creator exclusion blocklist counts by platform',
    billing: 'free (0 AI credits)',
    options: [],
    async run() {
      emit(await apiRequest({ path: '/exclude-list/stats' }))
    },
  },
  {
    name: 'exclude-list-preview',
    summary: 'Preview free local/inventory matches vs optional crawler shortlinks before adding to exclusion blocklist',
    billing: 'free (0 AI credits)',
    options: [
      { flags: '--links <list>', description: 'comma- or newline-separated creator URLs/handles (up to 1,000)' },
      { flags: '--links-stdin', description: 'read creator URLs/handles from stdin' },
    ],
    async run(opts) {
      const links = await readLinksOption(opts)
      if (links.length > 1000) fail(EXIT.PARAMS, 'Provide at most 1,000 links per request')
      emit(await apiRequest({
        method: 'POST',
        path: '/exclude-list/preview',
        body: { links },
        timeoutMs: 30_000,
      }))
    },
  },
  {
    name: 'exclude-list-add',
    summary: 'Add up to 1,000 creator profile URLs or handles to the account/team exclusion blocklist',
    billing: 'free (0 AI credits) for local/inventory URLs; 0.1 AI credit per explicitly approved --crawler-lines item',
    options: [
      { flags: '--links <list>', description: 'comma- or newline-separated creator URLs/handles (up to 1,000)' },
      { flags: '--links-stdin', description: 'read creator URLs/handles from stdin' },
      { flags: '--quote-token <uuid>', description: 'optional quoteToken from exclude-list-preview when approving crawler lines' },
      { flags: '--crawler-lines <list>', description: 'comma-separated 1-based line numbers approved for 0.1-credit crawler resolution' },
    ],
    async run(opts) {
      const links = await readLinksOption(opts)
      if (links.length > 1000) fail(EXIT.PARAMS, 'Provide at most 1,000 links per request')
      const crawlerLineNumbers = opts.crawlerLines
        ? String(opts.crawlerLines)
            .split(',')
            .map((n) => Number(n.trim()))
            .filter((n) => Number.isInteger(n) && n >= 1)
        : undefined
      emit(await apiRequest({
        method: 'POST',
        path: '/exclude-list/tasks',
        body: {
          links,
          ...(opts.quoteToken ? { quoteToken: String(opts.quoteToken) } : {}),
          ...(crawlerLineNumbers?.length ? { crawlerLineNumbers } : {}),
        },
        timeoutMs: 45_000,
      }))
    },
  },
  {
    name: 'exclude-list-task',
    summary: 'Check processing status of an exclusion blocklist upload task',
    billing: 'free (0 AI credits)',
    options: [
      { flags: '--task-id <id>', description: 'task ID returned by exclude-list-add (required)' },
    ],
    async run(opts) {
      const taskId = encodeURIComponent(required(opts.taskId, '--task-id'))
      emit(await apiRequest({ path: `/exclude-list/tasks/${taskId}` }))
    },
  },
  {
    name: 'exclude-list-clear',
    summary: 'Clear the user creator exclusion blocklist (requires --confirm-clear)',
    billing: 'free (0 AI credits)',
    options: [
      { flags: '--confirm-clear', description: 'explicit confirmation flag required to clear blocklist' },
    ],
    async run(opts) {
      if (!opts.confirmClear) fail(EXIT.PARAMS, 'Pass --confirm-clear after explicit user confirmation')
      const base = currentApiBase()
      const r = await apiCall({ method: 'DELETE', path: '/exclude-list/clear', query: { confirmClear: 'true' } })
      if (r.networkError) fail(EXIT.NETWORK, `Network error: ${r.networkError}`)
      if (!r.ok) failHttp(base, r)
      emit(r.json?.data ?? r.json)
    },
  },

  // ── Campaign Conversion Tracking Short Links ─────────────────────────
  {
    name: 'short-links-list',
    summary: 'List campaign tracking short links for the user or enterprise workspace',
    billing: 'free (0 AI credits)',
    options: [
      { flags: '--page <n>', description: 'page number (default 1)' },
      { flags: '--page-size <n>', description: '1–50 items per page (default 20)' },
      { flags: '--keyword <text>', description: 'search by short link name' },
    ],
    async run(opts) {
      emit(await apiRequest({
        path: '/short-links',
        query: {
          page: opts.page,
          pageSize: opts.pageSize ?? '20',
          keyword: opts.keyword,
        },
      }))
    },
  },
  {
    name: 'short-link-create',
    summary: 'Create a campaign tracking short link with optional UTM parameters and creator binding',
    billing: 'free (0 AI credits)',
    options: [
      { flags: '--name <text>', description: 'short link label/name (required)' },
      { flags: '--target-url <url>', description: 'destination URL (required)' },
      { flags: '--custom-code <code>', description: 'optional custom short code (auto-generated if omitted)' },
      { flags: '--kol-id <id>', description: 'optional EasyKOL creator kolId to associate' },
      { flags: '--utm-source <text>', description: 'optional utm_source' },
      { flags: '--utm-medium <text>', description: 'optional utm_medium' },
      { flags: '--utm-campaign <text>', description: 'optional utm_campaign' },
      { flags: '--utm-content <text>', description: 'optional utm_content' },
    ],
    async run(opts) {
      const name = required<string>(opts.name?.trim(), '--name')
      const targetUrl = required<string>(opts.targetUrl?.trim(), '--target-url')
      const utm: Record<string, string> = {}
      if (opts.utmSource) utm.source = String(opts.utmSource)
      if (opts.utmMedium) utm.medium = String(opts.utmMedium)
      if (opts.utmCampaign) utm.campaign = String(opts.utmCampaign)
      if (opts.utmContent) utm.content = String(opts.utmContent)
      emit(await apiRequest({
        method: 'POST',
        path: '/short-links',
        body: {
          name,
          targetUrl,
          ...(opts.customCode ? { customCode: String(opts.customCode) } : {}),
          ...(opts.kolId ? { kolId: String(opts.kolId) } : {}),
          ...(Object.keys(utm).length ? { utm } : {}),
        },
      }))
    },
  },
  {
    name: 'short-link-update',
    summary: 'Update name, target URL, or creator binding on an owned short link',
    billing: 'free (0 AI credits)',
    options: [
      { flags: '--id <id>', description: 'short link ID (required)' },
      { flags: '--name <text>', description: 'updated short link label/name' },
      { flags: '--target-url <url>', description: 'updated destination URL' },
      { flags: '--kol-id <id>', description: 'EasyKOL creator kolId to associate' },
      { flags: '--clear-kol', description: 'clear existing creator association (sets kolId=null)' },
    ],
    async run(opts) {
      const id = encodeURIComponent(required(opts.id, '--id'))
      if (opts.kolId !== undefined && opts.clearKol) {
        fail(EXIT.PARAMS, 'Pass either --kol-id or --clear-kol, not both')
      }
      const body: Record<string, unknown> = {}
      if (opts.name !== undefined) body.name = String(opts.name).trim()
      if (opts.targetUrl !== undefined) body.targetUrl = String(opts.targetUrl).trim()
      if (opts.clearKol) body.kolId = null
      else if (opts.kolId !== undefined) body.kolId = String(opts.kolId).trim()
      if (!Object.keys(body).length) {
        fail(EXIT.PARAMS, 'Provide at least one field to update (--name, --target-url, --kol-id, or --clear-kol)')
      }
      emit(await apiRequest({
        method: 'PATCH',
        path: `/short-links/${id}`,
        body,
      }))
    },
  },
  {
    name: 'short-link-stats',
    summary: 'Read UV/PV totals, 7-day UV, today UV, and 30-day click trend for a short link',
    billing: 'free (0 AI credits)',
    options: [
      { flags: '--id <id>', description: 'short link ID (required)' },
    ],
    async run(opts) {
      const id = encodeURIComponent(required(opts.id, '--id'))
      emit(await apiRequest({ path: `/short-links/${id}/stats` }))
    },
  },
  {
    name: 'short-link-delete',
    summary: 'Soft-delete an owned short link (requires --confirm-delete)',
    billing: 'free (0 AI credits)',
    options: [
      { flags: '--id <id>', description: 'short link ID (required)' },
      { flags: '--confirm-delete', description: 'explicit confirmation flag required to delete short link' },
    ],
    async run(opts) {
      if (!opts.confirmDelete) fail(EXIT.PARAMS, 'Pass --confirm-delete after explicit user confirmation')
      const id = encodeURIComponent(required(opts.id, '--id'))
      const base = currentApiBase()
      const r = await apiCall({ method: 'DELETE', path: `/short-links/${id}`, query: { confirmDelete: 'true' } })
      if (r.networkError) fail(EXIT.NETWORK, `Network error: ${r.networkError}`)
      if (!r.ok) failHttp(base, r)
      emit(r.json?.data ?? r.json)
    },
  },

  // ── Brand Monitoring Reads & TikTok Shop Hot Lists ───────────────────
  {
    name: 'brand-monitors-list',
    summary: 'List owned brand & social listening monitoring projects',
    billing: 'free (0 AI credits)',
    options: [],
    async run() {
      emit(await apiRequest({ path: '/brand-monitoring/projects' }))
    },
  },
  {
    name: 'brand-monitor-report',
    summary: 'Read brand monitoring mentions, daily metrics, topics, and events (up to 31 days)',
    billing: 'free (0 AI credits)',
    options: [
      { flags: '--project-id <uuid>', description: 'brand monitoring project UUID (required)' },
      { flags: '--from <date>', description: 'start date YYYY-MM-DD (required)' },
      { flags: '--to <date>', description: 'end date YYYY-MM-DD (required)' },
    ],
    async run(opts) {
      const projectId = encodeURIComponent(required(opts.projectId, '--project-id'))
      const from = required<string>(opts.from, '--from')
      const to = required<string>(opts.to, '--to')
      emit(await apiRequest({
        path: `/brand-monitoring/projects/${projectId}/report`,
        query: { from, to },
        timeoutMs: 30_000,
      }))
    },
  },
  {
    name: 'brand-monitor-export',
    summary: 'Export collected brand monitoring mentions as an XLSX or CSV file (up to 31 days)',
    billing: 'free (0 AI credits)',
    options: [
      { flags: '--project-id <uuid>', description: 'brand monitoring project UUID (required)' },
      { flags: '--from <date>', description: 'start date YYYY-MM-DD (required)' },
      { flags: '--to <date>', description: 'end date YYYY-MM-DD (required)' },
      { flags: '--output <path>', description: 'destination .xlsx or .csv file path (required)' },
      { flags: '--format <fmt>', description: 'xlsx (default) or csv' },
      { flags: '--platform <p>', description: 'all (default) | youtube | tiktok | instagram | twitter | reddit' },
    ],
    async run(opts) {
      const projectId = encodeURIComponent(required(opts.projectId, '--project-id'))
      const from = required<string>(opts.from, '--from')
      const to = required<string>(opts.to, '--to')
      const outPath = required<string>(opts.output, '--output')
      const format = opts.format ? String(opts.format).trim().toLowerCase() : 'xlsx'
      if (format !== 'xlsx' && format !== 'csv') {
        fail(EXIT.PARAMS, '--format must be xlsx or csv')
      }
      const platform = opts.platform ? String(opts.platform).trim().toLowerCase() : undefined
      if (
        platform &&
        !['all', 'youtube', 'tiktok', 'instagram', 'twitter', 'reddit'].includes(platform)
      ) {
        fail(EXIT.PARAMS, '--platform must be all, youtube, tiktok, instagram, twitter, or reddit')
      }
      await downloadBinaryExport({
        path: `/brand-monitoring/projects/${projectId}/mentions/export`,
        query: { from, to, format, platform },
        outPath,
        expectedFormat: format,
      })
    },
  },
  {
    name: 'tiktok-shop-hot-videos',
    summary: 'List trending TikTok Shop commerce videos and conversion metrics',
    billing: 'free (0 AI credits)',
    options: [
      { flags: '--limit <n>', description: '1–50 items (default 20)' },
    ],
    async run(opts) {
      emit(await apiRequest({
        path: '/tiktok-shop/hot-videos',
        query: opts.limit !== undefined ? { limit: String(opts.limit) } : undefined,
      }))
    },
  },
  {
    name: 'tiktok-shop-hot-products',
    summary: 'List trending TikTok Shop products with 28-day GMV, units sold, and creator counts',
    billing: 'free (0 AI credits)',
    options: [
      { flags: '--limit <n>', description: '1–50 items (default 20)' },
    ],
    async run(opts) {
      emit(await apiRequest({
        path: '/tiktok-shop/hot-products',
        query: opts.limit !== undefined ? { limit: String(opts.limit) } : undefined,
      }))
    },
  },
]

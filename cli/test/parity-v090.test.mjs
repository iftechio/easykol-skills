import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const execute = promisify(execFile)
const entry =
  process.env.EASYKOL_TEST_ENTRY ||
  fileURLToPath(new URL('../dist/index.js', import.meta.url))

function withServer(handler) {
  return new Promise((resolve) => {
    const server = createServer(handler)
    server.listen(0, '127.0.0.1', () => resolve(server))
  })
}

test('v0.9.0 Search V2 filters, custom favorites export columns, X search, and mailbox parity commands', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'easykol-v090-'))
  const sampleFile = join(dir, 'media-kit.txt')
  const samplePdf = join(dir, 'brief.pdf')
  writeFileSync(sampleFile, 'hello media kit')
  writeFileSync(samplePdf, '%PDF-1.4\n%fake-brief')
  const requests = []
  const server = await withServer(async (req, res) => {
    let raw = ''
    for await (const chunk of req) raw += chunk
    const body = raw ? JSON.parse(raw) : undefined
    requests.push({ method: req.method, path: req.url, body, contentType: req.headers['content-type'] })
    res.setHeader('content-type', 'application/json')
    if (req.url === '/external/v2/intelligent-search/parse') {
      return res.end(
        JSON.stringify({
          data: {
            searchMode: 'fast',
            parameters: body,
            quote: { unit: 'taskPoints', reserved: 2, batchCount: 1, targetResults: 40 },
            canonicalTags: [],
            keywords: [],
          },
        }),
      )
    }
    res.end(JSON.stringify({ data: { ok: true, path: req.url, received: body ?? null } }))
  })
  t.after(async () => {
    await new Promise((r) => server.close(r))
    rmSync(dir, { recursive: true, force: true })
  })
  const base = `http://127.0.0.1:${server.address().port}`
  writeFileSync(
    join(dir, 'config.json'),
    JSON.stringify({ apiBase: base, apiKey: 'fixture-key', email: 'caller@example.com' }),
  )
  writeFileSync(
    join(dir, 'active-budget.json'),
    JSON.stringify({
      budgetId: 'bgt_v090',
      mode: 'server',
      status: 'ACTIVE',
      maxPoints: 50,
      spentPoints: 0,
      reservedPoints: 0,
      remainingPoints: 50,
    }),
  )
  const run = (args) =>
    execute(process.execPath, [entry, ...args], {
      env: { ...process.env, EASYKOL_CONFIG_DIR: dir, EASYKOL_API_BASE: base },
    })

  // 1. Search V2 excludedRegions + faceless + persona flags
  const parseRes = JSON.parse(
    (
      await run([
        'parse-v2',
        '--platform',
        'YOUTUBE',
        '--sentence',
        'minimalist desk setup',
        '--regions',
        'US,GB',
        '--excluded-regions',
        'IN,BR',
        '--faceless',
        '--voice-over',
        '--is-vertical',
      ])
    ).stdout,
  )
  assert.equal(parseRes.status, 'ok')
  assert.deepEqual(requests[0].body.excludedRegions, ['IN', 'BR'])
  assert.equal(requests[0].body.faceOnCamera, false)
  assert.equal(requests[0].body.voiceOver, true)
  assert.equal(requests[0].body.isVertical, true)

  // Conflicting --face-on-camera and --faceless must fail with exit 6
  await assert.rejects(
    run([
      'parse-v2',
      '--platform',
      'YOUTUBE',
      '--sentence',
      'desk',
      '--face-on-camera',
      '--faceless',
    ]),
    { code: 6 },
  )

  // 2. Favorites export columns + custom columns + TWITTER platform filter
  await run(['favorites-export-columns'])
  await run([
    'favorites-export',
    '--project-id',
    'proj_1',
    '--days',
    '7',
    '--columns',
    JSON.stringify([{ key: 'platformAccount', label: 'Handle' }, { key: 'kolEmail' }]),
  ])
  await run(['favorites-list', '--project-id', 'proj_1', '--platform', 'TWITTER'])

  // 3. X Smart Search API commands (canonical XSmartSearchBodySchema keys)
  await run(['x-search-pricing', '--platform', 'twitter', '--search-mode', 'smart'])
  await run([
    'x-search',
    '--query',
    'AI developer tools',
    '--countries',
    'us,gb',
    '--languages',
    'EN',
    '--min-followers',
    '10000',
    '--min-median-views',
    '5000',
    '--only-with-email',
  ])
  const xSearchReq = requests.find((r) => r.method === 'POST' && r.path === '/external/v1/x-search/search')
  assert.ok(xSearchReq, 'Expected POST /external/v1/x-search/search request')
  assert.deepEqual(xSearchReq.body.accountCountries, ['US', 'GB'])
  assert.deepEqual(xSearchReq.body.languages, ['en'])
  assert.equal(xSearchReq.body.minFollowers, 10000)
  assert.equal(xSearchReq.body.minViews, 5000)
  assert.equal(xSearchReq.body.viewMetric, 'median')
  assert.equal(xSearchReq.body.hasEmail, true)
  assert.equal('countries' in xSearchReq.body, false)
  assert.equal('onlyWithEmail' in xSearchReq.body, false)
  assert.equal('minAverageViews' in xSearchReq.body, false)
  assert.equal('minMedianViews' in xSearchReq.body, false)

  // Conflicting --min-avg-views and --min-median-views must fail with exit 6
  await assert.rejects(
    run([
      'x-search',
      '--query',
      'AI tools',
      '--min-avg-views',
      '1000',
      '--min-median-views',
      '2000',
    ]),
    { code: 6 },
  )

  await run([
    'x-search-favorite',
    '--project-id',
    'proj_1',
    '--request-ids',
    '11111111-1111-4111-8111-111111111111',
    '--creator-ids',
    '12345',
  ])

  // 4. Mailbox parity commands
  await run(['email-inbox-messages', '--email', 'outreach@example.com', '--folder', 'INBOX'])
  await run(['email-inbox-threads', '--email', 'outreach@example.com'])
  await run([
    'email-draft-save',
    '--body',
    JSON.stringify({ subject: 'Hi', content: 'Let us collaborate', to: ['creator@example.com'] }),
  ])
  await run(['email-attachment-upload', '--file', sampleFile, '--mime-type', 'text/plain'])
  await run(['email-attachment-upload', '--file', samplePdf])
  const pdfUpload = requests.filter((r) => r.method === 'POST' && r.path === '/external/v1/email/attachments').at(-1)
  assert.equal(pdfUpload.body.filename, 'brief.pdf')
  assert.equal(pdfUpload.body.mimeType, 'application/pdf')
  await run(['email-draft-delete', '--id', 'draft_1', '--confirm-delete'])
  const draftDel = requests.find((r) => r.method === 'DELETE' && r.path.startsWith('/external/v1/email/drafts/draft_1'))
  assert.ok(draftDel, 'Expected DELETE /external/v1/email/drafts/draft_1 request')
  assert.equal(draftDel.contentType, undefined, 'Bodyless DELETE must not send content-type: application/json')
  await assert.rejects(
    run([
      'email-batch-send',
      '--body',
      JSON.stringify({ requestId: '22222222-2222-4222-8222-222222222222', templateId: 'tpl_1', receivers: [{ email: 'a@example.com' }] }),
    ]),
    { code: 6 },
  )
  await run([
    'email-batch-send',
    '--confirm-bulk-send',
    '--body',
    JSON.stringify({ requestId: '22222222-2222-4222-8222-222222222222', templateId: 'tpl_1', receivers: [{ email: 'a@example.com' }] }),
  ])
  await run([
    'email-plan-cancel',
    '--plan-id',
    'plan_1',
    '--plan-type',
    'auto',
    '--confirm-cancel',
  ])
  await run(['email-stages-list'])
  await run([
    'email-conversation-stage-set',
    '--conversation-key',
    'rec_1',
    '--stage',
    '洽谈中',
  ])

  // 5. Outlier recent posts (--compact, --min-outlier) + Reddit x-search 2-credit local estimate + Campaign Ops commands
  await run([
    'creator-recent-posts',
    '--url',
    'https://www.tiktok.com/@demo',
    '--compact',
    '--min-outlier',
    '2.5',
  ])
  const outlierReq = requests.find((r) => r.method === 'POST' && r.path === '/external/v1/creators/recent-posts')
  assert.ok(outlierReq)
  assert.equal(outlierReq.body.compact, true)
  assert.equal(outlierReq.body.minOutlierMultiple, 2.5)

  await run([
    'lite-audience-preview',
    '--links',
    'https://www.tiktok.com/@a,https://www.youtube.com/@b',
    '--target-market',
    'tier1_western',
  ])
  await run([
    'lite-audience-submit',
    '--links',
    'https://www.tiktok.com/@a',
    '--target-market',
    'sea',
  ])
  await run(['lite-audience-get', '--batch-id', 'la_1'])
  await run([
    'video-comments-submit',
    '--platform',
    'TIKTOK',
    '--url',
    'https://www.tiktok.com/@a/video/7100001',
    '--idempotency-key',
    'vc_key_1',
  ])
  await run(['tiktok-comment-country', '--video-id', '7100001'])
  await run(['exclude-list-stats'])
  await run(['exclude-list-add', '--links', 'https://www.tiktok.com/@skipme'])
  await run(['exclude-list-clear', '--confirm-clear'])
  await run([
    'short-link-create',
    '--name',
    'Q1 Launch',
    '--target-url',
    'https://brand.example.com/',
    '--utm-source',
    'tiktok',
  ])
  await run([
    'short-link-update',
    '--id',
    'sl_1',
    '--name',
    'Q1 Launch Updated',
    '--clear-kol',
  ])
  await run(['brand-monitors-list'])
  await run(['tiktok-shop-hot-products', '--limit', '10'])

  const paths = requests.map((r) => `${r.method} ${r.path}`)
  assert.ok(paths.includes('GET /external/v1/favorites/export-columns'))
  assert.ok(paths.includes('POST /external/v1/favorites/proj_1/exports'))
  assert.ok(paths.includes('GET /external/v1/favorites/proj_1/creators?platform=TWITTER'))
  assert.ok(paths.includes('GET /external/v1/x-search/pricing?platform=twitter&searchMode=smart'))
  assert.ok(paths.includes('POST /external/v1/x-search/search'))
  assert.ok(paths.includes('POST /external/v1/x-search/project-favorite'))
  assert.ok(paths.includes('GET /external/v1/email/inbox/messages?email=outreach%40example.com&folder=INBOX'))
  assert.ok(paths.includes('POST /external/v1/email/drafts'))
  assert.ok(paths.includes('POST /external/v1/email/attachments'))
  assert.ok(paths.includes('POST /external/v1/email/batches'))
  assert.ok(paths.includes('POST /external/v1/email/plans/plan_1/cancel'))
  assert.ok(paths.includes('PUT /external/v1/email/conversations/stage'))
  assert.ok(paths.includes('POST /external/v1/lite-audience/preview'))
  assert.ok(paths.includes('POST /external/v1/lite-audience/batches'))
  assert.ok(paths.includes('GET /external/v1/lite-audience/batches/la_1'))
  assert.ok(paths.includes('POST /external/v1/video-comments/tasks'))
  assert.ok(paths.includes('GET /external/v1/video-comments/tiktok-country?videoId=7100001'))
  assert.ok(paths.includes('GET /external/v1/exclude-list/stats'))
  assert.ok(paths.includes('POST /external/v1/exclude-list/tasks'))
  assert.ok(paths.includes('DELETE /external/v1/exclude-list/clear?confirmClear=true'))
  assert.ok(paths.includes('POST /external/v1/short-links'))
  assert.ok(paths.includes('PATCH /external/v1/short-links/sl_1'))
  assert.ok(paths.includes('GET /external/v1/brand-monitoring/projects'))
  assert.ok(paths.includes('GET /external/v1/tiktok-shop/hot-products?limit=10'))
})

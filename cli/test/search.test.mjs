import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

async function harness(t, options = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'easykol-v2-'))
  const requests = [],
    tasks = new Map(),
    byKey = new Map()
  const workbook = Buffer.from('504b0304', 'hex')
  let loseChild = options.loseChild
  let childFailure = options.childFailure
  let charges = 0,
    uncertain = options.uncertain,
    partial = options.partial
  const server = createServer(async (req, res) => {
    let raw = ''
    for await (const chunk of req) raw += chunk
    const body = raw ? JSON.parse(raw) : undefined
    const url = new URL(req.url, 'http://localhost')
    requests.push({
      method: req.method, path: url.pathname, body,
      ...(url.search ? { query: Object.fromEntries(url.searchParams) } : {}),
    })
    res.setHeader('content-type', 'application/json')
    const send = (data) =>
      res.end(
        JSON.stringify({
          statusCode: 200,
          error: null,
          message: 'Success',
          data,
        }),
      )
    if (options.unavailable) {
      res.statusCode = 404
      return res.end('{"message":"Not found"}')
    }
    if (url.pathname.endsWith('/export')) {
      if (options.invalidWorkbook) return send({ url: 'about:blank' })
      res.setHeader('content-type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      return res.end(workbook)
    }
    if (url.pathname === '/external/v1/intelligent-search/parse')
      return send({
        canonicalTags: [{ name: 'Gaming' }],
        keywords: [],
        estimatedTotal: 123,
      })
    if (url.pathname === '/external/v1/intelligent-search') {
      charges++
      return send({
        total: 2,
        data: [{ nickname: 'Legacy one' }, { nickname: 'Legacy two' }],
      })
    }
    if (url.pathname.endsWith('/parse'))
      return send({
        parameters: {
          ...body,
          canonicalTags: body.canonicalTags ?? [],
          keywords: body.keywords ?? [],
          expandedQuery: body.expandedQuery ?? body.sentence,
          ...(options.dropFilter ? { [options.dropFilter]: undefined } : {}),
        },
        quote: {
          unit: 'taskPoints',
          reserved: options.quote ?? body.batchCount ?? 1,
        },
      })
    if (req.method === 'POST') {
      let task = byKey.get(body.idempotencyKey)
      if (!task) {
        charges++
        const parent = url.pathname.endsWith('/next')
          ? tasks.get(url.pathname.split('/').at(-2))
          : null
        task = {
          taskId: `task-${charges}`,
          searchMode: parent?.searchMode ?? body.searchMode,
          searchRoundId: parent?.searchRoundId ?? body.searchRoundId,
          effectiveParameters: parent?.effectiveParameters ?? body,
          status: options.processing ? 'PROCESSING' : 'COMPLETED',
          resultsReady: !options.processing,
          data: [],
          nextOffset: null,
          quote: {
            unit: 'taskPoints',
            reserved: options.quote ?? body.batchCount ?? parent?.quote.batchCount ?? 1,
            batchCount: body.batchCount ?? parent?.quote.batchCount ?? 1,
          },
          settlement: { pending: false, net: options.net ?? 1 },
        }
        if (options.pages) {
          const ids = options.pages[charges - 1] ?? []
          task.data = ids.slice(0, 2).map(kolId => ({ kolId }))
          task.nextOffset = ids.length > 2 ? 2 : null
        }
        tasks.set(task.taskId, task)
        byKey.set(body.idempotencyKey, task)
      }
      if (childFailure && body.idempotencyKey.startsWith('fill-')) {
        if (childFailure === 'invalid') {
          childFailure = null
          return send({ status: 'PROCESSING' })
        }
        if (childFailure === 'poll')
          return send({ ...task, status: 'PROCESSING', resultsReady: false, data: [] })
      }
      if (loseChild && url.pathname.endsWith('/next')) {
        loseChild = false
        return res.destroy()
      }
      if (uncertain) {
        uncertain = false
        res.statusCode = 500
        return res.end('{"message":"lost response"}')
      }
      if (partial) {
        partial = false
        res.writeHead(200)
        res.write('{"data":')
        setTimeout(() => res.destroy(), 10)
        return
      }
      return send(task)
    }
    const task = tasks.get(url.pathname.split('/').at(-1))
    if (childFailure === 'poll' || (childFailure === 'page' && url.searchParams.has('offset'))) {
      childFailure = null
      res.statusCode = 503
      return res.end('{"message":"read interrupted"}')
    }
    if (options.pages && url.searchParams.get('offset')) {
      const offset = Number(url.searchParams.get('offset'))
      const ids = options.pages[Number(task.taskId.split('-')[1]) - 1]
      return send({ ...task, data: ids.slice(offset).map(kolId => ({ kolId })), nextOffset: null })
    }
    const applicable = [
      'attitude', 'includeSimilarFavorites', 'hasEmail', 'updatedWithin60Days', 'hasTkShop', 'isAmzPartner',
    ]
    const resultFilters = {}
    for (const name of applicable) {
      const value = url.searchParams.get(name)
      if (value !== null) resultFilters[name] = name === 'attitude' ? value : value === 'true'
    }
    const projectId = url.searchParams.get('projectId')
    return send({
      ...task,
      ...(projectId ? { effectiveParameters: { ...task?.effectiveParameters, projectId } } : {}),
      ...(options.dropResultFilter ? {} : { resultFilters }),
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  writeFileSync(
    join(dir, 'config.json'),
    JSON.stringify({
      apiKey: 'test-key-only',
      email: 'test@example.com',
      apiBase: base,
    }),
  )
  writeFileSync(
    join(dir, 'active-budget.json'),
    JSON.stringify({
      budgetId: 'bgt_fixture',
      status: 'ACTIVE',
      label: null,
      maxPoints: 1000,
      spentPoints: 0,
      reservedPoints: 0,
      remainingPoints: 1000,
      apiBase: base,
    }),
  )
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve))
    rmSync(dir, { recursive: true, force: true })
  })
  const run = (args, entryArgs = [process.env.EASYKOL_TEST_ENTRY || 'dist/index.js']) =>
    new Promise((resolve) => {
      const child = spawn(process.execPath, [...entryArgs, ...args], {
        env: {
          ...process.env,
          EASYKOL_CONFIG_DIR: dir,
          EASYKOL_API_BASE: base,
          EASYKOL_SEARCH_SESSION_BUDGET: '50',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      let out = '',
        err = ''
      child.stdout.on('data', (c) => (out += c))
      child.stderr.on('data', (c) => (err += c))
      child.on('close', (code) => resolve({ code, json: out.trim() ? JSON.parse(out) : null, err }))
    })
  return {
    run,
    requests,
    tasks,
    output: join(dir, 'report.xlsx'),
    workbook,
    charges: () => charges,
    spent: () => JSON.parse(readFileSync(join(dir, 'search-session.json'))).spent,
  }
}
const search = [
  'search-v2',
  '--platform',
  'TIKTOK',
  '--sentence',
  'US gaming creators',
  '--regions',
  'US',
  '--idempotency-key',
  'request-001',
  '--no-wait',
]

test('default fast prepares v2, quotes one batch, and recovers a completed task for free', async (t) => {
  const h = await harness(t)
  const first = await h.run(search)
  assert.equal(first.code, 0)
  assert.equal(first.json.data.searchMode, 'fast')
  assert.equal(h.requests[0].path, '/external/v2/intelligent-search/parse')
  assert.equal(h.requests[1].body.idempotencyKey, 'request-001')
  assert.equal(h.spent(), 10)
  const retry = await h.run(['search-v2', '--idempotency-key', 'request-001', '--no-wait'])
  assert.equal(retry.json.data.taskId, first.json.data.taskId)
  assert.equal(h.charges(), 1)
  assert.equal(h.requests.filter((r) => r.method === 'POST').length, 2)
  assert.equal(h.spent(), 10)
})
test('standard and beta preserve explicit modes and product requirements', async (t) => {
  const h = await harness(t)
  for (const mode of ['standard', 'beta']) {
    const args = [...search, '--mode', mode]
    args[args.indexOf('request-001')] = `request-${mode}`
    if (mode === 'beta')
      args.push('--product', 'Running headphones', '--audience', 'Runners', '--visual')
    const response = await h.run(args)
    assert.equal(response.code, 0)
    assert.equal(response.json.data.searchMode, mode)
  }
  assert.equal(h.requests.at(-1).body.productRequirements.targetAudience, 'Runners')
  assert.equal(h.requests.at(-1).body.useVisualScreening, true)
})
test('v2 sends shop, activity and taxonomy filters through preparation and paid creation', async (t) => {
  const h = await harness(t)
  const response = await h.run([
    ...search,
    '--has-tk-shop',
    '--last-published-days',
    '30',
    '--gender',
    'female',
    '--skin-colors',
    'white,asian',
    '--age-range',
    'youngAdult',
    '--main-category',
    'beauty',
    '--sub-category',
    'makeup',
    '--tone',
    'authoritative',
    '--face-on-camera',
    '--format-tags',
    'pov,tutorial',
    '--scene-tags',
    'office',
    '--tags',
    '美妆/Makeup',
    '--keywords',
    '',
  ])
  assert.equal(response.code, 0, response.err)
  const expected = {
    hasTkShop: true,
    lastPublishedDays: 30,
    gender: 'female',
    skinColor: ['white', 'asian'],
    ageRange: 'youngAdult',
    mainCategory: 'beauty',
    subCategory: 'makeup',
    tone: 'authoritative',
    faceOnCamera: true,
    formatTags: ['pov', 'tutorial'],
    sceneTags: ['office'],
    canonicalTags: ['美妆/Makeup'],
    keywords: [],
  }
  for (const [field, value] of Object.entries(expected)) {
    assert.deepEqual(h.requests[0].body[field], value)
    assert.deepEqual(h.requests[1].body[field], value)
  }
})
test('v2 rejects invalid platform-specific and bounded filters before remote requests', async (t) => {
  const h = await harness(t)
  for (const args of [
    [...search, '--platform', 'YOUTUBE', '--has-tk-shop'],
    [...search, '--view-min', '1500'],
    [...search, '--only-video-creators'],
    [...search, '--platform', 'INSTAGRAM', '--view-min', '1000', '--avg-min', '50'],
    [...search, '--platform', 'INSTAGRAM', '--use-median-play-count', '--avg-min', '50'],
    [...search, '--match-precision-mode', 'exact'],
    [...search, '--search-data-mode', 'realtime'],
    [...search, '--mode', 'tag'],
    [...search, '--mode', 'keyword'],
    [...search, '--last-published-days', '0'],
    [...search, '--last-published-days', '3.5'],
    [...search, '--gender', 'unknown'],
  ]) {
    const response = await h.run(args)
    assert.equal(response.code, 6)
  }
  assert.equal(h.requests.length, 0)
})
test('passes Instagram playback, direct contact, reviewed wording and hard filters without dropping them', async (t) => {
  const h = await harness(t)
  const args = [
    ...search, '--platform', 'INSTAGRAM', '--locale', 'zh', '--view-min', '1000',
    '--view-max', '9000', '--use-median-play-count',
    '--only-video-creators', '--has-direct-contact', '--is-amz-partner',
    '--expanded-query', 'Actual gear reviews', '--focus-keyword', 'gear',
    '--match-precision-mode', 'strict', '--bio-only', '--tones', 'tutorial,authoritative',
    '--tone-exclude', 'risque',
  ]
  const response = await h.run(args)
  assert.equal(response.code, 0, response.err)
  const expected = {
    locale: 'zh',
    viewMin: 1000,
    viewMax: 9000,
    useMedianPlayCount: true,
    onlyVideoCreators: true,
    hasDirectContact: true,
    isAmzPartner: true,
    expandedQuery: 'Actual gear reviews',
    focusKeyword: 'gear',
    matchPrecisionMode: 'strict',
    bioOnly: true,
    tone: ['tutorial', 'authoritative'],
    toneExclude: ['risque'],
  }
  for (const { body } of h.requests) {
    for (const [field, value] of Object.entries(expected)) {
      assert.deepEqual(body[field], value)
    }
  }
})
test('a server preparation that loses an explicit filter cannot trigger a paid search', async (t) => {
  const h = await harness(t, { dropFilter: 'useMedianPlayCount' })
  const response = await h.run([...search, '--use-median-play-count'])
  assert.equal(response.code, 6)
  assert.match(response.json.error.message, /useMedianPlayCount.*No paid search/)
  assert.equal(h.requests.length, 1)
  assert.equal(h.charges(), 0)
})
test('tag and keyword searches use the V2 quote and create direct tasks without a sentence', async (t) => {
  const h = await harness(t)
  const options = [['tag', '--tags', 'canonicalTags'], ['keyword', '--keywords', 'keywords']]
  for (const [mode, flag, field] of options) {
    const response = await h.run([
      'search-v2', '--mode', mode, '--platform', 'TIKTOK', flag, 'camping,outdoors',
      '--search-data-mode', 'realtime', '--idempotency-key', `request-${mode}`, '--no-wait',
    ])
    assert.equal(response.code, 0, response.err)
    assert.equal(h.requests.at(-2).path, '/external/v2/intelligent-search/parse')
    assert.equal(h.requests.at(-1).path, '/external/v2/intelligent-search')
    assert.equal(h.requests.at(-1).body.searchMode, mode)
    assert.equal(h.requests.at(-1).body.searchDataMode, 'realtime')
    assert.deepEqual(h.requests.at(-1).body[field], ['camping', 'outdoors'])
    assert.equal(h.requests.at(-1).body.sentence, undefined)
  }
  const changed = await h.run([
    'search-v2', '--mode', 'tag', '--platform', 'TIKTOK', '--tags', 'music',
    '--idempotency-key', 'request-tag', '--no-wait',
  ])
  assert.equal(changed.code, 6)
  assert.equal(h.charges(), 2)
})
test('uncertain paid submission recovers with the persisted original key/body and one reservation', async (t) => {
  const h = await harness(t, { uncertain: true })
  const first = await h.run(search)
  assert.equal(first.code, 5)
  assert.match(first.json.error.message, /request-001/)
  const recovered = await h.run(['search-v2', '--idempotency-key', 'request-001', '--no-wait'])
  assert.equal(recovered.code, 0)
  assert.equal(h.charges(), 1)
  assert.equal(h.spent(), 10)
  assert.deepEqual(h.requests[1].body, h.requests[2].body)
})
test('a paid response interrupted after headers retains the recovery key and reservation', async (t) => {
  const h = await harness(t, { partial: true })
  const first = await h.run(search)
  assert.equal(first.code, 5)
  assert.match(first.json.error.message, /uncertain.*request-001/)
  const recovered = await h.run(['search-v2', '--idempotency-key', 'request-001', '--no-wait'])
  assert.equal(recovered.code, 0)
  assert.equal(h.charges(), 1)
  assert.equal(h.spent(), 10)
})

test('original parse and search keep their V1 endpoint, options, result shape and per-result budget', async (t) => {
  const h = await harness(t)
  const parsed = await h.run([
    'parse',
    '--platform',
    'TIKTOK',
    '--sentence',
    'Gaming',
    '--regions',
    'US',
  ])
  assert.equal(parsed.code, 0)
  assert.deepEqual(parsed.json.data, {
    canonicalTags: [{ name: 'Gaming' }],
    keywords: [],
    estimatedTotal: 123,
  })
  const found = await h.run([
    'search',
    '--platform',
    'TIKTOK',
    '--sentence',
    'Gaming',
    '--regions',
    'US',
    '--min-subscribers',
    '1000',
    '--avg-min',
    '500',
    '--limit',
    '2',
    '--tags',
    'Gaming',
  ])
  assert.equal(found.code, 0)
  assert.deepEqual(found.json.data, {
    total: 2,
    data: [{ nickname: 'Legacy one' }, { nickname: 'Legacy two' }],
  })
  assert.deepEqual(h.requests, [
    {
      method: 'POST',
      path: '/external/v1/intelligent-search/parse',
      body: { sentence: 'Gaming', platform: 'TIKTOK', regions: ['US'] },
    },
    {
      method: 'POST',
      path: '/external/v1/intelligent-search',
      body: {
        sentence: 'Gaming',
        platform: 'TIKTOK',
        limit: 2,
        canonicalTags: ['Gaming'],
        regions: ['US'],
        minSubscribers: 1000,
        avgMin: 500,
      },
    },
  ])
  assert.equal(h.spent(), 2)
})

test('shared HTTP defaults leave V1 without a new deadline and apply deadlines only to V2', async (t) => {
  const h = await harness(t)
  const result = await h.run(
    [],
    [
      '--import',
      'tsx',
      '--input-type=module',
      '-e',
      `
    import core from './src/core.ts';
    const { apiCall } = core;
    const signals = [];
    globalThis.fetch = async (_url, opts) => {
      signals.push(Boolean(opts.signal));
      return new Response('{}');
    };
    await apiCall({ path: '/video' });
    await apiCall({ version: 2, path: '/intelligent-search/task' });
    process.stdout.write(JSON.stringify(signals));
  `,
    ],
  )
  assert.equal(result.code, 0, result.err)
  assert.deepEqual(result.json, [false, true])
})
test('poll timeout retains task identity; task queries never create paid work', async (t) => {
  const h = await harness(t, { processing: true })
  const args = search.filter((a) => a !== '--no-wait').concat(['--timeout', '0'])
  const first = await h.run(args)
  assert.equal(first.json.data.pollingTimedOut, true)
  assert.equal(first.json.data.taskId, 'task-1')
  const queried = await h.run(['task', '--task-id', 'task-1', '--offset', '0', '--limit', '100'])
  assert.equal(queried.code, 0)
  assert.equal(h.charges(), 1)
})
test('continuation submits only a new key to the exact completed source', async (t) => {
  const h = await harness(t)
  await h.run(search)
  const next = await h.run([
    'search-next',
    '--task-id',
    'task-1',
    '--idempotency-key',
    'request-next',
    '--no-wait',
  ])
  assert.equal(next.code, 0)
  assert.equal(h.requests.at(-1).path, '/external/v2/intelligent-search/task-1/next')
  assert.deepEqual(h.requests.at(-1).body, { idempotencyKey: 'request-next' })
  assert.equal(next.json.data.searchMode, 'fast')
  assert.equal(h.charges(), 2)
})
test('project-scoped task and continuation forward project ownership and optional batch count', async (t) => {
  const h = await harness(t)
  await h.run(search)
  const result = await h.run([
    'task', '--task-id', 'task-1', '--project-id', 'project-a', '--attitude', 'LIKE',
    '--has-email', '--limit', '20',
  ])
  assert.equal(result.code, 0, result.err)
  assert.deepEqual(h.requests.at(-1).query, {
    projectId: 'project-a', attitude: 'LIKE', hasEmail: 'true', limit: '20',
  })
  const continued = await h.run([
    'search-next', '--task-id', 'task-1', '--project-id', 'project-a', '--batches', '3',
    '--idempotency-key', 'project-next', '--no-wait',
  ])
  assert.equal(continued.code, 0, continued.err)
  assert.deepEqual(h.requests.at(-1).body, { idempotencyKey: 'project-next', projectId: 'project-a', batchCount: 3 })
  const recovered = await h.run([
    'search-next', '--task-id', 'task-1', '--idempotency-key', 'project-next', '--no-wait',
  ])
  assert.equal(recovered.code, 0, recovered.err)
  assert.deepEqual(h.requests.at(-1).query, { projectId: 'project-a' })
  assert.equal(h.charges(), 2)
})
test('task refuses unconfirmed result filters on an older API', async (t) => {
  const h = await harness(t, { dropResultFilter: true })
  await h.run(search)
  const oldServer = await h.run(['task', '--task-id', 'task-1', '--has-email'])
  assert.equal(oldServer.code, 6)
  assert.match(oldServer.json.error.message, /did not confirm the requested result filters/)
})
test('task export preserves scope and filters, excludes email by default and does not overwrite', async (t) => {
  const h = await harness(t)
  const args = [
    'search-export', '--task-id', 'web-task', '--project-id', 'project-a', '--attitude', 'NORATE',
    '--output', h.output,
  ]
  const response = await h.run(args)
  assert.equal(response.code, 0, response.err)
  assert.deepEqual(h.requests[0].query, { projectId: 'project-a', attitude: 'NORATE' })
  assert.deepEqual(readFileSync(h.output), h.workbook)
  const duplicate = await h.run(args)
  assert.equal(duplicate.code, 6)
  assert.equal(h.requests.length, 1)
  const withEmail = await h.run([...args, '--include-emails', '--output', h.output + '.xlsx'])
  assert.equal(withEmail.code, 0)
  assert.equal(h.requests.at(-1).query.includeEmails, 'true')
})
test('a published server response other than XLSX cannot be written as a successful export', async (t) => {
  const h = await harness(t, { invalidWorkbook: true })
  const response = await h.run(['search-export', '--task-id', 'web-task', '--output', h.output])
  assert.equal(response.code, 5)
  assert.throws(() => readFileSync(h.output), { code: 'ENOENT' })
})
test('a missing v2 deployment never falls back to v1', async (t) => {
  const h = await harness(t, { unavailable: true })
  const response = await h.run(search)
  assert.equal(response.code, 6)
  assert.match(response.json.error.message, /V1 fallback/)
  assert.equal(h.requests.length, 1)
  assert.ok(h.requests.every((r) => r.path.startsWith('/external/v2/')))
  assert.equal(h.charges(), 0)
})
test('beta permits an explicit multi-batch quote, within the web batch limit', async (t) => {
  const h = await harness(t)
  const rejected = await h.run([...search, '--mode', 'beta', '--batches', '21'])
  assert.equal(rejected.code, 6)
  assert.equal(h.requests.length, 0)
  const response = await h.run([...search, '--mode', 'beta', '--batches', '3'])
  assert.equal(response.code, 0, response.err)
  assert.equal(h.requests[0].body.batchCount, 3)
  assert.equal(h.requests[1].body.batchCount, 3)
})
test('server quote above the session budget blocks before paid submission', async (t) => {
  const h = await harness(t, { quote: 6 })
  const response = await h.run(search)
  assert.equal(response.code, 8)
  assert.equal(h.charges(), 0)
  assert.deepEqual(
    h.requests.map((r) => r.path),
    ['/external/v2/intelligent-search/parse'],
  )
})
test('finalized refund reconciles the reservation and a changed request cannot reuse the key', async (t) => {
  const h = await harness(t, { net: 0 })
  await h.run(search)
  assert.equal(h.spent(), 0)
  const response = await h.run([...search, '--mode', 'standard'])
  assert.equal(response.code, 6)
  assert.equal(h.charges(), 1)
})

const fill = search.filter(arg => arg !== '--no-wait').concat(['--target', '4', '--max-batches', '3'])

test('a brief carries the same round across changed modes and fresh idempotency keys', async t => {
  const h = await harness(t)
  const initial = await h.run(search)
  const round = initial.json.data.searchRoundId
  assert.match(round, /^[0-9a-f-]{36}$/)
  const changed = await h.run(['search-v2', '--mode', 'keyword', '--keywords', 'console',
    '--platform', 'TIKTOK', '--round-id', round])
  assert.equal(changed.json.data.searchRoundId, round)
  assert.notEqual(changed.json.data.idempotencyKey, initial.json.data.idempotencyKey)
  assert.ok(h.requests.slice(0, 4).every(req => req.body.searchRoundId === round))
  const newBrief = await h.run(['search-v2', '--platform', 'TIKTOK', '--sentence', 'gaming'])
  assert.notEqual(newBrief.json.data.searchRoundId, round)
  const bad = await h.run([...search, '--round-id', 'another-round'])
  assert.equal(bad.code, 6)
  assert.equal(h.charges(), 3)
})
test('an older server dropping round scope is stopped before a paid request', async t => {
  const h = await harness(t, { dropFilter: 'searchRoundId' })
  const result = await h.run(search)
  assert.equal(result.code, 6)
  assert.match(result.json.error.message, /searchRoundId/)
  assert.equal(h.charges(), 0)
})
test('fill consumes free pages, skips overlap and stops on the exact target, including on replay', async t => {
  const h = await harness(t, { pages: [['a', 'b', 'b', 'c'], ['c', 'd', 'e']] })
  const first = await h.run(fill)
  assert.equal(first.code, 0, JSON.stringify(first.json))
  const result = first.json.data
  assert.deepEqual(result.data.map(x => x.kolId), ['a', 'b', 'c', 'd'])
  assert.equal(result.fill.shortfall, 0)
  assert.equal(result.fill.duplicateRows, 2)
  assert.equal(result.fill.stopReason, 'target')
  assert.equal(result.taskId, 'task-2')
  assert.equal(h.requests[2].query.offset, '2')
  assert.ok(h.requests[3].path.endsWith('/task-1/next'))
  assert.equal(h.requests[3].body.batchCount, 1)
  assert.equal(h.spent(), 20)
  const replay = await h.run(['search-v2', '--idempotency-key', 'request-001'])
  assert.deepEqual(replay.json.data, result)
  assert.equal(h.charges(), 2)
})
test('fill recovers a lost continuation without a second charge or a new round', async t => {
  const h = await harness(t, { pages: [['a', 'b'], ['c', 'd']], loseChild: true })
  const first = await h.run(fill)
  assert.equal(first.code, 5)
  assert.match(first.json.error.message, /search-v2 --idempotency-key request-001/)
  const replay = await h.run(['search-v2', '--idempotency-key', 'request-001'])
  assert.equal(replay.json.data.total, 4)
  assert.equal(h.charges(), 2)
  assert.equal(h.spent(), 20)
  assert.equal(new Set(h.requests.filter(req => req.path.endsWith('/next')).map(req => req.body.idempotencyKey)).size, 1)
})
for (const childFailure of ['poll', 'invalid', 'page']) {
  test(`a child ${childFailure} error returns the generated root command and replays the whole fill`, async t => {
    const h = await harness(t, { pages: [['a'], ['b', 'c', 'd']], childFailure })
    const first = await h.run(fill.filter(arg => !['--idempotency-key', 'request-001'].includes(arg)))
    assert.equal(first.code, 5, JSON.stringify(first.json))
    const rootKey = h.requests[1].body.idempotencyKey
    assert.match(rootKey, /^[0-9a-f-]{36}$/)
    assert.equal(first.json.resume, `search-v2 --idempotency-key ${rootKey}`)
    assert.ok(first.json.error.message.includes(first.json.resume))
    assert.doesNotMatch(first.json.error.message, /fill-[0-9a-f]{64}/)
    const replay = await h.run(first.json.resume.split(' '))
    assert.equal(replay.code, 0, JSON.stringify(replay.json))
    assert.deepEqual(replay.json.data.data.map(row => row.kolId), ['a', 'b', 'c', 'd'])
    assert.equal(replay.json.data.fill.shortfall, 0)
    assert.equal(h.charges(), 2)
    assert.equal(h.spent(), 20)
  })
}
test('a failed automatic child of search-next resumes from the original source and request key', async t => {
  const h = await harness(t, { pages: [['a'], ['b'], ['c']], childFailure: 'invalid' })
  const initial = await h.run(search)
  const id = initial.json.data.taskId
  const next = await h.run(['search-next', '--task-id', id, '--target', '2', '--max-batches', '2'])
  assert.equal(next.code, 5)
  const key = h.requests.find(req => req.path.endsWith('/next')).body.idempotencyKey
  assert.equal(next.json.resume, `search-next --task-id ${id} --idempotency-key ${key}`)
  const replay = await h.run(next.json.resume.split(' '))
  assert.deepEqual(replay.json.data.data.map(row => row.kolId), ['b', 'c'])
  assert.equal(h.charges(), 3)
  assert.equal(h.spent(), 30)
})
test('fill reports a gap on no progress, authorized batch cap, local budget or pending work', async t => {
  for (const [extra, opts, reason, calls] of [
    [[], { pages: [['a'], ['a']] }, 'no_new_results', 2],
    [['--max-batches', '1'], { pages: [['a']] }, 'batch_limit', 1],
    [[], { pages: [['a']], quote: 3, net: 3 }, 'budget', 1],
    [['--timeout', '0'], { processing: true }, 'pending', 1],
  ]) {
    const h = await harness(t, opts)
    const reply = await h.run([...fill, ...extra])
    assert.equal(reply.code, 0, JSON.stringify(reply.json))
    assert.equal(reply.json.data.fill.stopReason, reason)
    assert.equal(reply.json.data.fill.shortfall, reason === 'pending' ? 4 : 3)
    assert.equal(h.charges(), calls)
  }
})
test('invalid round and fill bounds do not submit a search', async t => {
  const h = await harness(t)
  for (const args of [['--round-id', 'abc'], ['--target', '0'], ['--target', '2.5'],
    ['--max-batches', '3'], ['--batches', '2', '--target', '40', '--max-batches', '1']])
    assert.equal((await h.run([...search, ...args])).code, 6)
  assert.equal(h.requests.length, 0)
})
test('a continuation inherits the round and fills from the latest child with the original filters', async t => {
  const h = await harness(t, { pages: [['a'], ['b', 'c'], ['c', 'd']] })
  const first = await h.run(search)
  const next = await h.run(['search-next', '--task-id', first.json.data.taskId, '--target', '3',
    '--max-batches', '2', '--idempotency-key', 'continue-round-001'])
  assert.equal(next.code, 0, JSON.stringify(next.json))
  assert.equal(next.json.data.searchRoundId, first.json.data.searchRoundId)
  assert.deepEqual(next.json.data.data.map(x => x.kolId), ['b', 'c', 'd'])
  assert.deepEqual(next.json.data.effectiveParameters.regions, ['US'])
  assert.equal(next.json.data.fill.shortfall, 0)
  assert.equal(h.requests.at(-1).path, '/external/v2/intelligent-search/task-2/next')
  assert.equal(h.charges(), 3)
})
test('a stored page suffices without any extra batch; targeted submission can resume after no-wait', async t => {
  const h = await harness(t, { pages: [['a', 'b', 'c', 'd', 'e']] })
  const submitted = await h.run([...fill, '--no-wait'])
  assert.equal(submitted.code, 0)
  assert.equal(h.requests.length, 2)
  const recovered = await h.run(['search-v2', '--idempotency-key', 'request-001'])
  assert.equal(recovered.json.data.fill.stopReason, 'target')
  assert.equal(recovered.json.data.total, 4)
  assert.equal(h.charges(), 1)
  assert.equal((await h.run(['search-v2', '--idempotency-key', 'request-001', '--target', '8'])).code, 6)
})

import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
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
  let dropBeforeCreation = options.dropBeforeCreation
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
    if (options.unavailable || (options.projectMissing && body?.projectId)) {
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
        supportsProjectRounds: options.oldProjectApi ? undefined : true,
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
    const budgetHeaders = () => {
      if (!options.budgetHeaders || req.headers['x-easykol-budget-id'] !== 'bgt_fixture') return
      res.setHeader('x-budget-id', 'bgt_fixture')
      res.setHeader('x-budget-status', 'EXHAUSTED')
      res.setHeader('x-budget-max-points', '2')
      res.setHeader('x-budget-spent-points', '2')
      res.setHeader('x-budget-remaining-points', '0')
    }
    if (url.pathname.endsWith('/recover')) {
      const task = byKey.get(body.request.idempotencyKey)
      if (options.recoveryError || !task) {
        res.statusCode = options.recoveryError || 404
        return res.end('{"message":"Recovery unavailable"}')
      }
      budgetHeaders()
      const recovered = { ...task, ...options.recoverOverride }
      if (options.beforeRecover) await options.beforeRecover(recovered)
      return send(recovered)
    }
    if (req.method === 'POST') {
      if (dropBeforeCreation) {
        dropBeforeCreation = false
        return res.destroy()
      }
      if (options.beforePaid) await options.beforePaid(body)
      if (options.budgetMissing) {
        res.statusCode = 404
        return res.end('{"statusCode":3952,"message":"Budget expired"}')
      }
      if ((options.budgetDenied && !uncertain) || options.throttled ||
          (options.denyContinuation && url.pathname.endsWith('/next'))) {
        res.statusCode = 429
        return res.end(JSON.stringify(options.throttled ? { message: 'Too many requests' } : {
          statusCode: 3954, message: 'Approved budget reached', error: 'EXTERNAL_BUDGET_EXCEEDED',
          data: { budgetId: 'bgt_fixture', maxPoints: 5, spentPoints: 4, remainingPoints: 1 },
        }))
      }
      let task = byKey.get(body.idempotencyKey)
      if (!task) {
        charges++
        const parent = url.pathname.endsWith('/next')
          ? tasks.get(url.pathname.split('/').at(-2))
          : null
        task = {
          taskId: `task-${charges}`,
          sourceTaskId: parent?.taskId ?? null,
          searchMode: parent?.searchMode ?? body.searchMode,
          searchRoundId: parent?.searchRoundId ?? body.searchRoundId,
          effectiveParameters: {
            ...(parent?.effectiveParameters ?? body),
            ...(body.projectId && { projectId: options.dropProject ? undefined : body.projectId }),
          },
          status: options.processing ? 'PROCESSING' : 'COMPLETED',
          resultsReady: !options.processing,
          data: options.rows ?? [],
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
      budgetHeaders()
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
    if (options.beforeRead) await options.beforeRead(task)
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
      maxPoints: 5,
      spentPoints: 0,
      reservedPoints: 0,
      remainingPoints: 5,
      ...(options.localLimit && { mode: 'local', maxPoints: options.localLimit, remainingPoints: options.localLimit }),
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
    editJournal(key, edit) {
      const folder = join(dir, 'search-tasks')
      for (const name of readdirSync(folder).filter(name => name.endsWith('.json'))) {
        const path = join(folder, name)
        const entry = JSON.parse(readFileSync(path))
        if (entry.key !== key) continue
        edit(entry)
        writeFileSync(path, JSON.stringify(entry))
        return
      }
      assert.fail('Missing search journal')
    },
    setBudget: state => writeFileSync(join(dir, 'active-budget.json'), JSON.stringify(state)),
    budget: () => existsSync(join(dir, 'active-budget.json'))
      ? JSON.parse(readFileSync(join(dir, 'active-budget.json'))) : null,
    localSpend: () => JSON.parse(readFileSync(join(dir, 'active-budget.json'))).spentPoints,
    spent: () => existsSync(join(dir, 'search-session.json'))
      ? JSON.parse(readFileSync(join(dir, 'search-session.json'))).spent : 0,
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
    [...search, '--skin-colors', 'caucasian'],
    [...search, '--skin-colors', 'White'],
    [...search, '--skin-colors', 'middle_east'],
    [...search, '--skin-colors', ''],
    [...search, '--ethnicities', 'hispanic'],
    [...search, '--skin-colors', 'white', '--ethnicities', 'asian'],
  ]) {
    const response = await h.run(args)
    assert.equal(response.code, 6)
  }
  assert.equal(h.requests.length, 0)
})
test('v2 accepts --ethnicities alias and all six ethnicity / skin-color code keys', async (t) => {
  const h = await harness(t)
  const response = await h.run([
    ...search,
    '--ethnicities',
    'asian,black,latino,indian,white,middleEast',
  ])
  assert.equal(response.code, 0, response.err)
  const expected = ['asian', 'black', 'latino', 'indian', 'white', 'middleEast']
  assert.deepEqual(h.requests[0].body.skinColor, expected)
  assert.deepEqual(h.requests[1].body.skinColor, expected)
})
test('passes Instagram playback, direct contact, reviewed wording and hard filters without dropping them', async (t) => {
  const h = await harness(t)
  const args = [
    ...search, '--platform', 'INSTAGRAM', '--locale', 'zh', '--view-min', '1000',
    '--view-max', '9000', '--use-median-play-count',
    '--only-video-creators', '--has-direct-contact', '--is-amz-partner',
    '--expanded-query', 'Actual gear reviews', '--focus-keyword', 'gear',
    '--match-precision-mode', 'strict', '--bio-only', '--tones', 'refinedAesthetic,authoritative',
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
    tone: ['refinedAesthetic', 'authoritative'],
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
  assert.equal(h.requests[2].path, '/external/v2/intelligent-search/recover')
  assert.deepEqual(h.requests[2].body, { request: h.requests[1].body })
  assert.equal(h.requests.length, 3)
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
  const children = h.requests.filter(req => req.path.endsWith('/next'))
  assert.equal(children.length, 1)
  assert.deepEqual(h.requests.at(-1).body, { request: children[0].body, sourceTaskId: 'task-1' })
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

test('taxonomy keys in both schemas match the documented choices and validate before sending', async t => {
  const h = await harness(t)
  const docs = readFileSync('../skills/easykol/references/search-filters.md', 'utf8')
  for (const command of ['parse-v2', 'search-v2']) {
    const options = (await h.run(['schema', command])).json.data.options
    assert.equal(options.some(o => o.flags.startsWith('--project-id ')), command === 'search-v2')
    for (const [flag, n] of Object.entries({
      'main-category': 24, 'sub-category': 142, tone: 9, tones: 9, 'tone-exclude': 9,
      'format-tags': 25, 'scene-tags': 20, 'skin-colors': 6, 'age-range': 11,
    })) {
      const help = options.find(o => o.flags.startsWith('--' + flag + ' ')).description
      const choices = help.split(': ').at(-1).split(' | ')
      assert.equal(new Set(choices).size, n, flag)
      for (const key of choices) assert.ok(docs.includes('`' + key + '`'), key)
    }
  }
  for (const args of [
    ['--main-category', 'BeautY'], ['--main-category', '__proto__'], ['--sub-category', 'skinCare'],
    ['--main-category', 'tech', '--sub-category', 'makeup'], ['--main-category', 'other', '--sub-category', 'apps'],
    ['--tone', 'tutorial'], ['--tones', 'cute,down_to_earth'], ['--tone-exclude', 'goodlooking'],
    ['--tones', 'cute,healing', '--tone-exclude', 'healing'], ['--tone', 'cute', '--tones', 'cute'],
    ['--format-tags', 'unboxing,office'], ['--format-tags', '穿搭_tag'], ['--scene-tags', 'kitchen,vlog'], ['--age-range', 'adult'],
    ['--scene-tags', ','], ['--format-tags', 'tutorial,,pov'], ['--format-tags', Array(51).fill('vlog').join(',')],
    ['--project-id', '   '], ['--project-id', 'x'.repeat(129)],
  ]) {
    const result = await h.run([...search, ...args])
    assert.equal(result.code, 6, JSON.stringify(args))
  }
  const parse = await h.run(['parse-v2', '--platform', 'YOUTUBE', '--sentence', 'demo', '--tone', 'vlog'])
  assert.equal(parse.code, 6)
  assert.match(parse.json.error.message, /downToEarth/)
  assert.equal(h.requests.length, 0)
})

test('website labels, shared subcategories, free-form tags and three platform medians are preserved', async t => {
  const h = await harness(t)
  for (const [platform, parent, field] of [['YOUTUBE', 'music', 'avg'], ['TIKTOK', 'diyArt', 'avg'], ['INSTAGRAM', null, 'view']]) {
    const args = ['parse-v2', '--platform', platform, '--sentence', 'demo', '--tags', 'free tag',
      '--sub-category', 'instruments', '--tones', 'goodLooking, downToEarth', '--tone-exclude', 'risque',
      '--format-tags', 'tutorial,产品开箱,RoomTour,穿搭', '--scene-tags', 'deskSetup,书房,露营地',
      '--use-median-play-count', '--' + field + '-min', '1000', '--' + field + '-max', '2500']
    if (parent) args.push('--main-category', parent)
    const response = await h.run(args)
    assert.equal(response.code, 0, JSON.stringify(response.json))
    const { body } = h.requests.at(-1)
    assert.deepEqual(body.canonicalTags, ['free tag'])
    assert.equal(body.subCategory, 'instruments')
    assert.deepEqual(body.tone, ['goodLooking', 'downToEarth'])
    assert.deepEqual(body.formatTags, ['tutorial', '产品开箱', 'RoomTour', '穿搭'])
    assert.deepEqual(body.sceneTags, ['deskSetup', '书房', '露营地'])
    assert.equal(body.useMedianPlayCount, true)
    assert.equal(body[field + 'Min'], 1000)
    assert.equal(body[field + 'Max'], 2500)
  }
})

test('a bound search scopes creation, paging, fill, replay and refuses a different project', async t => {
  const h = await harness(t, { pages: [['1', '2', '3'], ['4']] })
  const first = await h.run([...fill, '--project-id', 'p-a'])
  assert.equal(first.code, 0, JSON.stringify(first.json))
  assert.equal(first.json.data.total, 4)
  assert.equal(first.json.data.effectiveParameters.projectId, 'p-a')
  assert.equal(h.requests[0].body.projectId, undefined)
  const replay = await h.run(['search-v2', '--idempotency-key', 'request-001'])
  assert.deepEqual(replay.json.data, first.json.data)
  for (const request of h.requests.slice(1)) {
    assert.equal((request.body ?? request.query).projectId, 'p-a', request.path)
  }
  const count = h.requests.length
  const changed = await h.run([...fill, '--project-id', 'p-b'])
  assert.equal(changed.code, 6)
  assert.equal(h.requests.length, count)
  assert.equal(h.charges(), 2)
})

test('project-bound uncertain submission reuses its key, body and match evidence', async t => {
  const rows = [{ kolId: 'c1', reason: 'Recipes', evidence: { matches: [{ type: 'keyword', value: 'cooking' }], recommendation: null, retrieval: null } }]
  const h = await harness(t, { uncertain: true, rows })
  assert.equal((await h.run([...search, '--project-id', 'p-a'])).code, 5)
  const replay = await h.run(['search-v2', '--idempotency-key', 'request-001', '--project-id', 'p-a'])
  assert.equal(replay.code, 0)
  assert.equal(h.requests[2].path, '/external/v2/intelligent-search/recover')
  assert.deepEqual(h.requests[2].body, { request: h.requests[1].body })
  assert.equal(h.requests.length, 3)
  assert.deepEqual(replay.json.data.data, rows)
  assert.equal(h.charges(), 1)
})

test('unconfirmed project stops before exposing rows or submitting another batch', async t => {
  const h = await harness(t, { pages: [['1'], ['2']], dropProject: true })
  const response = await h.run([...fill, '--project-id', 'p-a'])
  assert.equal(response.code, 6)
  assert.match(response.json.error.message, /project scope/)
  assert.equal(h.charges(), 1)
})

test('local budget follows the quote for ordinary content, advanced filters and inherited continuation prices', async t => {
  const regular = await harness(t, { localLimit: 1 })
  assert.equal((await regular.run([...search, '--tone', 'cute', '--scene-tags', 'deskSetup'])).code, 0)
  assert.equal(regular.localSpend(), 1)
  const median = await harness(t, { localLimit: 1, quote: 2 })
  assert.equal((await median.run([...search, '--use-median-play-count', '--avg-min', '100'])).code, 8)
  assert.equal(median.charges(), 0)
  assert.equal(median.spent(), 0)
  const advanced = await harness(t, { localLimit: 3, quote: 2, net: 2 })
  assert.equal((await advanced.run([...search, '--has-direct-contact'])).code, 0)
  assert.equal(advanced.localSpend(), 2)
  assert.equal((await advanced.run(['search-next', '--task-id', 'task-1'])).code, 8)
  assert.equal(advanced.charges(), 1)
  const beta = await harness(t, { localLimit: 10, quote: 20 })
  assert.equal((await beta.run([...search, '--mode', 'beta', '--batches', '20', '--confirm-spend'])).code, 8)
  assert.equal(beta.charges(), 0)
  assert.equal(beta.spent(), 0)
})

test('a missing project is distinguished from an unsupported deployment', async t => {
  const h = await harness(t, { projectMissing: true })
  const response = await h.run([...search, '--project-id', 'missing'])
  assert.equal(response.code, 6)
  assert.match(response.json.error.message, /ownership/)
  assert.equal(h.charges(), 0)
  assert.equal(h.spent(), 0)
})

test('budget refusals release new reservations and preserve uncertain submissions', async t => {
  const blocked = await harness(t, { quote: 2, budgetDenied: true })
  assert.equal((await blocked.run(search)).code, 8)
  assert.equal(blocked.charges(), 0)
  assert.equal(blocked.spent(), 0)
  assert.equal(blocked.localSpend(), 4)
  const throttled = await harness(t, { quote: 2, throttled: true })
  assert.equal((await throttled.run(search)).code, 5)
  assert.equal(throttled.spent(), 20)
  const lost = await harness(t, { uncertain: true, budgetDenied: true, recoveryError: 404 })
  assert.equal((await lost.run(search)).code, 5)
  assert.equal((await lost.run(search)).code, 8)
  assert.equal(lost.spent(), 10)
  assert.equal(lost.charges(), 1)
})

test('a local budget stop returns collected rows without charging for the next page', async t => {
  const h = await harness(t, { pages: [['a'], ['b']], localLimit: 1 })
  const result = await h.run(fill)
  assert.equal(result.json.data.fill.stopReason, 'budget')
  assert.equal(result.json.data.total, 1)
  assert.equal(h.spent(), 10)
  assert.equal(h.charges(), 1)
})

test('project continuations skip the entire stored source before counting a target, including on replay', async t => {
  const h = await harness(t, { pages: [['a', 'b', 'c'], ['c', 'b', 'a', 'new']] })
  await h.run([...search, '--project-id', 'p-a'])
  const next = ['search-next', '--task-id', 'task-1', '--target', '1', '--idempotency-key', 'project-next']
  const first = await h.run(next)
  assert.equal(first.code, 0, JSON.stringify(first.json))
  assert.deepEqual(first.json.data.data, [{ kolId: 'new' }])
  assert.deepEqual(h.requests[3].query, { projectId: 'p-a', offset: '2', limit: '100' })
  assert.equal(h.requests[4].body.projectId, 'p-a')
  const replay = await h.run(next)
  assert.deepEqual(replay.json.data, first.json.data)
  assert.equal(h.charges(), 2)
})

test('old deployments cannot accept paid project rounds by accident', async t => {
  const h = await harness(t, { oldProjectApi: true })
  const rejected = await h.run([...search, '--project-id', 'p-a'])
  assert.equal(rejected.code, 6)
  assert.match(rejected.json.error.message, /project-bound search rounds/)
  assert.equal(h.requests.length, 1)
  assert.equal(h.spent(), 0)
  assert.equal(h.charges(), 0)
  assert.equal((await h.run(search)).code, 0)
})

test('empty content lists suppress parser inference without accepting gaps or unknown codes', async t => {
  const h = await harness(t)
  const result = await h.run([...search, '--mode', 'beta', '--tones', '', '--scene-tags', '', '--format-tags', ''])
  assert.equal(result.code, 0, JSON.stringify(result.json))
  for (const { body } of h.requests) {
    for (const field of ['tone', 'sceneTags', 'formatTags']) assert.deepEqual(body[field], [])
  }
  for (const [flag, value] of [['--tone', ''], ['--tones', 'cute,'], ['--skin-colors', ''], ['--format-tags', ',vlog']])
    assert.equal((await h.run(['parse-v2', '--platform', 'TIKTOK', '--sentence', 'demo', flag, value])).code, 6)
  assert.equal(h.requests.length, 2)
})

test('a 3952 on a paid request clears the expired budget before classifying a missing project', async t => {
  for (const extra of [[], ['--project-id', 'p-a']]) {
    const h = await harness(t, { budgetMissing: true })
    const result = await h.run([...search, ...extra])
    assert.equal(result.code, 8)
    assert.match(result.json.error.message, /Budget expired/)
    assert.equal(h.budget(), null)
    assert.equal(h.spent(), 0)
    assert.equal(h.charges(), 0)
  }
})

test('a server budget refusal on /next delivers collected rows and resumes from the root', async t => {
  const options = { pages: [['a', 'b', 'c'], ['d']], quote: 2, net: 2, denyContinuation: true }
  const h = await harness(t, options)
  const partial = await h.run([...fill, '--project-id', 'p-a'])
  assert.equal(partial.code, 0, JSON.stringify(partial.json))
  assert.deepEqual(partial.json.data.data.map(r => r.kolId), ['a', 'b', 'c'])
  assert.equal(partial.json.data.taskId, 'task-1')
  assert.equal(partial.json.data.fill.stopReason, 'budget')
  assert.equal(partial.json.data.fill.shortfall, 1)
  assert.equal(partial.json.data.fill.batches, 1)
  assert.equal(h.budget().remainingPoints, 1)
  assert.equal(h.spent(), 20)
  assert.equal(h.charges(), 1)
  options.denyContinuation = false
  h.setBudget({ ...h.budget(), maxPoints: 7, remainingPoints: 3 })
  const replay = await h.run(partial.json.data.resume.split(' '))
  assert.equal(replay.code, 0)
  assert.equal(replay.json.data.fill.shortfall, 0)
  assert.equal(h.spent(), 40)
  assert.equal(h.charges(), 2)
})

test('recovery reads an already charged task before the budget guard, with or without response headers', async t => {
  for (const partial of [true, false]) {
    for (const local of [true, false]) {
      const h = await harness(t, {
        partial, uncertain: !partial, localLimit: local ? 2 : undefined,
        budgetHeaders: !local, quote: 2, net: 2, rows: [{ kolId: 'one' }],
      })
      const first = await h.run([...search, '--has-contact', '--project-id', 'p-a'])
      assert.equal(first.code, 5)
      assert.equal(h.localSpend(), partial ? 2 : 0)
      const resume = ['search-v2', '--idempotency-key', 'request-001']
      for (let i = 0; i < 2; i++) {
        const hit = await h.run(resume)
        assert.equal(hit.code, 0, JSON.stringify(hit.json))
        assert.equal(hit.json.data.taskId, 'task-1')
        assert.deepEqual(hit.json.data.data, [{ kolId: 'one' }])
        assert.equal(h.spent(), 20)
        assert.equal(h.localSpend(), 2)
        assert.equal(h.budget().remainingPoints, 0)
      }
      assert.equal(h.requests[2].path, '/external/v2/intelligent-search/recover')
      assert.deepEqual(h.requests[2].body, { request: h.requests[1].body })
      assert.equal(h.requests[3].method, 'GET')
      assert.equal((await h.run([...search, '--idempotency-key', 'new-request', '--confirm-spend'])).code, 8)
      assert.equal(h.charges(), 1)
      if (local) assert.equal((await h.run(['budget-status'])).json.data.searchCharges, undefined)
    }
  }
})

test('local fallback reconciles a finalized refund after recovery', async t => {
  const h = await harness(t, { partial: true, localLimit: 1, net: 0 })
  assert.equal((await h.run(search)).code, 5)
  assert.equal(h.localSpend(), 1)
  const replay = await h.run(search)
  assert.equal(replay.code, 0)
  assert.equal(h.localSpend(), 0)
  assert.equal(h.spent(), 0)
  assert.equal(h.charges(), 1)
})

test('recovery replays the identical body only after a miss and with enough remaining budget', async t => {
  const h = await harness(t, { dropBeforeCreation: true, localLimit: 1 })
  assert.equal((await h.run([...search, '--project-id', 'p-a'])).code, 5)
  assert.equal(h.charges(), 0)
  assert.equal((await h.run(['search-v2', '--idempotency-key', 'request-001'])).code, 0)
  assert.equal(h.requests[2].path, '/external/v2/intelligent-search/recover')
  assert.deepEqual(h.requests[3].body, h.requests[1].body)
  assert.equal(h.charges(), 1)
  assert.equal(h.localSpend(), 1)
  const blocked = await harness(t, { partial: true, localLimit: 1, recoveryError: 404 })
  assert.equal((await blocked.run(search)).code, 5)
  assert.equal((await blocked.run(search)).code, 8)
  assert.equal(blocked.requests.length, 3)
  assert.equal(blocked.charges(), 1)
})

test('mismatched or failed recovery never triggers a paid replay or reveals a different task', async t => {
  for (const [options, code] of [
    [{ recoveryError: 409 }, 6], [{ recoveryError: 503 }, 5],
    [{ recoverOverride: { sourceTaskId: 'other' } }, 5],
    [{ recoverOverride: { searchRoundId: 'another-round' } }, 5],
    [{ recoverOverride: { effectiveParameters: { projectId: 'other' } } }, 6],
    [{ recoverOverride: { taskId: '' } }, 5],
  ]) {
    const h = await harness(t, { uncertain: true, ...options })
    const command = [...search, '--project-id', 'p-a']
    assert.equal((await h.run(command)).code, 5)
    const result = await h.run(command)
    assert.equal(result.code, code, JSON.stringify(result.json))
    assert.equal(result.json.data, undefined)
    assert.equal(h.requests.length, 3)
    assert.equal(h.charges(), 1)
    assert.equal(h.spent(), 10)
  }
})

test('recovery leaves a replacement budget untouched and works after closing the original one', async t => {
  for (const replace of [true, false]) {
    const h = await harness(t, { uncertain: true, localLimit: 1 })
    assert.equal((await h.run(search)).code, 5)
    if (replace) h.setBudget({ ...h.budget(), budgetId: 'local_new' })
    else assert.equal((await h.run(['budget-close'])).code, 0)
    const before = h.budget()
    assert.equal((await h.run(search)).code, 0)
    assert.deepEqual(h.budget(), before)
    assert.equal(h.charges(), 1)
    assert.equal(h.spent(), 10)
  }
})

test('recovering a standalone continuation preserves its source, project and omitted batch count', async t => {
  const h = await harness(t, { loseChild: true, localLimit: 2 })
  assert.equal((await h.run([...search, '--project-id', 'project-a'])).code, 0)
  const args = ['search-next', '--task-id', 'task-1', '--idempotency-key', 'continue-lost']
  assert.equal((await h.run(args)).code, 5)
  const replay = await h.run(args)
  assert.equal(replay.code, 0, JSON.stringify(replay.json))
  assert.equal(replay.json.data.taskId, 'task-2')
  assert.deepEqual(h.requests.at(-1).body, {
    sourceTaskId: 'task-1',
    request: { idempotencyKey: 'continue-lost', projectId: 'project-a' },
  })
  assert.equal(h.charges(), 2)
  assert.equal(h.localSpend(), 2)
})

test('an uncertain search holds the local budget across keys, top-ups and a final refund', async t => {
  const h = await harness(t, { uncertain: true, localLimit: 2, quote: 2, net: 1 })
  assert.equal((await h.run(search)).code, 5)
  const status = (await h.run(['budget-status'])).json.data
  assert.equal(status.spentPoints, 0)
  assert.equal(status.reservedPoints, 2)
  assert.equal(status.remainingPoints, 0)
  assert.equal(status.searchReservations, undefined)
  const second = [...search, '--idempotency-key', 'second-request', '--confirm-spend']
  assert.equal((await h.run(second)).code, 8)
  const topup = (await h.run(['budget-topup', '--points', '1'])).json.data
  assert.equal(topup.remainingPoints, 1)
  assert.equal(topup.searchReservations, undefined)
  assert.equal((await h.run(second)).code, 8)
  assert.equal(h.charges(), 1)
  assert.equal((await h.run(search)).code, 0)
  assert.equal(h.budget().reservedPoints, 0)
  assert.equal(h.budget().remainingPoints, 2)
  assert.equal(h.localSpend(), 1)
  assert.equal((await h.run(second)).code, 0)
  assert.equal(h.charges(), 2)
  assert.equal(h.localSpend(), 2)
})

test('concurrent processes cannot spend the same last local point', { timeout: 12000 }, async t => {
  let started, release
  const waiting = new Promise(resolve => { started = resolve })
  const ready = new Promise(resolve => { release = resolve })
  const h = await harness(t, {
    localLimit: 1,
    beforePaid: async body => {
      if (body.idempotencyKey === 'request-001') { started(); await ready }
    },
  })
  const first = h.run(search)
  try {
    await waiting
    assert.equal(h.budget().reservedPoints, 1)
    const overlap = await h.run([...search, '--idempotency-key', 'overlap-key'])
    assert.equal(overlap.code, 8)
    assert.equal((await h.run(search)).code, 5)
    assert.equal(h.requests.filter(r => r.path === '/external/v2/intelligent-search').length, 1)
  } finally { release() }
  assert.equal((await first).code, 0)
  assert.equal(h.charges(), 1)
  assert.equal(h.localSpend(), 1)
  assert.equal(h.budget().reservedPoints, 0)
})

test('a definitive rejection releases the hold and permits a new request', async t => {
  const options = { localLimit: 1, projectMissing: true }
  const h = await harness(t, options)
  assert.equal((await h.run([...search, '--project-id', 'p-a'])).code, 6)
  assert.equal(h.budget().reservedPoints, 0)
  assert.equal(h.budget().remainingPoints, 1)
  assert.equal(h.spent(), 0)
  options.projectMissing = false
  assert.equal((await h.run([...search, '--project-id', 'p-a'])).code, 0)
  assert.equal(h.requests.some(r => r.path.endsWith('/recover')), false)
  assert.equal(h.localSpend(), 1)
})

test('an in-flight response or a recovery miss never charges a replacement budget', async t => {
  for (const mode of ['local', 'server', 'missing', 'expired']) {
    let h, replacement
    h = await harness(t, {
      localLimit: mode === 'server' ? undefined : 1,
      uncertain: mode === 'missing', recoveryError: 404, budgetMissing: mode === 'expired',
      beforePaid: async () => {
        replacement = { ...h.budget(), mode: 'local', budgetId: 'local_other',
          spentPoints: 0, reservedPoints: 0, remainingPoints: 1, searchReservations: {} }
        h.setBudget(replacement)
      },
    })
    const first = await h.run(search)
    assert.equal(first.code, mode === 'expired' ? 8 : mode === 'missing' ? 5 : 0)
    if (mode === 'missing') assert.equal((await h.run(search)).code, 8)
    assert.deepEqual(h.budget(), replacement)
    assert.equal(h.requests.filter(r => r.path === '/external/v2/intelligent-search').length, 1)
  }
})

test('old journals without a submission flag recover both paid requests for free at zero balance', async t => {
  for (const continuation of [false, true]) {
    const h = await harness(t, { partial: !continuation, budgetHeaders: !continuation, loseChild: continuation })
    const command = continuation
      ? ['search-next', '--task-id', 'task-1', '--project-id', 'p-a', '--idempotency-key', 'legacy-next']
      : search
    if (continuation) assert.equal((await h.run([...search, '--project-id', 'p-a'])).code, 0)
    assert.equal((await h.run(command)).code, 5)
    h.editJournal(continuation ? 'legacy-next' : 'request-001', entry => {
      delete entry.pendingSubmission
      delete entry.submissionPid
      delete entry.localBudgetId
      delete entry.requestBudgetId
    })
    h.setBudget({ ...h.budget(), status: 'EXHAUSTED', remainingPoints: 0 })
    const retry = await h.run(command)
    assert.equal(retry.code, 0, JSON.stringify(retry.json))
    assert.equal(retry.json.data.taskId, continuation ? 'task-2' : 'task-1')
    assert.equal(h.requests.at(-1).path, '/external/v2/intelligent-search/recover')
    assert.equal(h.charges(), continuation ? 2 : 1)
  }
})

test('a saved project continuation from an older version reconstructs the paged source once', async t => {
  for (const pending of [true, false]) {
    const h = await harness(t, { pages: [['a', 'b', 'c'], ['a', 'c', 'b', 'new']], loseChild: pending })
    assert.equal((await h.run([...search, '--project-id', 'p-a'])).code, 0)
    const next = ['search-next', '--task-id', 'task-1', '--project-id', 'p-a', '--target', '1', '--idempotency-key', 'legacy-next']
    assert.equal((await h.run([...next, '--no-wait'])).code, pending ? 5 : 0)
    h.editJournal('legacy-next', entry => {
      delete entry.fill.sourceKolIds
      delete entry.pendingSubmission
      delete entry.submissionPid
    })
    h.requests.length = 0
    const result = await h.run(next)
    assert.equal(result.code, 0, JSON.stringify(result.json))
    assert.deepEqual(result.json.data.data, [{ kolId: 'new' }])
    assert.deepEqual(h.requests[1].query, { projectId: 'p-a', offset: '2', limit: '100' })
    assert.equal(h.requests[2].path.endsWith('/recover'), pending)
    assert.equal((await h.run(next)).code, 0)
    assert.equal(h.requests.filter(r => r.path.endsWith('/task-1')).length, 2)
    assert.equal(h.charges(), 2)
  }
})

test('paid failed legacy pages count toward a target without replacing the failed search', async t => {
  const h = await harness(t, { pages: [['old'], ['a', 'b', 'b', 'c'], ['unexpected']] })
  await h.run(search)
  delete h.tasks.get('task-1').searchRoundId
  const next = ['search-next', '--task-id', 'task-1', '--idempotency-key', 'legacy-paid',
    '--target', '4', '--max-batches', '2']
  assert.equal((await h.run([...next, '--no-wait'])).code, 0)
  const task = h.tasks.get('task-2')
  task.status = 'FAILED'
  assert.equal((await h.run(['task', '--task-id', task.taskId])).json.data.resultsReady, true)
  assert.equal((await h.run(['search-export', '--task-id', task.taskId, '--output', h.output])).code, 0)
  assert.deepEqual(readFileSync(h.output), h.workbook)
  for (const run of [next, next]) {
    const result = await h.run(run)
    assert.equal(result.code, 0, JSON.stringify(result.json))
    assert.deepEqual(result.json.data.data.map(row => row.kolId), ['a', 'b', 'c'])
    assert.equal(result.json.data.fill.stopReason, 'failed')
    assert.equal(result.json.data.fill.shortfall, 1)
    assert.equal(result.json.data.fill.tasks[0].received, 3)
  }
  task.resultsReady = false
  assert.deepEqual((await h.run(next)).json.data.data, [])
  assert.equal(h.charges(), 2)
})

test('a legacy continuation without a round excludes every source page before charging', async t => {
  const h = await harness(t, { pages: [['a','b','c'], ['c','a','new']] })
  await h.run(search)
  delete h.tasks.get('task-1').searchRoundId
  const next = ['search-next', '--task-id', 'task-1', '--target', '1', '--idempotency-key', 'legacy-source']
  const result = await h.run(next)
  assert.deepEqual(result.json.data.data, [{ kolId: 'new' }])
  for (const ids of [undefined, []]) {
    h.editJournal('legacy-source', entry => {
      entry.fill.sourceKolIds = ids
      delete entry.fill.sourceSaved
    })
    assert.deepEqual((await h.run(next)).json.data.data, [{ kolId: 'new' }])
  }
  assert.equal(h.charges(), 2)
})

test('a wrong source task ID cannot authorize a continuation or reconcile its budget', async t => {
  const h = await harness(t, { localLimit: 2 })
  await h.run(search)
  Object.assign(h.tasks.get('task-1'), { taskId: 'different', settlement: { pending: false, net: 0 } })
  assert.equal((await h.run(['task', '--task-id', 'task-1'])).code, 5)
  assert.equal(h.localSpend(), 1)
  assert.equal((await h.run(['search-next', '--task-id', 'task-1'])).code, 5)
  assert.equal(h.charges(), 1)
})

test('a server recovery miss cannot silently spend a replacement budget', async t => {
  for (const mode of ['server', 'local']) {
    const h = await harness(t, { dropBeforeCreation: true })
    assert.equal((await h.run(search)).code, 5)
    const replacement = { ...h.budget(), budgetId: 'new-budget', mode }
    h.setBudget(replacement)
    assert.equal((await h.run(search)).code, 8)
    assert.equal(h.requests.at(-1).path, '/external/v2/intelligent-search/recover')
    assert.equal(h.charges(), 0)
    assert.deepEqual(h.budget(), replacement)
  }
})

test('a delayed recovery acknowledgement never overrides a final refund in another process', async t => {
  let started, release, blocked = false
  const waiting = new Promise(resolve => { started = resolve })
  const ready = new Promise(resolve => { release = resolve })
  const h = await harness(t, {
    uncertain: true, localLimit: 1, net: 0,
    beforeRecover: async task => {
      if (blocked) return
      blocked = true
      task.settlement = { pending: true, net: 1 }
      started()
      await ready
    },
  })
  assert.equal((await h.run(search)).code, 5)
  const first = h.run(search)
  try {
    await waiting
    assert.equal((await h.run(search)).code, 0)
    assert.equal(h.localSpend(), 0)
  } finally { release() }
  assert.equal((await first).code, 0)
  assert.equal(h.localSpend(), 0)
  assert.equal(h.budget().remainingPoints, 1)
  assert.equal(h.spent(), 0)
  assert.equal(h.charges(), 1)
})

test('a slow migration does not overwrite a concurrently recovered continuation', async t => {
  let started, release, blocked = false
  const waiting = new Promise(resolve => { started = resolve })
  const ready = new Promise(resolve => { release = resolve })
  const options = { pages: [['a'], ['a','new']], loseChild: true }
  const h = await harness(t, options)
  assert.equal((await h.run([...search, '--project-id', 'p-a'])).code, 0)
  const next = ['search-next', '--task-id', 'task-1', '--target', '1', '--idempotency-key', 'slow-upgrade']
  assert.equal((await h.run(next)).code, 5)
  h.editJournal('slow-upgrade', entry => { delete entry.fill.sourceKolIds })
  options.beforeRead = async task => {
    if (blocked || task.taskId !== 'task-1') return
    blocked = true
    started()
    await ready
  }
  const first = h.run(next)
  try {
    await waiting
    assert.equal((await h.run(next)).code, 0)
  } finally { release() }
  const result = await first
  assert.equal(result.code, 0, JSON.stringify(result.json))
  assert.deepEqual(result.json.data.data, [{ kolId: 'new' }])
  assert.equal(h.requests.filter(r => r.path.endsWith('/recover')).length, 1)
  assert.equal(h.charges(), 2)
})

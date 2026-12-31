import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const entry =
  process.env.EASYKOL_TEST_ENTRY || fileURLToPath(new URL('../dist/index.js', import.meta.url))
const budgetId = 'bgt_core_' + 'a'.repeat(32)
const discovery = {
  platform: 'YOUTUBE',
  queries: ['coffee review', 'home barista'],
  modes: ['keyword', 'tag'],
  filters: { regions: ['US'], minFollowers: 20000, minMedianViews: 5000 },
  targetCount: 3,
}

test('core commands share one JSON-RPC contract, never inherit or mutate an unrelated legacy budget', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'easykol-core-'))
  const seen = []
  let failure
  let reply
  const server = createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    const rpc = JSON.parse(body)
    seen.push({ url: req.url, method: req.method, headers: req.headers, rpc })
    if (failure === 'events' || failure === 'missing-event') {
      res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8' })
      res.write(
        ': heartbeat\r\n\r\nevent: message\r\ndata: {"jsonrpc":"2.0","method":"notifications/progress"}\r\n\r\n',
      )
      res.write('event: ping\ndata: ok\n\nevent: endpoint\ndata: /mcp?q=1\n\n')
      res.write('data: not-json\n\n')
      const stray = JSON.stringify({ jsonrpc: '2.0', id: rpc.id, result: {} })
      res.write('event: ping\ndata: ' + stray + '\n\nevent: ping\n\n')
      res.write('data: {"jsonrpc":"2.0","id":"other","result":{}}\n\n')
      if (failure === 'missing-event') return res.end()
      res.write('data: {"jsonrpc":"2.0",\r')
      const last = Buffer.from(
        '\ndata: "id":"' +
          rpc.id +
          '","result":{"structuredContent":{"data":{"taskId":"任务回执"}}}}\r\n\r\n',
      )
      const split = last.indexOf('任') + 1
      res.write(last.subarray(0, split))
      setImmediate(() => res.write(last.subarray(split)))
      // A correct client returns the matching receipt without waiting for a close.
      const timer = setTimeout(() => res.destroy(), 2000)
      res.on('close', () => clearTimeout(timer))
      return
    }
    if (typeof failure === 'number') {
      res.writeHead(failure, { 'content-type': 'application/json' })
      return res.end(JSON.stringify(reply))
    }
    if (failure === 'rpc') {
      return res.end(JSON.stringify({ jsonrpc: '2.0', id: rpc.id, error: reply }))
    }
    if (failure === 'version-header') res.setHeader('x-easykol-latest-skill-version', '1.0.0')
    if (reply) return res.end(JSON.stringify({ jsonrpc: '2.0', id: rpc.id, result: reply }))
    if (failure === 'upgrade') return res.writeHead(426).end('untrusted-update-command')
    if (failure === 'redirect') return res.writeHead(307, { location: '/other' }).end()
    if (failure === 'broken') return res.end('not json')
    if (failure === 'profiles') {
      const items = [
        {
          url: 'https://example.com/test',
          isError: true,
          result: {
            statusCode: 3954,
            error: 'EXTERNAL_BUDGET_EXCEEDED',
            message: 'Limit reached',
          },
        },
      ]
      return res.end(
        JSON.stringify({
          jsonrpc: '2.0',
          id: rpc.id,
          result: {
            isError: true,
            structuredContent: {
              statusCode: 200,
              data: { requestedCount: 1, uniqueCount: 1, successCount: 0, items },
            },
          },
        }),
      )
    }
    const data = { statusCode: 200, data: { ...rpc.params.arguments, taskId: 'one' } }
    const result =
      failure === 'exhausted'
        ? {
            isError: true,
            structuredContent: {
              statusCode: 3954,
              error: 'EXTERNAL_BUDGET_EXCEEDED',
              message: 'Limit reached',
            },
          }
        : { structuredContent: data }
    res.end(JSON.stringify({ jsonrpc: '2.0', id: rpc.id, result }))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve))
    rmSync(dir, { recursive: true, force: true })
  })
  const apiBase = 'http://127.0.0.1:' + server.address().port
  const state = JSON.stringify({
    budgetId: 'bgt_unrelated',
    status: 'ACTIVE',
    mode: 'server',
    remainingPoints: 999,
  })
  writeFileSync(
    join(dir, 'config.json'),
    JSON.stringify({ apiBase, apiKey: 'fixture', email: 'user@example.com' }),
  )
  writeFileSync(join(dir, 'active-budget.json'), state)
  async function run(args, code = 0, stdin = '') {
    const child = spawn(process.execPath, [entry, ...args], {
      env: { ...process.env, EASYKOL_API_BASE: apiBase, EASYKOL_CONFIG_DIR: dir },
    })
    let stdout = '',
      stderr = ''
    child.stdout.on('data', (chunk) => (stdout += chunk))
    child.stderr.on('data', (chunk) => (stderr += chunk))
    child.stdin.end(stdin)
    const actual = await new Promise((resolve) => child.on('close', resolve))
    assert.equal(actual, code, stdout + stderr)
    return JSON.parse(stdout)
  }
  await run([
    'creator-explore',
    '--platform',
    'youtube',
    '--queries-json',
    JSON.stringify(discovery.queries),
    '--filters-json',
    JSON.stringify(discovery.filters),
  ])
  assert.deepEqual(seen.at(-1).rpc.params, {
    name: 'discover_creators',
    arguments: {
      action: 'explore',
      platform: 'YOUTUBE',
      queries: discovery.queries,
      filters: discovery.filters,
      searchMode: 'keyword',
    },
  })
  const plan = { brief: 'US coffee reviewers', maxPoints: 3, discovery }
  await run(['creator-plan', '--input-stdin'], 0, JSON.stringify(plan))
  assert.deepEqual(seen.at(-1).rpc.params, {
    name: 'account',
    arguments: { action: 'request_budget', ...plan },
  })
  await run(['creator-budget', '--budget-id', budgetId])
  assert.deepEqual(seen.at(-1).rpc.params.arguments, { action: 'budget', budgetId })
  const search = ['creator-search', '--budget-id', budgetId, '--query-index', '0', '--mode', 'tag']
  const submitted = await run(search)
  assert.equal(submitted.data.taskId, 'one')
  assert.deepEqual(seen.at(-1).rpc.params.arguments, {
    action: 'search',
    budgetId,
    queryIndex: 0,
    searchMode: 'tag',
  })
  await run([
    'creator-page',
    '--task-id',
    'one',
    '--offset',
    '3',
    '--limit',
    '2',
    '--wait-ms',
    '15000',
  ])
  assert.deepEqual(seen.at(-1).rpc.params.arguments, {
    action: 'page',
    taskId: 'one',
    offset: 3,
    limit: 2,
    waitMs: 15000,
  })
  const args = { action: 'profiles', budgetId, params: { urls: ['https://example.com/test'] } }
  await run(['creator-tools', '--tool', 'inspect_creators', '--input-json', JSON.stringify(args)])
  assert.deepEqual(seen.at(-1).rpc.params, { name: 'inspect_creators', arguments: args })
  for (const { url, method, headers, rpc } of seen) {
    assert.equal(url, '/mcp/core')
    assert.equal(method, 'POST')
    assert.equal(rpc.jsonrpc, '2.0')
    assert.equal(rpc.method, 'tools/call')
    assert.equal(headers.accept, 'application/json, text/event-stream')
    assert.equal(headers['ek-api-key'], 'fixture')
    assert.equal(headers['ek-api-email'], 'user@example.com')
    assert.equal(headers['x-easykol-budget-id'], undefined)
  }
  const leads = ['Instagram @littlekitty', 'YouTube @prettychannel', 'https://youtu.be/abcdefghijk']
  await run(['inspect-creators', '--targets', leads.join(', '), '--budget-id', budgetId])
  assert.deepEqual(seen.at(-1).rpc.params, {
    name: 'inspect_creators',
    arguments: { action: 'profiles', budgetId, params: { urls: leads } },
  })
  const short = [
    'creator-explore',
    '--platform',
    'youtube',
    '--queries',
    'coffee,barista',
    '--filters-json',
    '{"minFollowers":5000}',
  ]
  const native = await run(short)
  assert.deepEqual(native.data.queries, ['coffee', 'barista'])
  const start = seen.length
  failure = 'rpc'
  reply = { code: -32602, message: 'Unknown tool: discover_creators' }
  const legacy = await run(short)
  assert.equal(legacy.data.degraded, true)
  assert.deepEqual(legacy.data.filters, { minFollowers: 5000 })
  assert.deepEqual(legacy.data.directions[1], { query: 'barista', status: 'unknown', count: null })
  assert.match(legacy.data.hint, /parse-v2/)
  reply = { code: -32602, message: 'Invalid parameters' }
  await run(short, 6)
  failure = 404
  reply = undefined
  assert.equal((await run(short)).data.degraded, true)
  assert.equal(seen.length, start + 3)
  failure = 'profiles'
  const failedBatch = await run(
    ['creator-tools', '--tool', 'inspect_creators', '--input-json', JSON.stringify(args)],
    8,
  )
  assert.equal(failedBatch.status, 'error')
  assert.equal(failedBatch.data.successCount, 0)
  assert.equal(failedBatch.data.items[0].result.error, 'EXTERNAL_BUDGET_EXCEEDED')
  const count = seen.length
  for (const invalid of [
    [
      'creator-explore',
      '--platform',
      'youtube',
      '--queries',
      'coffee',
      '--queries-json',
      '["tea"]',
    ],
    ['inspect-creators', '--targets', '@kitty', '--platform', 'instagram'],
    ['creator-tools', '--tool', 'outreach', '--input-json', '{"action":" send ","params":{}}'],
    ['creator-tools', '--tool', 'start_budget', '--input-json', '{}'],
    ['creator-plan', '--input-json', '{"action":"close"}'],
    ['creator-page', '--task-id', 'one', '--wait-ms', '20001'],
    ['creator-tools', '--tool', 'account', '--input-json', '[]'],
    ['creator-tools', '--tool', 'account', '--input-json', '{}', '--input-stdin'],
    [
      'creator-tools',
      '--tool',
      'outreach',
      '--input-json',
      '{"action":"send","params":{"confirmSend":"true"}}',
    ],
    ['creator-search', '--budget-id', 'bgt_other', '--query-index', '0', '--mode', 'keyword'],
    ['creator-search', '--budget-id', budgetId, '--query-index', '1.3', '--mode', 'keyword'],
  ])
    await run(invalid, 6)
  assert.equal(seen.length, count)
  failure = 'exhausted'
  const exhausted = await run(search, 8)
  assert.doesNotMatch(JSON.stringify(exhausted), /budget-topup|budget-start/)
  for (failure of ['redirect', 'broken']) {
    const failed = await run(
      [
        'creator-tools',
        '--tool',
        'outreach',
        '--input-json',
        '{"action":"send","params":{"confirmSend":true}}',
      ],
      5,
    )
    assert.match(JSON.stringify(failed), /do not retry/i)
  }
  assert.equal(seen.length, count + 3)
  failure = 'events'
  assert.equal((await run(search)).data.taskId, '任务回执')
  failure = 'missing-event'
  await run(search, 5)
  failure = 'rpc'
  for (const code of [-32601, -32602, -32603, -32000]) {
    reply = { code, message: 'untrusted-server-message' }
    const response = await run(search, [-32601, -32602].includes(code) ? 6 : 5)
    assert.match(response.error.message, new RegExp(String(code)))
    assert.doesNotMatch(response.error.message, /untrusted-server-message/)
  }
  failure = undefined
  reply = {
    isError: true,
    content: [{ type: 'text', text: '{"statusCode":3954,"message":"limit"}' }],
  }
  await run(search, 8)
  reply = {
    isError: true,
    content: [{ type: 'text', text: '{"message":"Check the submitted fields."}' }],
  }
  assert.match((await run(search, 1)).error.message, /submitted fields/)
  reply = { content: [{ type: 'text', text: '{"data":{"taskId":"text-only"}}' }] }
  assert.equal((await run(search)).data.taskId, 'text-only')
  const balance = ['creator-tools', '--tool', 'account', '--input-json', '{"action":"balance"}']
  failure = 'version-header'
  reply = { structuredContent: { data: { remaining: 42 } } }
  const headerNotice = await run(balance)
  assert.equal(headerNotice.data.skillUpdate.latestVersion, '1.0.0')
  assert.match(headerNotice.action.hint, /npx skills update easykol -y/)
  failure = undefined
  for (const [statusCode, exit] of [
    [1400, 6],
    [1401, 2],
    [1403, 4],
    [1429, 7],
    [1913, 3],
    [503, 5],
  ]) {
    reply = { isError: true, structuredContent: { statusCode, message: 'tool error' } }
    assert.match((await run(search, exit)).error.message, /tool error/)
  }
  const untrusted = 'untrusted-update-command'
  const version = { latest: '1.0.0', min: '0.6.0', updateCommand: untrusted }
  reply = {
    structuredContent: {
      data: {
        remaining: 7,
        skillVersion: version,
        skillUpdate: untrusted,
        updateCommand: untrusted,
      },
    },
  }
  const notice = await run(balance)
  assert.equal(notice.data.remaining, 7)
  assert.equal(notice.data.skillUpdate.latestVersion, '1.0.0')
  assert.match(notice.action.hint, /npx skills update easykol -y/)
  assert.ok(!JSON.stringify(notice).includes(untrusted))
  version.latest = '9.9.9 ' + untrusted
  const malformed = await run(balance)
  assert.equal(malformed.action, undefined)
  assert.ok(!JSON.stringify(malformed).includes(untrusted))
  const oldVersion = {
    statusCode: 1426,
    error: 'VERSION_TOO_LOW',
    message: untrusted,
    data: version,
  }
  reply = { isError: true, structuredContent: oldVersion }
  const outdated = await run(search, 4)
  assert.ok(!JSON.stringify(outdated).includes(untrusted))
  assert.match(outdated.action.hint, /npx skills update easykol -y/)
  for (const [http, body, exit] of [
    [400, oldVersion, 4],
    [402, { statusCode: 3954 }, 8],
    [402, { message: untrusted }, 3],
    [403, { error: 'EXTERNAL_BUDGET_EXCEEDED' }, 8],
    [403, { code: 1913 }, 3],
    [401, { message: untrusted }, 2],
    [403, { message: untrusted }, 4],
    [429, { message: untrusted }, 7],
    [400, { jsonrpc: '2.0', id: null, error: { code: -32602, message: untrusted } }, 6],
    [500, { message: untrusted }, 5],
  ]) {
    failure = http
    reply = body
    const response = await run(search, exit)
    assert.ok(!JSON.stringify(response).includes(untrusted))
    if (body === oldVersion) assert.match(response.action.hint, /npx skills update easykol -y/)
    if (body.error?.code === -32602) assert.match(response.error.message, /-32602/)
  }
  failure = 'rpc'
  reply = { code: -32000, data: { code: 3954 } }
  await run(search, 8)
  failure = undefined
  reply = { isError: true, structuredContent: { code: 3954 } }
  await run(search, 8)
  reply = {
    isError: true,
    structuredContent: { message: ['minFollowers must be positive', null, 'invalid region', {}] },
  }
  const invalidParams = await run(search, 1)
  assert.match(invalidParams.error.message, /minFollowers must be positive.*invalid region/)
  assert.doesNotMatch(invalidParams.error.message, /null|object Object/)
  const failedItem = { url: args.params.urls[0], isError: true, result: oldVersion }
  reply = { isError: true, structuredContent: { data: { successCount: 0, items: [failedItem] } } }
  const profiles = [
    'creator-tools',
    '--tool',
    'inspect_creators',
    '--input-json',
    JSON.stringify(args),
  ]
  const outdatedBatch = await run(profiles, 4)
  assert.ok(!JSON.stringify(outdatedBatch).includes(untrusted))
  assert.equal(outdatedBatch.data.items[0].result.error, 'VERSION_TOO_LOW')
  reply = {
    structuredContent: { data: { successCount: 1, items: [failedItem, { result: { id: 'ok' } }] } },
  }
  const partial = await run(profiles)
  assert.ok(!JSON.stringify(partial).includes(untrusted))
  assert.equal(partial.data.items[1].result.id, 'ok')
  // A budget stop takes precedence over per-profile failures.
  const blockedItem = { ...failedItem, result: { statusCode: 403, code: 3954 } }
  reply = {
    isError: true,
    structuredContent: { data: { successCount: 0, items: [failedItem, blockedItem] } },
  }
  const blockedBatch = await run(profiles, 8)
  assert.equal(blockedBatch.data.items[1].result.code, 3954)
  assert.ok(!JSON.stringify(blockedBatch).includes(untrusted))
  reply = undefined
  failure = 'upgrade'
  const upgrade = await run(balance, 4)
  assert.match(upgrade.action.hint, /npx skills update easykol -y/)
  assert.ok(!JSON.stringify(upgrade).includes(untrusted))
  assert.equal(readFileSync(join(dir, 'active-budget.json'), 'utf8'), state)
})

test('skill routes, local guides and marketing exercises ship together', () => {
  const read = (path) => readFileSync(new URL('../../' + path, import.meta.url), 'utf8')
  const entry = read('skills/easykol/SKILL.md')
  const { evals } = JSON.parse(read('evals/easykol/evals.json'))
  assert.equal(new Set(evals.map((item) => item.id)).size, evals.length)
  for (const exercise of evals) {
    assert.ok(exercise.prompt.trim() && exercise.expected_output.trim())
    assert.ok(exercise.expectations.length > 0)
    for (const file of exercise.files) assert.ok(read(file))
  }
  const methods = [
    'creator-discovery',
    'creator-vetting',
    'competitor-research',
    'pricing-analysis',
    'outreach',
    'campaign-review',
  ]
  for (const method of methods) {
    assert.ok(entry.includes(method), method)
    assert.ok(read('skills/' + method + '/SKILL.md').includes('name: ' + method))
    assert.ok(read('skills/' + method + '/agents/openai.yaml').includes('$' + method))
    assert.ok(
      evals.some(({ category }) => category === method),
      method,
    )
  }
  for (const guide of ['core-tools', 'classic-workflows']) {
    const path = 'references/' + guide + '.md'
    assert.ok(entry.includes('](' + path + ')'))
    const text = read('skills/easykol/' + path)
    for (const [, link] of text.matchAll(/\]\(([^):#]+)(?:#[^)]*)?\)/g)) {
      assert.ok(read('skills/easykol/references/' + link))
    }
  }
})

test('plugin manifests advertise the core profile and document the opt-in full endpoint', () => {
  const read = (path) => readFileSync(new URL('../../' + path, import.meta.url), 'utf8')
  const config = JSON.parse(read('.mcp.json'))
  assert.deepEqual(config, JSON.parse(read('plugins/easykol/.mcp.json')))
  assert.deepEqual(Object.keys(config.mcpServers), ['easykol'])
  assert.equal(config.mcpServers.easykol.url, 'https://app.easykol.com/mcp/core')
  for (const path of [
    '.codex-plugin/plugin.json',
    '.cursor-plugin/plugin.json',
    '.claude-plugin/marketplace.json',
    'plugins/easykol/.claude-plugin/plugin.json',
  ]) {
    const manifest = JSON.parse(read(path))
    assert.match((manifest.metadata ?? manifest).description, /eight core MCP tools/i)
  }
  for (const path of ['README.md', 'README.zh-CN.md', 'skills/easykol/references/mcp-server.md']) {
    const guide = read(path)
    assert.ok(guide.includes('easykol-classic'))
    assert.ok(guide.includes('https://app.easykol.com/mcp'))
    assert.ok(guide.includes('tools/list'))
  }
})

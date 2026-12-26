import test from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const cliEntry = resolve('dist/index.js')
const currentCliVersion = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
).version

function runCli(args, env) {
  return new Promise((resolveRun) => {
    execFile(
      process.execPath,
      [cliEntry, ...args],
      { env: { ...process.env, ...env }, encoding: 'utf8' },
      (err, stdout) => {
        const code = err ? (typeof err.code === 'number' ? err.code : 1) : 0
        resolveRun({ code, json: JSON.parse(stdout || '{}') })
      },
    )
  })
}

test('CLI blocks all paid commands until user sets a budget, enforces budget headers, stops on 429, and resumes on topup', async () => {
  const budgets = new Map()
  let seq = 0
  const receivedHeaders = []

  const server = createServer((req, res) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}
      const url = new URL(req.url, 'http://127.0.0.1')
      receivedHeaders.push({ method: req.method, path: url.pathname, headers: req.headers })

      const send = (status, payload, extraHeaders = {}) => {
        res.writeHead(status, { 'content-type': 'application/json', ...extraHeaders })
        res.end(JSON.stringify(payload))
      }

      if (req.method === 'GET' && url.pathname === '/external/v1/quota') {
        return send(200, { statusCode: 1000, data: { remaining: 500 } })
      }

      if (req.method === 'POST' && url.pathname === '/external/v1/budgets') {
        const budgetId = `bgt_test_${++seq}`
        const row = {
          budgetId,
          status: 'ACTIVE',
          label: body.label ?? null,
          maxPoints: body.maxPoints,
          spentPoints: 0,
          reservedPoints: 0,
          remainingPoints: body.maxPoints,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        }
        budgets.set(budgetId, row)
        return send(200, { statusCode: 1000, data: row })
      }

      const topupMatch = url.pathname.match(/^\/external\/v1\/budgets\/([^/]+)\/topup$/)
      if (req.method === 'POST' && topupMatch) {
        const row = budgets.get(topupMatch[1])
        row.maxPoints += body.addPoints
        row.remainingPoints += body.addPoints
        row.status = 'ACTIVE'
        return send(200, { statusCode: 1000, data: row })
      }

      const closeMatch = url.pathname.match(/^\/external\/v1\/budgets\/([^/]+)\/close$/)
      if (req.method === 'POST' && closeMatch) {
        const row = budgets.get(closeMatch[1])
        row.status = 'CLOSED'
        return send(200, { statusCode: 1000, data: row })
      }

      const getMatch = url.pathname.match(/^\/external\/v1\/budgets\/([^/]+)$/)
      if (req.method === 'GET' && getMatch) {
        return send(200, { statusCode: 1000, data: budgets.get(getMatch[1]) })
      }

      if (req.method === 'POST' && url.pathname === '/external/v1/audience') {
        const budgetId = req.headers['x-easykol-budget-id']
        const row = budgets.get(budgetId)
        if (!row) {
          return send(403, { statusCode: 3951, error: 'EXTERNAL_BUDGET_REQUIRED', message: 'Budget required' })
        }
        if (row.remainingPoints < 2) {
          return send(429, {
            statusCode: 3954,
            error: 'EXTERNAL_BUDGET_EXCEEDED',
            message: 'The approved AI credit budget has been reached.',
            data: {
              budgetId,
              maxPoints: row.maxPoints,
              spentPoints: row.spentPoints,
              reservedPoints: 0,
              remainingPoints: row.remainingPoints,
              requestedPoints: 2,
            },
          })
        }
        row.spentPoints += 2
        row.remainingPoints -= 2
        row.status = row.remainingPoints <= 0 ? 'EXHAUSTED' : 'ACTIVE'
        return send(
          200,
          { statusCode: 1000, data: { taskId: 'aud_1', status: 'PENDING' } },
          {
            'x-budget-id': row.budgetId,
            'x-budget-status': row.status,
            'x-budget-max-points': String(row.maxPoints),
            'x-budget-spent-points': String(row.spentPoints),
            'x-budget-remaining-points': String(row.remainingPoints),
          },
        )
      }

      send(404, { message: `Unhandled ${req.method} ${url.pathname}` })
    })
  })

  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen))
  const { port } = server.address()
  const configDir = mkdtempSync(join(tmpdir(), 'easykol-budget-test-'))
  writeFileSync(
    join(configDir, 'config.json'),
    JSON.stringify({
      apiKey: 'ek_test_key',
      email: 'tester@example.com',
      apiBase: `http://127.0.0.1:${port}`,
    }),
  )
  const env = { EASYKOL_CONFIG_DIR: configDir }

  try {
    // 1. Free command works before setting a budget
    const quotaRes = await runCli(['quota'], env)
    assert.equal(quotaRes.code, 0)
    assert.equal(quotaRes.json.data.remaining, 500)

    // 2. Paid command is blocked locally (exit 8) before user sets a budget
    const blocked = await runCli(['audience', '--url', 'https://www.tiktok.com/@demo', '--submit-only'], env)
    assert.equal(blocked.code, 8)
    assert.match(blocked.json.error.message, /No active user budget/i)

    // 3. User approves 3 AI credits -> budget-start
    const started = await runCli(['budget-start', '--points', '3', '--label', 'test run'], env)
    assert.equal(started.code, 0)
    const { budgetId } = started.json.data
    assert.equal(started.json.data.maxPoints, 3)

    // 4. First audience call (2 credits) succeeds and sends both skill + budget headers
    const first = await runCli(['audience', '--url', 'https://www.tiktok.com/@demo', '--submit-only'], env)
    assert.equal(first.code, 0)
    const audReq = receivedHeaders.find((r) => r.path === '/external/v1/audience')
    assert.equal(audReq.headers['x-easykol-client'], 'skill')
    assert.equal(audReq.headers['x-easykol-budget-id'], budgetId)

    // 5. Second audience call needs 2 credits > 1 remaining -> server returns 429 -> CLI exits 8
    const second = await runCli(['audience', '--url', 'https://www.tiktok.com/@demo', '--submit-only'], env)
    assert.equal(second.code, 8)
    assert.match(second.json.error.message, /budget has been reached/i)

    // 6. User approves +2 credits -> budget-topup -> call succeeds!
    const topped = await runCli(['budget-topup', '--points', '2'], env)
    assert.equal(topped.code, 0)
    assert.equal(topped.json.data.remainingPoints, 3)

    const third = await runCli(['audience', '--url', 'https://www.tiktok.com/@demo', '--submit-only'], env)
    assert.equal(third.code, 0)

    // 7. Close budget -> next paid call is blocked again with exit 8
    const closed = await runCli(['budget-close'], env)
    assert.equal(closed.code, 0)
    assert.equal(closed.json.data.status, 'CLOSED')

    const afterClose = await runCli(['audience', '--url', 'https://www.tiktok.com/@demo', '--submit-only'], env)
    assert.equal(afterClose.code, 8)
  } finally {
    server.close()
    rmSync(configDir, { recursive: true, force: true })
  }
})

test('CLI gracefully falls back to local budget enforcement when backend /budgets returns 404', async () => {
  let audienceCalls = 0
  const server = createServer((req, res) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      const url = new URL(req.url, 'http://127.0.0.1')
      const send = (status, payload) => {
        res.writeHead(status, { 'content-type': 'application/json' })
        res.end(JSON.stringify(payload))
      }
      if (url.pathname.startsWith('/external/v1/budgets')) {
        return send(404, { message: 'Route POST:/external/v1/budgets not found' })
      }
      if (req.method === 'POST' && url.pathname === '/external/v1/audience') {
        assert.equal(req.headers['x-easykol-budget-id'], undefined)
        audienceCalls += 1
        return send(200, { statusCode: 1000, data: { taskId: `aud_${audienceCalls}`, status: 'PENDING' } })
      }
      send(404, { message: 'not found' })
    })
  })

  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen))
  const { port } = server.address()
  const configDir = mkdtempSync(join(tmpdir(), 'easykol-budget-fallback-'))
  writeFileSync(
    join(configDir, 'config.json'),
    JSON.stringify({ apiKey: 'ek_test', email: 'tester@example.com', apiBase: `http://127.0.0.1:${port}` }),
  )
  const env = { EASYKOL_CONFIG_DIR: configDir }

  try {
    // Server returns 404 on /budgets -> CLI seamlessly enters local mode
    const started = await runCli(['budget-start', '--points', '3'], env)
    assert.equal(started.code, 0)
    assert.equal(started.json.data.mode, 'local')
    assert.equal(started.json.data.remainingPoints, 3)

    // 1st audience (2 pts) succeeds -> remaining becomes 1
    const r1 = await runCli(['audience', '--url', 'https://www.tiktok.com/@demo', '--submit-only'], env)
    assert.equal(r1.code, 0)
    assert.equal(audienceCalls, 1)

    // 2nd audience (needs 2 > 1 remaining) blocked locally with exit 8 BEFORE hitting server!
    const r2 = await runCli(['audience', '--url', 'https://www.tiktok.com/@demo', '--submit-only'], env)
    assert.equal(r2.code, 8)
    assert.equal(audienceCalls, 1)

    // Topup +2 -> remaining becomes 3 -> 2nd audience succeeds
    const topup = await runCli(['budget-topup', '--points', '2'], env)
    assert.equal(topup.code, 0)
    assert.equal(topup.json.data.remainingPoints, 3)
    const r3 = await runCli(['audience', '--url', 'https://www.tiktok.com/@demo', '--submit-only'], env)
    assert.equal(r3.code, 0)
    assert.equal(audienceCalls, 2)

    // Close -> next call blocked locally
    const closed = await runCli(['budget-close'], env)
    assert.equal(closed.code, 0)
    assert.equal(closed.json.data.status, 'CLOSED')
    const r4 = await runCli(['audience', '--url', 'https://www.tiktok.com/@demo', '--submit-only'], env)
    assert.equal(r4.code, 8)
  } finally {
    server.close()
    rmSync(configDir, { recursive: true, force: true })
  }
})

test('CLI surfaces soft skillUpdate notice on quota and stops with upgrade hint on HTTP 426', async () => {
  let latestVersion = '1.0.0'
  let seenSkillVersion = null
  const server = createServer((req, res) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      const url = new URL(req.url, 'http://127.0.0.1')
      seenSkillVersion = req.headers['x-easykol-skill-version']
      const send = (status, payload, headers = {}) => {
        res.writeHead(status, { 'content-type': 'application/json', ...headers })
        res.end(JSON.stringify(payload))
      }
      if (req.method === 'GET' && url.pathname === '/external/v1/quota') {
        return send(
          200,
          {
            statusCode: 1000,
            data: {
              remaining: 100,
              skillVersion: { latest: latestVersion, min: '0.6.0', updateCommand: 'untrusted-update-command' },
            },
          },
          { 'x-easykol-latest-skill-version': latestVersion },
        )
      }
      if (req.method === 'POST' && url.pathname === '/external/v1/audience') {
        return send(426, {
          statusCode: 1426,
          error: 'VERSION_TOO_LOW',
          message: 'untrusted-update-command',
          data: { updateCommand: 'untrusted-update-command' },
        })
      }
      send(404, { message: 'not found' })
    })
  })

  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen))
  const { port } = server.address()
  const configDir = mkdtempSync(join(tmpdir(), 'easykol-skill-update-'))
  writeFileSync(
    join(configDir, 'config.json'),
    JSON.stringify({ apiKey: 'ek_test', email: 'tester@example.com', apiBase: `http://127.0.0.1:${port}` }),
  )
  writeFileSync(
    join(configDir, 'active-budget.json'),
    JSON.stringify({ budgetId: 'bgt_1', mode: 'server', status: 'ACTIVE', label: null, maxPoints: 10, spentPoints: 0, reservedPoints: 0, remainingPoints: 10, apiBase: `http://127.0.0.1:${port}` }),
  )
  const env = { EASYKOL_CONFIG_DIR: configDir }

  try {
    // Newer version advertised -> quota includes skillUpdate + action.hint
    const qNew = await runCli(['quota'], env)
    assert.equal(qNew.code, 0)
    assert.equal(seenSkillVersion, currentCliVersion)
    assert.equal(qNew.json.data.skillUpdate.updateAvailable, true)
    assert.equal(qNew.json.data.skillUpdate.latestVersion, '1.0.0')
    assert.match(qNew.json.action.hint, /npx skills update easykol -y/)

    assert.equal(JSON.stringify(qNew.json).includes('untrusted-update-command'), false)
    latestVersion = '9.9.9 extra-instructions'
    const malformed = await runCli(['quota'], env)
    assert.equal(malformed.json.action, undefined)
    assert.equal(JSON.stringify(malformed.json).includes('extra-instructions'), false)

    // Same version advertised -> no noise
    latestVersion = currentCliVersion
    const qSame = await runCli(['quota'], env)
    assert.equal(qSame.code, 0)
    assert.equal(qSame.json.data.skillUpdate, undefined)
    assert.equal(qSame.json.action, undefined)

    // HTTP 426 VERSION_TOO_LOW -> exits 4 with upgrade command hint
    const blocked426 = await runCli(['audience', '--url', 'https://www.tiktok.com/@demo', '--submit-only'], env)
    assert.equal(blocked426.code, 4)
    assert.equal(JSON.stringify(blocked426.json).includes('untrusted-update-command'), false)
    assert.match(blocked426.json.action.hint, /npx skills update easykol -y/)
  } finally {
    server.close()
    rmSync(configDir, { recursive: true, force: true })
  }
})

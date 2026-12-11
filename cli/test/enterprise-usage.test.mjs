import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'

test('enterprise usage analytics and daily-limit controls validate inputs, map params, and enforce confirmation', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'easykol-enterprise-usage-'))
  const requests = []
  let forceForbidden = false

  const server = createServer(async (req, res) => {
    let data = ''
    for await (const chunk of req) data += chunk
    requests.push([req.method, req.url, data ? JSON.parse(data) : null])
    res.setHeader('content-type', 'application/json')
    if (forceForbidden) {
      res.statusCode = 403
      return res.end(JSON.stringify({ message: 'Only enterprise administrators can access enterprise usage analytics.' }))
    }
    res.end(JSON.stringify({ data: { ok: true } }))
  })

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve))
    rmSync(folder, { recursive: true, force: true })
  })

  writeFileSync(join(folder, 'config.json'), JSON.stringify({ apiKey: 'fixture', email: 'admin@example.com' }))
  const entry = process.env.EASYKOL_TEST_ENTRY || fileURLToPath(new URL('../dist/index.js', import.meta.url))
  const execute = promisify(execFile)
  const run = (...args) =>
    execute(process.execPath, [entry, ...args], {
      env: {
        ...process.env,
        EASYKOL_CONFIG_DIR: folder,
        EASYKOL_API_BASE: `http://127.0.0.1:${server.address().port}`,
      },
    })

  // --- Client-side validation (exit code 6, zero network requests) ---
  await assert.rejects(run('enterprise-usage-summary', '--days', '0'), { code: 6 })
  await assert.rejects(run('enterprise-usage-summary', '--days', '91'), { code: 6 })
  await assert.rejects(run('enterprise-usage-summary', '--days', '7', '--from', '2026-01-01', '--to', '2026-01-07'), { code: 6 })
  await assert.rejects(run('enterprise-usage-summary', '--from', '2026-01-01'), { code: 6 })
  await assert.rejects(run('enterprise-usage-summary', '--from', '2026-02-30', '--to', '2026-03-01'), { code: 6 })
  await assert.rejects(run('enterprise-usage-summary', '--from', '2026-03-10', '--to', '2026-03-01'), { code: 6 })
  await assert.rejects(run('enterprise-usage-summary', '--from', '2026-01-01', '--to', '2026-04-02'), { code: 6 })
  await assert.rejects(run('enterprise-usage-summary', '--source', 'mobile'), { code: 6 })
  await assert.rejects(run('enterprise-usage-summary', '--limit', '51'), { code: 6 })

  await assert.rejects(run('enterprise-usage-events', '--min-credits', '-1'), { code: 6 })
  await assert.rejects(run('enterprise-usage-events', '--sort', 'oldest'), { code: 6 })
  await assert.rejects(run('enterprise-usage-events', '--page', '0'), { code: 6 })
  await assert.rejects(run('enterprise-usage-events', '--page-size', '101'), { code: 6 })

  await assert.rejects(run('enterprise-members', '--days', '91'), { code: 6 })
  await assert.rejects(run('enterprise-members', '--page', '0'), { code: 6 })
  await assert.rejects(run('enterprise-members', '--page-size', '101'), { code: 6 })

  // Confirmation guard & limit validation
  await assert.rejects(run('enterprise-member-limit-set', '--user-id', 'u1', '--daily-limit', '50'), { code: 6 })
  await assert.rejects(run('enterprise-member-limit-set', '--user-id', 'u1', '--use-team-default'), { code: 6 })
  await assert.rejects(run('enterprise-member-limit-set', '--daily-limit', '50', '--confirm-limit-change'), { code: 6 })
  await assert.rejects(run('enterprise-member-limit-set', '--user-id', 'u1', '--confirm-limit-change'), { code: 6 })
  await assert.rejects(
    run('enterprise-member-limit-set', '--user-id', 'u1', '--daily-limit', '50', '--use-team-default', '--confirm-limit-change'),
    { code: 6 },
  )
  await assert.rejects(run('enterprise-member-limit-set', '--user-id', 'u1', '--daily-limit', '-2', '--confirm-limit-change'), { code: 6 })
  await assert.rejects(run('enterprise-member-limit-set', '--user-id', 'u1', '--daily-limit', '12.34', '--confirm-limit-change'), { code: 6 })
  await assert.rejects(run('enterprise-member-limit-set', '--user-id', 'u1', '--daily-limit', 'abc', '--confirm-limit-change'), { code: 6 })

  assert.equal(requests.length, 0)

  // --- Valid requests ---
  await run(
    'enterprise-usage-summary',
    '--days', '7',
    '--member', 'alice@example.com',
    '--source', 'api',
    '--limit', '15',
    '--timezone', 'Asia/Shanghai',
  )
  await run(
    'enterprise-usage-summary',
    '--from', '2026-01-01',
    '--to', '2026-01-31',
  )
  await run(
    'enterprise-usage-events',
    '--days', '14',
    '--member', 'u-1',
    '--feature', 'search_v2',
    '--source', 'web',
    '--min-credits', '1.5',
    '--sort', 'recent',
    '--page', '2',
    '--page-size', '25',
    '--timezone', 'UTC',
  )
  await run(
    'enterprise-members',
    '--days', '30',
    '--email', 'bob@example.com',
    '--page', '1',
    '--page-size', '50',
  )
  await run('enterprise-member-limit-set', '--user-id', 'user/1', '--daily-limit', '50', '--confirm-limit-change')
  await run('enterprise-member-limit-set', '--user-id', 'u2', '--daily-limit', '0', '--confirm-limit-change')
  await run('enterprise-member-limit-set', '--user-id', 'u3', '--daily-limit', '-1', '--confirm-limit-change')
  await run('enterprise-member-limit-set', '--user-id', 'u4', '--daily-limit', '12.5', '--confirm-limit-change')
  await run('enterprise-member-limit-set', '--user-id', 'u5', '--use-team-default', '--confirm-limit-change')

  // --- 403 Forbidden -> exit code 4 ---
  forceForbidden = true
  await assert.rejects(run('enterprise-usage-summary', '--days', '7'), { code: 4 })

  assert.deepEqual(requests, [
    [
      'GET',
      '/external/v1/enterprise/usage-summary?days=7&member=alice%40example.com&source=api&limit=15&timezone=Asia%2FShanghai',
      null,
    ],
    [
      'GET',
      '/external/v1/enterprise/usage-summary?from=2026-01-01&to=2026-01-31',
      null,
    ],
    [
      'GET',
      '/external/v1/enterprise/usage-events?days=14&member=u-1&feature=search_v2&source=web&minCredits=1.5&sort=recent&page=2&pageSize=25&timezone=UTC',
      null,
    ],
    [
      'GET',
      '/external/v1/enterprise/members?days=30&email=bob%40example.com&page=1&pageSize=50',
      null,
    ],
    [
      'PUT',
      '/external/v1/enterprise/members/user%2F1/daily-limit',
      { enabled: true, dailyLimitCredits: 50 },
    ],
    [
      'PUT',
      '/external/v1/enterprise/members/u2/daily-limit',
      { enabled: true, dailyLimitCredits: 0 },
    ],
    [
      'PUT',
      '/external/v1/enterprise/members/u3/daily-limit',
      { enabled: true, dailyLimitCredits: -1 },
    ],
    [
      'PUT',
      '/external/v1/enterprise/members/u4/daily-limit',
      { enabled: true, dailyLimitCredits: 12.5 },
    ],
    [
      'PUT',
      '/external/v1/enterprise/members/u5/daily-limit',
      { enabled: false },
    ],
    [
      'GET',
      '/external/v1/enterprise/usage-summary?days=7',
      null,
    ],
  ])
})

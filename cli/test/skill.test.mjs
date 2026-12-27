import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { builtinModules } from 'node:module'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

test('an installed Skill runs by itself without npm, global easykol or node_modules', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'easykol-skill-only-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  cpSync(new URL('../../skills/easykol', import.meta.url), join(dir, 'easykol'), { recursive: true })
  const entry = join(dir, 'easykol/scripts/api.cjs')
  const env = { ...process.env, PATH: '', NODE_PATH: '', EASYKOL_CONFIG_DIR: join(dir, 'config') }
  const run = (args, input) => spawnSync(process.execPath, [entry, ...args], { cwd: dir, env, input, encoding: 'utf8' })
  const schema = run(['schema', 'email-send'])
  assert.equal(schema.status, 0, schema.stderr)
  assert.equal(JSON.parse(schema.stdout).data.name, 'email-send')
  const auth = run(['auth', '--key-stdin', '--email', 'test@example.com', '--api-base', 'http://127.0.0.1:1'], 'test-only-secret')
  assert.equal(auth.status, 0, auth.stderr)
  assert.equal(auth.stdout.includes('test-only-secret'), false)
  const doctor = run(['doctor'])
  assert.equal(doctor.status, 0, doctor.stderr)
  assert.equal(JSON.parse(doctor.stdout).data.runtime, 'skill')
  assert.equal(JSON.parse(doctor.stdout).data.hasApiKey, true)
  const doctorSchema = run(['schema', 'doctor'])
  assert.equal(doctorSchema.status, 0, doctorSchema.stderr)
  assert.equal(JSON.parse(doctorSchema.stdout).data.name, 'doctor')
  assert.equal(JSON.parse(doctorSchema.stdout).data.billing, 'free')
  const operations = JSON.parse(run(['schema', '--all']).stdout).data.commands
  assert.equal(operations.some((c) => c.name === 'doctor'), true)
  assert.equal(operations.some((c) => c.name === 'upgrade'), false)
  assert.equal(operations.find((c) => c.name === 'auth').options.some((o) => o.flags.startsWith('--key ')), false)
  const bad = run(['email-send', '--not-a-real-option'])
  assert.equal(bad.status, 6)
  const source = readFileSync(entry, 'utf8')
  for (const [, dependency] of source.matchAll(/require\("([^"]+)"\)/g)) {
    assert.ok(dependency.startsWith('node:') || builtinModules.includes(dependency), dependency)
  }
})

test('creator lookup commands use the external inventory routes and preserve the requested limit', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'easykol-creator-lookups-'))
  const requests = []
  let disconnect = false
  const server = createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    requests.push({ method: req.method, path: req.url, body: body ? JSON.parse(body) : undefined })
    if (disconnect) return req.socket.destroy()
    res.setHeader('content-type', 'application/json')
    const emailLookup = req.url === '/external/v1/creators/by-email'
    const result = emailLookup ? { creators: [] } : { items: [{ id: 'post-1' }] }
    const billing = emailLookup
      ? { unit: 'AI_CREDIT', basis: 'per_creator', ratePoints: 0.1, maxPoints: 0.3, chargedPoints: 0 }
      : { unit: 'AI_CREDIT', basis: 'per_query', ratePoints: 0.1, maxPoints: 0.1, chargedPoints: 0.1 }
    res.end(JSON.stringify({ data: { ...result, truncated: false, billing } }))
  })
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve))
    rmSync(dir, { recursive: true, force: true })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ apiBase: base, apiKey: 'fixture', email: 'caller@example.com' }))
  writeFileSync(join(dir, 'active-budget.json'), JSON.stringify({ budgetId: 'bgt_fixture', status: 'ACTIVE', label: null, maxPoints: 1000, spentPoints: 0, reservedPoints: 0, remainingPoints: 1000 }))
  const entry = process.env.EASYKOL_TEST_ENTRY
    || fileURLToPath(new URL('../../skills/easykol/scripts/api.cjs', import.meta.url))
  const execute = promisify(execFile)
  const run = (args) => execute(process.execPath, [entry, ...args], {
    env: { ...process.env, EASYKOL_CONFIG_DIR: dir, EASYKOL_API_BASE: base },
  })
  const url = 'https://www.youtube.com/@example'
  const recent = ['creator-recent-posts', '--url', url, '--limit']
  const lookup = ['creators-by-email', '--email', ' Creator@Example.com ', '--limit', '3']
  const recentResult = JSON.parse((await run([...recent, '2'])).stdout).data
  assert.deepEqual(recentResult.items, [{ id: 'post-1' }])
  assert.deepEqual(recentResult.billing, { unit: 'AI_CREDIT', basis: 'per_query', ratePoints: 0.1, maxPoints: 0.1, chargedPoints: 0.1 })
  const lookupResult = JSON.parse((await run(lookup)).stdout).data
  assert.deepEqual(lookupResult.creators, [])
  assert.deepEqual(lookupResult.billing, { unit: 'AI_CREDIT', basis: 'per_creator', ratePoints: 0.1, maxPoints: 0.3, chargedPoints: 0 })
  await assert.rejects(run([...recent, '61']), { code: 6 })
  await assert.rejects(run(['creators-by-email', '--email', 'a@example.com,b@example.com']), { code: 6 })
  assert.deepEqual(requests, [
    { method: 'POST', path: '/external/v1/creators/recent-posts', body: { url, limit: 2 } },
    { method: 'POST', path: '/external/v1/creators/by-email', body: { email: 'creator@example.com', limit: 3 } },
  ])
  disconnect = true
  await assert.rejects(run([...recent, '2']), { code: 5 })
  assert.equal(requests.length, 3)
  await assert.rejects(run(lookup), { code: 5 })
  assert.equal(requests.length, 4)
})

test('audience reports resume by ID without submitting another analysis', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'easykol-audience-'))
  const requests = []
  const status = { taskId: 'audience-1', status: 'PROCESSING' }
  const report = { taskId: 'audience-1', status: 'COMPLETED', result: { fakeFollowers: null } }
  let lookup = status
  const server = createServer((req, res) => {
    requests.push([req.method, req.url])
    req.resume()
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({ data: req.method === 'POST' ? status : lookup }))
  })
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve))
    rmSync(dir, { recursive: true, force: true })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ apiBase: base, apiKey: 'test-only', email: 'test@example.com' }))
  writeFileSync(join(dir, 'active-budget.json'), JSON.stringify({ budgetId: 'bgt_fixture', status: 'ACTIVE', label: null, maxPoints: 1000, spentPoints: 0, reservedPoints: 0, remainingPoints: 1000 }))
  const entry = fileURLToPath(new URL('../../skills/easykol/scripts/api.cjs', import.meta.url))
  const execute = promisify(execFile)
  const run = (args) => execute(process.execPath, [entry, ...args], {
    env: { ...process.env, EASYKOL_CONFIG_DIR: dir, EASYKOL_API_BASE: base },
  })
  const submit = ['audience', '--url', 'https://www.youtube.com/@example']
  const query = ['audience-result', '--task-id', status.taskId]
  const data = (result) => JSON.parse(result.stdout).data

  assert.deepEqual(data(await run([...submit, '--submit-only'])), status)
  assert.deepEqual(data(await run(query)), status)
  lookup = report
  assert.deepEqual(data(await run(query)), report)
  assert.deepEqual(requests, [
    ['POST', '/external/v1/audience'],
    ['GET', '/external/v1/audience/audience-1'],
    ['GET', '/external/v1/audience/audience-1'],
  ])

  requests.length = 0
  await assert.rejects(run([...submit, '--timeout', '0']), (error) => {
    assert.match(error.stderr, /audience-result --task-id audience-1/)
    assert.match(JSON.parse(error.stdout).error.message, /timed out/)
    return true
  })
  assert.deepEqual(data(await run(query)), report)
  assert.deepEqual(requests, [
    ['POST', '/external/v1/audience'],
    ['GET', '/external/v1/audience/audience-1'],
  ])

  requests.length = 0
  assert.deepEqual(data(await run(submit)), report.result)
  assert.deepEqual(requests, [
    ['POST', '/external/v1/audience'],
    ['GET', '/external/v1/audience/audience-1'],
  ])
})

test('video analysis prints the recovery ID and can read the report after a lost submission response', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'easykol-video-analysis-'))
  const requests = []
  const path = '/external/v1/ai-video-analysis'
  const taskId = '3e17caad-17ff-44c7-8f8b-a1fb09cd1668'
  const report = { taskId, status: 'COMPLETED', result: { response: '内容拆解' } }
  let loseSubmission = true
  const server = createServer(async (req, res) => {
    let raw = ''
    for await (const chunk of req) raw += chunk
    requests.push({ method: req.method, path: req.url, body: raw ? JSON.parse(raw) : undefined })
    if (req.method === 'POST' && loseSubmission) return req.socket.destroy()
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({
      data: req.method === 'POST' ? { taskId, status: 'PENDING', pricePoints: 0.5 } : report,
    }))
  })
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve))
    rmSync(dir, { recursive: true, force: true })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ apiBase: `http://127.0.0.1:${server.address().port}`, apiKey: 'test-only', email: 'test@example.com' }))
  writeFileSync(join(dir, 'active-budget.json'), JSON.stringify({ budgetId: 'bgt_fixture', status: 'ACTIVE', label: null, maxPoints: 1000, spentPoints: 0, reservedPoints: 0, remainingPoints: 1000 }))
  const entry = fileURLToPath(new URL('../../skills/easykol/scripts/api.cjs', import.meta.url))
  const execute = promisify(execFile)
  const run = (args) => execute(process.execPath, [entry, ...args], {
    env: { ...process.env, EASYKOL_CONFIG_DIR: dir, EASYKOL_API_BASE: `http://127.0.0.1:${server.address().port}` },
  })
  const url = 'https://www.instagram.com/reel/ABC123/'
  const prompt = '拆解开头和剪辑'
  const submit = ['video-analysis', '--url', url, '--prompt', prompt, '--language', 'zh-CN', '--task-id', taskId]
  await assert.rejects(run(submit), (error) => {
    assert.equal(error.code, 5)
    assert.ok(error.stderr.includes(taskId))
    return true
  })
  const read = await run(['video-analysis-result', '--task-id', taskId])
  assert.deepEqual(JSON.parse(read.stdout).data, report)
  assert.deepEqual(requests, [
    { method: 'POST', path, body: { taskId, url, prompt, language: 'zh-CN' } },
    { method: 'GET', path: `${path}/${taskId}`, body: undefined },
  ])

  loseSubmission = false
  requests.length = 0
  const normal = await run(submit)
  assert.deepEqual(JSON.parse(normal.stdout).data, { ...report, pricePoints: 0.5 })
  assert.deepEqual(requests.map((req) => req.method), ['POST', 'GET'])
})

test('skill api.cjs preserves hyphen-digit flags (--updated-within-60-days) and enforces creators-by-email limit>20 local budget cap', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'easykol-skill-v092-'))
  const requests = []
  const server = createServer(async (req, res) => {
    let raw = ''
    for await (const chunk of req) raw += chunk
    const body = raw ? JSON.parse(raw) : undefined
    requests.push({ method: req.method, path: req.url, body })
    res.setHeader('content-type', 'application/json')
    if (req.url.startsWith('/external/v2/intelligent-search/t-1')) {
      const u = new URL(req.url, 'http://127.0.0.1')
      const updatedWithin60Days = u.searchParams.get('updatedWithin60Days') === 'true'
      res.end(JSON.stringify({
        data: {
          taskId: 't-1',
          status: 'COMPLETED',
          resultFilters: { updatedWithin60Days },
          items: [],
        },
      }))
      return
    }
    res.end(JSON.stringify({
      data: {
        creators: [],
        truncated: false,
        billing: { unit: 'AI_CREDIT', basis: 'per_creator', ratePoints: 0.1, maxPoints: 5, chargedPoints: 0 },
      },
    }))
  })
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve))
    rmSync(dir, { recursive: true, force: true })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ apiBase: base, apiKey: 'fixture', email: 'caller@example.com' }))
  writeFileSync(join(dir, 'active-budget.json'), JSON.stringify({
    budgetId: 'bgt_local_3pt',
    mode: 'local',
    status: 'ACTIVE',
    label: null,
    maxPoints: 3,
    spentPoints: 0,
    reservedPoints: 0,
    remainingPoints: 3,
  }))
  const entry = process.env.EASYKOL_TEST_ENTRY
    || fileURLToPath(new URL('../../skills/easykol/scripts/api.cjs', import.meta.url))
  const execute = promisify(execFile)
  const run = (args) => execute(process.execPath, [entry, ...args], {
    env: { ...process.env, EASYKOL_CONFIG_DIR: dir, EASYKOL_API_BASE: base },
  })

  const taskData = JSON.parse((await run(['task', '--task-id', 't-1', '--updated-within-60-days'])).stdout).data
  assert.equal(taskData.resultFilters.updatedWithin60Days, true)
  assert.equal(requests[0].path, '/external/v2/intelligent-search/t-1?updatedWithin60Days=true')

  // --limit 50 has a 5.0-credit ceiling and must be blocked under a 3.0-credit local budget (exit 8)
  await assert.rejects(run(['creators-by-email', '--email', 'creator@example.com', '--limit', '50']), { code: 8 })
  assert.equal(requests.length, 1)
})

test('campaign binary exports block cross-origin redirects, validate xlsx/csv format, and prevent overwriting existing files', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'easykol-export-guard-'))
  let redirectTargetHits = 0
  const evilServer = createServer((req, res) => {
    redirectTargetHits += 1
    res.end('captured')
  })
  await new Promise((resolve) => evilServer.listen(0, '127.0.0.1', resolve))
  const evilUrl = `http://127.0.0.1:${evilServer.address().port}/leak`

  let exportMode = 'redirect'
  const server = createServer((req, res) => {
    if (exportMode === 'redirect') {
      res.writeHead(302, { location: evilUrl })
      res.end()
      return
    }
    if (exportMode === 'bad-xlsx') {
      res.writeHead(200, { 'content-type': 'text/html' })
      res.end('<html>not an xlsx</html>')
      return
    }
    if (req.url.includes('format=csv')) {
      res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8' })
      res.end('platform,url\ntiktok,https://www.tiktok.com/@a\n')
      return
    }
    res.writeHead(200, { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
    res.end(Buffer.concat([Buffer.from('504b0304', 'hex'), Buffer.from('valid-xlsx-fixture')]))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve))
    await new Promise((resolve) => evilServer.close(resolve))
    rmSync(dir, { recursive: true, force: true })
  })

  const base = `http://127.0.0.1:${server.address().port}`
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ apiBase: base, apiKey: 'fixture-secret', email: 'caller@example.com' }))
  const entry = process.env.EASYKOL_TEST_ENTRY
    || fileURLToPath(new URL('../../skills/easykol/scripts/api.cjs', import.meta.url))
  const execute = promisify(execFile)
  const run = (args) => execute(process.execPath, [entry, ...args], {
    env: { ...process.env, EASYKOL_CONFIG_DIR: dir, EASYKOL_API_BASE: base },
  })

  const xlsxOut = join(dir, 'batch.xlsx')
  const csvOut = join(dir, 'mentions.csv')

  // 1. Cross-origin 302 redirect must be blocked without contacting evilServer
  await assert.rejects(run(['lite-audience-export', '--batch-id', 'b1', '--output', xlsxOut]), { code: 5 })
  assert.equal(redirectTargetHits, 0)

  // 2. HTML payload masquerading as XLSX must be rejected
  exportMode = 'bad-xlsx'
  await assert.rejects(run(['video-comments-export', '--task-id', 't1', '--output', xlsxOut]), { code: 5 })

  // 3. Valid XLSX and CSV succeed, and overwriting an existing file fails with exit 6
  exportMode = 'ok'
  const savedXlsx = JSON.parse((await run(['lite-audience-export', '--batch-id', 'b1', '--output', xlsxOut])).stdout).data
  assert.equal(savedXlsx.saved, true)
  await assert.rejects(run(['lite-audience-export', '--batch-id', 'b1', '--output', xlsxOut]), { code: 6 })

  const savedCsv = JSON.parse((await run([
    'brand-monitor-export',
    '--project-id',
    '11111111-1111-4111-8111-111111111111',
    '--from',
    '2026-12-01',
    '--to',
    '2026-12-10',
    '--format',
    'csv',
    '--output',
    csvOut,
  ])).stdout).data
  assert.equal(savedCsv.saved, true)
})

test('v0.9.4 schema --compact/--filter, self-healing error hints, Reddit page/export, and similar/emails free recovery', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'easykol-skill-v094-'))
  const requests = []
  let similarDone = false
  let emailsDone = false
  const server = createServer(async (req, res) => {
    let raw = ''
    for await (const chunk of req) raw += chunk
    const body = raw ? JSON.parse(raw) : undefined
    requests.push({ method: req.method, path: req.url, body })
    res.setHeader('content-type', 'application/json')
    if (req.method === 'POST' && req.url === '/external/v1/similar') {
      res.end(JSON.stringify({ data: { taskId: 'sim_task_1', status: 'PROCESSING' } }))
      return
    }
    if (req.method === 'GET' && req.url === '/external/v1/similar/sim_task_1') {
      res.end(JSON.stringify({
        data: similarDone
          ? { taskId: 'sim_task_1', status: 'COMPLETED', result: { items: [{ username: 'lookalike1' }] } }
          : { taskId: 'sim_task_1', status: 'PROCESSING' },
      }))
      return
    }
    if (req.method === 'POST' && req.url === '/external/v1/kol-emails') {
      res.end(JSON.stringify({ data: { id: 'em_task_1', status: 'PROCESSING' } }))
      return
    }
    if (req.method === 'GET' && req.url === '/external/v1/kol-emails/em_task_1') {
      res.end(JSON.stringify({
        data: emailsDone
          ? { id: 'em_task_1', status: 'COMPLETED', downloadUrl: 'https://r2.example.com/emails.xlsx' }
          : { id: 'em_task_1', status: 'PROCESSING' },
      }))
      return
    }
    if (req.method === 'POST' && req.url === '/external/v1/x-search/reddit/page') {
      res.end(JSON.stringify({
        data: {
          platform: 'reddit',
          chargedPoints: 1,
          redditPage: { searchId: body.searchId, pageNumber: body.pageNumber, totalPages: 3, totalCandidates: 120, pageSize: 50 },
          creators: [{ id: 'r_2', username: 'reddit_dev' }],
        },
      }))
      return
    }
    if (req.method === 'POST' && req.url === '/external/v1/x-search/reddit/export') {
      res.end(JSON.stringify({
        data: {
          csv: '\uFEFF"username","profileUrl"\r\n"reddit_dev","https://www.reddit.com/user/reddit_dev"',
          rowCount: 1,
          chargedPoints: 1,
        },
      }))
      return
    }
    res.end(JSON.stringify({ data: { ok: true } }))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve))
    rmSync(dir, { recursive: true, force: true })
  })

  const base = `http://127.0.0.1:${server.address().port}`
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ apiBase: base, apiKey: 'fixture', email: 'caller@example.com' }))
  writeFileSync(join(dir, 'active-budget.json'), JSON.stringify({
    budgetId: 'bgt_local_v094',
    mode: 'local',
    status: 'ACTIVE',
    label: null,
    maxPoints: 3.5,
    spentPoints: 0,
    reservedPoints: 0,
    remainingPoints: 3.5,
  }))
  const entry = process.env.EASYKOL_TEST_ENTRY
    || fileURLToPath(new URL('../../skills/easykol/scripts/api.cjs', import.meta.url))
  const execute = promisify(execFile)
  const run = (args) => execute(process.execPath, [entry, ...args], {
    env: { ...process.env, EASYKOL_CONFIG_DIR: dir, EASYKOL_API_BASE: base },
  })

  // 1. Compact & filtered schema discovery
  const fullOut = (await run(['schema', '--all'])).stdout
  const compactOut = (await run(['schema', '--compact'])).stdout
  assert.ok(compactOut.length < fullOut.length / 4, 'schema --compact should be >4x smaller than schema --all')
  const compactCmds = JSON.parse(compactOut).data.commands
  assert.equal('options' in compactCmds[0], false)
  const redditCmds = JSON.parse((await run(['schema', '--compact', '--filter', 'reddit'])).stdout).data.commands
  assert.ok(redditCmds.some((c) => c.name === 'x-search-reddit-page'))
  assert.ok(redditCmds.some((c) => c.name === 'x-search-reddit-export'))

  // 2. Self-healing unknown option & closest command hints
  const badFlag = spawnSync(process.execPath, [entry, 'lite-audience-export', '--out', '/tmp/a.xlsx'], { encoding: 'utf8' })
  assert.equal(badFlag.status, 6)
  assert.match(JSON.parse(badFlag.stdout).error.message, /Valid options for lite-audience-export:.*--output <path>/)
  const badCmd = spawnSync(process.execPath, [entry, 'email-batch-get'], { encoding: 'utf8' })
  assert.equal(badCmd.status, 6)
  assert.match(JSON.parse(badCmd.stdout).error.message, /closest commands:.*email-batch-receipt/)

  // 3. similar & emails submit-only + timeout stderr hint + free *-result recovery (even after budget closes)
  const simSub = JSON.parse((await run(['similar', '--url', 'https://www.tiktok.com/@seed', '--submit-only'])).stdout).data
  assert.equal(simSub.taskId, 'sim_task_1')
  const emSub = JSON.parse((await run(['emails', '--tt-urls', 'https://www.tiktok.com/@seed', '--submit-only'])).stdout).data
  assert.equal(emSub.taskId, 'em_task_1')

  // Reddit page (1.0 pt) + Reddit export (1.0 pt) -> total spent = 1.0 (similar) + 0.1 (emails) + 1.0 + 1.0 = 3.1 <= 3.5
  const rPage = JSON.parse((await run(['x-search-reddit-page', '--search-id', '11111111-1111-4111-8111-111111111111', '--page', '2'])).stdout).data
  assert.equal(rPage.redditPage.pageNumber, 2)

  const redditCsvPath = join(dir, 'reddit-creators.csv')
  const rExp = JSON.parse((await run(['x-search-reddit-export', '--search-id', '11111111-1111-4111-8111-111111111111', '--output', redditCsvPath])).stdout).data
  assert.equal(rExp.saved, true)
  assert.equal(rExp.rowCount, 1)
  // Refuses overwriting existing CSV
  await assert.rejects(run(['x-search-reddit-export', '--search-id', '11111111-1111-4111-8111-111111111111', '--output', redditCsvPath]), { code: 6 })
  // Next 1.0-pt paid call exceeds remaining 0.4 local budget -> blocked with exit 8!
  await assert.rejects(run(['x-search-reddit-export', '--search-id', '11111111-1111-4111-8111-111111111111']), { code: 8 })

  // Free similar-result & emails-result still succeed at 0 remaining budget without charging!
  similarDone = true
  emailsDone = true
  const simRes = JSON.parse((await run(['similar-result', '--task-id', 'sim_task_1'])).stdout).data
  assert.equal(simRes.status, 'COMPLETED')
  const emRes = JSON.parse((await run(['emails-result', '--task-id', 'em_task_1'])).stdout).data
  assert.equal(emRes.downloadUrl, 'https://r2.example.com/emails.xlsx')
})

test('v0.9.5 local file bounds, strict --timeout validation, and canonical quota top-up URL', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'easykol-skill-v095-'))
  const server = createServer((req, res) => {
    res.setHeader('content-type', 'application/json')
    if (req.url?.startsWith('/external/v1/kol')) {
      res.statusCode = 402
      res.end(JSON.stringify({ message: 'AI credits exhausted' }))
      return
    }
    res.end(JSON.stringify({ data: { ok: true } }))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve))
    rmSync(dir, { recursive: true, force: true })
  })

  const base = `http://127.0.0.1:${server.address().port}`
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ apiBase: base, apiKey: 'fixture', email: 'caller@example.com' }))
  writeFileSync(join(dir, 'active-budget.json'), JSON.stringify({
    budgetId: 'bgt_local_v095',
    mode: 'local',
    status: 'ACTIVE',
    label: null,
    maxPoints: 10,
    spentPoints: 0,
    reservedPoints: 0,
    remainingPoints: 10,
  }))
  const entry = process.env.EASYKOL_TEST_ENTRY
    || fileURLToPath(new URL('../../skills/easykol/scripts/api.cjs', import.meta.url))
  const env = { ...process.env, EASYKOL_CONFIG_DIR: dir, EASYKOL_API_BASE: base }
  const runSync = (args) => spawnSync(process.execPath, [entry, ...args], { env, encoding: 'utf8' })

  // 1. Missing/directory/empty local files fail cleanly with EXIT.PARAMS (6) without leaking stack traces
  const missingPath = join(dir, 'does-not-exist.json')
  for (const args of [
    ['email-draft-save', '--body-file', missingPath],
    ['x-search', '--body-file', missingPath],
    ['social-data', '--endpoint', 'x/user', '--body-file', missingPath],
    ['favorites-export', '--project-id', 'p1', '--days', '7', '--columns-file', missingPath],
    ['email-attachment-upload', '--file', missingPath],
    ['email-attachment-upload', '--file', dir],
  ]) {
    const out = runSync(args)
    assert.equal(out.status, 6, `Expected exit 6 for ${args.join(' ')}, got ${out.status}: ${out.stderr}`)
    assert.equal(JSON.parse(out.stdout).status, 'error')
  }

  const emptyAttachment = join(dir, 'empty.pdf')
  writeFileSync(emptyAttachment, '')
  const emptyRes = runSync(['email-attachment-upload', '--file', emptyAttachment])
  assert.equal(emptyRes.status, 6)
  assert.match(JSON.parse(emptyRes.stdout).error.message, /cannot be empty/)

  // 2. Invalid --timeout and --dedup-days fail cleanly with EXIT.PARAMS (6) before network submission
  for (const args of [
    ['similar', '--url', 'https://www.tiktok.com/@seed', '--timeout', 'abc'],
    ['similar', '--url', 'https://www.tiktok.com/@seed', '--timeout', '-5'],
    ['similar', '--url', 'https://www.tiktok.com/@seed', '--dedup-days', '-1'],
    ['emails', '--tt-urls', 'https://www.tiktok.com/@seed', '--timeout', 'notanumber'],
    ['audience', '--url', 'https://www.tiktok.com/@seed', '--timeout', '-10'],
  ]) {
    const out = runSync(args)
    assert.equal(out.status, 6, `Expected exit 6 for ${args.join(' ')}, got ${out.status}`)
  }

  // 3. Quota exhausted HTTP 402 points to canonical /settings/quotaQuery URL with EXIT.QUOTA (3)
  const quotaErr = await new Promise((resolve) => {
    execFile(process.execPath, [entry, 'kol', '--url', 'https://www.tiktok.com/@seed'], { env }, (err, stdout) => {
      resolve({ code: err?.code, stdout })
    })
  })
  assert.equal(quotaErr.code, 3)
  assert.equal(JSON.parse(quotaErr.stdout).action.url, `${base}/settings/quotaQuery`)

  // 4. Plugin manifests point to live https://easykol.com/skill-api (never 404 /skills)
  const repoRoot = fileURLToPath(new URL('../..', import.meta.url))
  for (const rel of [
    '.claude-plugin/marketplace.json',
    '.codex-plugin/plugin.json',
    '.cursor-plugin/plugin.json',
    'plugins/easykol/.claude-plugin/plugin.json',
  ]) {
    const manifest = JSON.parse(readFileSync(join(repoRoot, rel), 'utf8'))
    const url = manifest.homepage ?? manifest.owner?.url
    assert.equal(url, 'https://easykol.com/skill-api', `Unexpected manifest URL in ${rel}: ${url}`)
  }
})

import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const entry = process.env.EASYKOL_TEST_ENTRY || fileURLToPath(new URL('../dist/index.js', import.meta.url))

test('hashtag selection, continuation and child recovery quote exact steps and retain task, batch and page identity', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'easykol-tags-'))
  writeFileSync(join(dir, 'active-budget.json'), JSON.stringify({ budgetId: 'bgt_fixture', status: 'ACTIVE', label: null, maxPoints: 1000, spentPoints: 0, reservedPoints: 0, remainingPoints: 1000 }))
  const roots = {
    tt: { rootTaskId: 'tt', platform: 'TIKTOK', videoStep: 300, maxVideoCount: 2100, pointsPerStep: 1,
      canCreateBatch: true, superseded: false, tags: [{ tag: 'print', hasMore: true }, { tag: 'ink', hasMore: true }, { tag: 'dry', hasMore: false }] },
    ig: { rootTaskId: 'ig', platform: 'INSTAGRAM', videoStep: 100, maxVideoCount: 1000, pointsPerStep: 1,
      canCreateBatch: true, superseded: false, tags: [{ tag: 'print', hasMore: true }, { tag: 'ink', hasMore: true }] },
  }
  const batches = new Map()
  const requests = []
  let dropBatchReply = true
  let dropRetryReply = true
  let newRetries = 0
  const server = createServer(async (req, res) => {
    let input = ''
    for await (const chunk of req) input += chunk
    const body = input ? JSON.parse(input) : null
    requests.push([req.method, req.url, body])
    res.setHeader('content-type', 'application/json')
    const url = new URL(req.url, 'http://localhost')
    const [root, segment, id, action] = url.pathname.split('/').slice(5)
    const state = roots[root]
    if (!state) { res.writeHead(404); return res.end('{}') }
    let data
    if (!segment) data = state
    else if (segment === 'batches' && req.method === 'POST') {
      if (!batches.has(body.batchId)) {
        const accepted = body.batchId === 'partial' ? body.items.slice(0, 1) : body.items
        const items = accepted.map(item => ({ ...item, taskPoints: item.maxVideoCount / state.videoStep * state.pointsPerStep }))
        batches.set(body.batchId, { rootTaskId: root, batchId: body.batchId, mode: body.mode, requestedItems: body.items, items,
          totalTaskPoints: items.reduce((sum, item) => sum + item.taskPoints, 0),
          tasks: items.map(({tag}) => ({ taskId: body.batchId + '-' + tag, tag, status: 'FAILED', isTerminated: false })),
        })
      }
      data = batches.get(body.batchId)
      if (dropBatchReply) { dropBatchReply = false; return req.socket.destroy() }
    } else if (segment === 'batches' && batches.get(id)?.rootTaskId === root) data = batches.get(id)
    else if (segment === 'tasks' && action === 'results') {
      data = { rootTaskId: root, taskId: id, page: Number(url.searchParams.get('page')), hasMore: false, data: [{ kolId: 'demo', matchedPostId: 'post-1' }] }
    } else if (segment === 'tasks' && action === 'retry') {
      const batch = batches.get('first')
      const old = batch.tasks.find(t => t.taskId === id)
      if (old) {
        batch.tasks = batch.tasks.map(t => t === old ? { ...old, taskId: 'retry-' + id, status: 'PENDING', manualRetryOfTaskId: id } : t)
        newRetries++
      }
      data = { task: batch.tasks.find(t => t.manualRetryOfTaskId === id), batch }
      if (dropRetryReply) { dropRetryReply = false; return req.socket.destroy() }
    } else { res.writeHead(404); return res.end('{}') }
    res.end(JSON.stringify({ data }))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ apiBase: `http://127.0.0.1:${server.address().port}`, apiKey: 'fixture', email: 'test@example.com' }))
  t.after(async () => { await new Promise(resolve => server.close(resolve)); rmSync(dir, { force: true, recursive: true }) })
  const env = { EASYKOL_CONFIG_DIR: dir, EASYKOL_API_BASE: `http://127.0.0.1:${server.address().port}`, EASYKOL_SEARCH_SESSION_BUDGET: '20' }
  const run = async (op, ...args) => JSON.parse((await promisify(execFile)(process.execPath, [entry, 'hashtag-discovery-' + op, ...args], { env, timeout: 7000 })).stdout).data
  const fails = (code, re) => err => err.code === code && re.test(JSON.parse(err.stdout).error.message)
  const spent = () => JSON.parse(readFileSync(join(dir, 'search-session.json'))).spent
  const posts = () => requests.filter(r => r[0] === 'POST')
  const base = ['--root-task-id', 'tt']
  const select = [...base, '--mode', 'select', '--items-json', '[{"tag":"#Print","maxVideoCount":300},{"tag":"ink","maxVideoCount":300}]']
  const more = [...base, '--mode', 'continue', '--items-json', '[{"tag":"print","maxVideoCount":600},{"tag":"ink","maxVideoCount":300}]']
  const items = [{ tag: 'print', maxVideoCount: 300 }, { tag: 'ink', maxVideoCount: 300 }]

  assert.equal((await run('tags', ...base)).tags[2].hasMore, false)
  assert.deepEqual((await run('quote', ...select)).items, items.map(i => ({ ...i, taskPoints: 1 })))
  assert.equal((await run('quote', ...more)).totalTaskPoints, 3)
  assert.equal((await run('quote', '--root-task-id', 'ig', '--mode', 'select', '--items-json', '[{"tag":"ink","maxVideoCount":200}]')).totalTaskPoints, 2)
  await assert.rejects(run('quote', ...more.map(v => v === 'continue' ? 'select' : v)), fails(6, /same count/))
  await assert.rejects(run('quote', ...select.map(v => v.replace('"ink"', '"dry"'))), fails(6, /unavailable/))
  await assert.rejects(run('quote', ...more.map(v => v.replace('600','301'))), fails(6, /multiple/))
  await assert.rejects(run('submit', ...select, '--batch-id', 'first', '--max-points', '1'), fails(8, /above/))
  assert.deepEqual(posts(), [])

  await assert.rejects(run('submit', ...select, '--batch-id', 'first'), fails(5, /--batch-id first/))
  assert.deepEqual(posts()[0], ['POST', '/external/v1/source-discovery/hashtag/tt/batches', { batchId: 'first', mode: 'select', items, maxTaskPoints: 2 }])
  roots.tt.tags[0].running = true
  assert.equal((await run('submit', ...select, '--batch-id', 'first')).tasks[0].taskId, 'first-print')
  assert.equal(posts().length, 1)
  assert.equal(spent(), 20)
  await assert.rejects(run('submit', ...more, '--batch-id', 'first'), fails(6, /another round/))
  await assert.rejects(run('submit', ...more, '--batch-id', 'next'), fails(6, /unavailable/))
  roots.tt.tags[0].running = false
  await assert.rejects(run('submit', ...more, '--batch-id', 'next'), fails(8, /session budget/))
  const round = await run('submit', ...more, '--batch-id', 'next', '--confirm-spend', '--max-points', '3')
  assert.equal(round.totalTaskPoints, 3)
  assert.equal(spent(), 50)
  assert.equal((await run('batch', ...base, '--batch-id', 'next')).rootTaskId, 'tt')
  const results = await run('results', ...base, '--task-id', 'next-ink', '--page', '2', '--page-size', '30')
  assert.equal(results.data[0].matchedPostId, 'post-1')
  assert.deepEqual(requests.at(-1), ['GET', '/external/v1/source-discovery/hashtag/tt/tasks/next-ink/results?page=2&pageSize=30', null])
  const retry = [...base, '--task-id', 'first-print', '--batch-id', 'first']
  await assert.rejects(run('retry', ...retry, '--confirm-spend', '--max-points', '0.5'), fails(8, /above/))
  await assert.rejects(run('retry', ...retry, '--confirm-spend'), fails(5, /same failed child ID first-print/))
  assert.equal((await run('retry', ...retry)).task.taskId, 'retry-first-print')
  assert.equal(newRetries, 1)
  assert.deepEqual(posts().find(r => r[1].endsWith('/retry'))[2], { maxTaskPoints: 1 })
  assert.equal(posts().filter(r => r[1].endsWith('/retry')).length, 1)
  assert.equal(spent(), 60)
  const otherRetry = [...base, '--task-id', 'first-ink', '--batch-id', 'first', '--confirm-spend']
  const recovered = await Promise.all([run('retry', ...otherRetry), run('retry', ...otherRetry)])
  assert.deepEqual(recovered.map(r => r.task.taskId), ['retry-first-ink', 'retry-first-ink'])
  assert.equal(newRetries, 2)
  assert.equal(spent(), 70)

  // The website can discover after the quote that one tag is exhausted. Its receipt
  // preserves the original selection and charges only for the accepted subset.
  const partial = [...select, '--batch-id', 'partial', '--confirm-spend']
  assert.equal((await run('submit', ...partial)).totalTaskPoints, 1)
  assert.equal(spent(), 80)
  const paidBeforeRecovery = posts().length
  assert.equal((await run('submit', ...partial)).items.length, 1)
  assert.equal(posts().length, paidBeforeRecovery)
  // Independent processes must preserve prior spend and authorize only one batch
  // when the session has room for exactly one, even after a writer was killed.
  const lock = join(dir, 'search-session.json.lock')
  const { stdout: priorPid } = await promisify(execFile)(process.execPath, ['-p', 'process.pid'])
  mkdirSync(lock)
  writeFileSync(join(lock, priorPid.trim() + '-abandoned'), '')
  env.EASYKOL_SEARCH_SESSION_BUDGET = '100'
  const outcomes = await Promise.allSettled(Array.from({ length: 6 }, (_, i) =>
    run('submit', ...select, '--batch-id', 'concurrent-' + i),
  ))
  assert.equal(outcomes.filter(result => result.status === 'fulfilled').length, 1)
  for (const outcome of outcomes.filter(result => result.status === 'rejected')) {
    assert.ok(fails(8, /session budget/)(outcome.reason))
  }
  assert.equal(posts().length, paidBeforeRecovery + 1)
  assert.equal(spent(), 100)
  roots.tt.superseded = true
  await assert.rejects(run('submit', ...more, '--batch-id', 'other', '--confirm-spend'), fails(6, /cannot/))
})

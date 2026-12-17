import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const entry = process.env.EASYKOL_TEST_ENTRY || fileURLToPath(new URL('../dist/index.js', import.meta.url))

test('both discovery families use their own quote, submit, status and paging contracts', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'easykol-discovery-'))
  writeFileSync(join(dir, 'active-budget.json'), JSON.stringify({ budgetId: 'bgt_fixture', status: 'ACTIVE', label: null, maxPoints: 1000, spentPoints: 0, reservedPoints: 0, remainingPoints: 1000 }))
  const projectId = 'sample'
  const sourceId = 'source-task'
  const fullId = 'full-task'
  const submissionId = '00000000-0000-4000-8000-000000000001'
  const requests = []
  const sourceTask = { taskId: sourceId, projectId, method: 'instagram_keyword', status: 'PROCESSING' }
  const fullTask = { taskId: fullId, projectId, lane: 'instagram-keyword', status: 'COMPLETED', chargedPoints: 2.3 }
  const sourceURL = '/external/v1/source-discovery'
  const fullURL = '/external/v1/full-discovery'
  const sourceBody = { method: 'instagram_keyword', projectId, query: 'woodblock', contentType: 'reel', sortType: 'clips', maxVideoCount: 200 }
  const fullBody = { lane: 'instagram-keyword', projectId, term: 'woodblock', filters: { hasEmail: true }, options: { searchType: 'reel' } }
  const sourceKey = 'proof-source-key'
  let uncertain = true
  let quotePoints = 2
  const settleId = 'existing-full-task'
  const pending = { ...fullTask, taskId: settleId, status: 'RESULT_READY', chargedPoints: null, pendingSettlement: { creators: 27, points: 1.1 } }
  const settled = { ...pending, status: 'COMPLETED', chargedPoints: 1.1, pendingSettlement: null }
  let settlementStatus = pending
  let settlementResponse = 'ok'
  const server = createServer(async (req, res) => {
    let input = ''
    for await (const chunk of req) input += chunk
    const body = input ? JSON.parse(input) : null
    requests.push([req.method, req.url, body])
    const { pathname } = new URL(req.url, 'http://localhost')
    let data
    if (pathname === sourceURL + '/quote') data = { method: body.method, taskPoints: quotePoints }
    else if (pathname === fullURL + '/quote') data = { lane: fullBody.lane, projectId, creatorsPerUnit: 50, pointsPerUnit: 2, billingBasis: 'delivered_creators', totalPoints: null }
    else if (pathname === sourceURL + '/tasks') {
      if (uncertain) { uncertain = false; return req.socket.destroy() }
      data = sourceTask
    } else if (pathname === sourceURL + '/tasks/' + sourceId) data = sourceTask
    else if (pathname === fullURL + '/tasks' && req.method === 'POST') data = { ...fullTask, status: 'PENDING', chargedPoints: null }
    else if (pathname === fullURL + '/tasks') data = { items: [fullTask], nextCursor: null }
    else if (pathname === fullURL + '/tasks/' + fullId) data = fullTask
    else if (pathname === fullURL + '/tasks/' + settleId) data = settlementStatus
    else if (pathname === fullURL + '/tasks/' + settleId + '/settle') {
      if (settlementResponse === 'redirect') {
        res.writeHead(307, { location: '/unexpected' })
        return res.end()
      }
      settlementStatus = settled
      if (settlementResponse === 'disconnect') return req.socket.destroy()
      data = settled
    }
    else if (pathname === sourceURL + '/tasks/' + sourceId + '/results') data = { data: [{ kolId: 'fern' }], hasMore: false }
    else if (pathname === fullURL + '/tasks/' + fullId + '/results') data = { items: [{ kolId: 'reed' }], nextOffset: null }
    else { res.writeHead(404); return res.end() }
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({ data }))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ apiBase: `http://127.0.0.1:${server.address().port}`, apiKey: 'fixture', email: 'test@example.com' }))
  t.after(async () => {
    await new Promise(resolve => server.close(resolve))
    rmSync(dir, { recursive: true, force: true })
  })
  const env = { EASYKOL_CONFIG_DIR: dir, EASYKOL_API_BASE: `http://127.0.0.1:${server.address().port}`, EASYKOL_SEARCH_SESSION_BUDGET: '20' }
  const run = async (...args) => JSON.parse((await promisify(execFile)(process.execPath, [entry, ...args], { env, timeout: 7000 })).stdout).data
  const failure = (code, matches) => err => err.code === code && matches.test(JSON.parse(err.stdout).error.message)
  const spent = () => JSON.parse(readFileSync(join(dir, 'search-session.json'))).spent
  const source = ['--method', 'instagram_keyword', '--project-id', projectId, '--term', 'woodblock', '--count', '200', '--options-json', '{"contentType":"reel","sortType":"clips"}']
  const full = ['--lane', 'instagram-keyword', '--project-id', projectId, '--term', 'woodblock', '--filters-json', '{"hasEmail":true}', '--options-json', '{"searchType":"reel"}']
  const submitSource = ['source-discovery-submit', ...source, '--idempotency-key', sourceKey]
  const submitFull = ['full-discovery-submit', ...full, '--idempotency-key', submissionId]

  assert.equal((await run('source-discovery-quote', ...source)).taskPoints, 2)
  assert.deepEqual(requests.at(-1), ['POST', sourceURL + '/quote', sourceBody])
  quotePoints = 3
  await assert.rejects(run(...submitSource), failure(8, /budget/i))
  quotePoints = 2
  await assert.rejects(run(...submitSource), failure(5, new RegExp(sourceKey)))
  assert.equal((await run(...submitSource)).taskId, sourceId)
  assert.equal(spent(), 20)
  assert.equal((await run(...submitSource)).taskId, sourceId)
  assert.deepEqual(requests.at(-1), ['GET', sourceURL + '/tasks/' + sourceId, null])
  const submissions = requests.filter(([, url]) => url === sourceURL + '/tasks')
  assert.equal(submissions.length, 2)
  for (const [, , body] of submissions) assert.deepEqual(body, { ...sourceBody, idempotencyKey: sourceKey })
  await assert.rejects(run(...submitSource.map(v => v === 'woodblock' ? 'other term' : v)), failure(6, /different/))
  assert.equal((await run('source-discovery-status', '--task-id', sourceId)).status, 'PROCESSING')
  assert.equal((await run('source-discovery-results', '--task-id', sourceId, '--page', '2', '--page-size', '35')).data[0].kolId, 'fern')
  assert.deepEqual(requests.at(-1), ['GET', sourceURL + '/tasks/' + sourceId + '/results?page=2&pageSize=35', null])

  assert.equal((await run('full-discovery-quote', ...full)).totalPoints, null)
  assert.deepEqual(requests.at(-1), ['POST', fullURL + '/quote', fullBody])
  await assert.rejects(run(...submitFull), failure(8, /no quoted cap/))
  assert.equal(requests.some(([method, url]) => method === 'POST' && url === fullURL + '/tasks'), false)
  assert.equal((await run(...submitFull, '--confirm-spend')).taskId, fullId)
  assert.deepEqual(requests.at(-1), ['POST', fullURL + '/tasks', { ...fullBody, submissionId }])
  assert.equal((await run('full-discovery-status', '--task-id', fullId)).chargedPoints, 2.3)
  assert.equal(spent(), 43)
  await run(...submitFull)
  assert.equal(spent(), 43)
  assert.deepEqual(requests.at(-1), ['GET', fullURL + '/tasks/' + fullId, null])
  assert.equal((await run('full-discovery-list', '--project-id', projectId, '--cursor', 'opaque+/=', '--limit', '12')).items[0].taskId, fullId)
  assert.deepEqual(requests.at(-1), ['GET', fullURL + '/tasks?projectId=sample&cursor=opaque%2B%2F%3D&limit=12', null])
  assert.equal((await run('full-discovery-results', '--task-id', fullId, '--offset', '37', '--limit', '10')).items[0].kolId, 'reed')
  assert.deepEqual(requests.at(-1), ['GET', fullURL + '/tasks/' + fullId + '/results?offset=37&limit=10', null])

  await run('source-discovery-quote', '--method', 'tiktok_following', '--project-id', projectId, '--seeds', 'one,two')
  assert.deepEqual(requests.at(-1)[2], { projectId, method: 'tiktok_following', uniqueIds: ['one','two'] })
  await run('source-discovery-quote', '--method', 'instagram_recommended_list', '--project-id', projectId, '--term', 'https://www.instagram.com/demo/')
  assert.deepEqual(requests.at(-1)[2].profileUrls, ['https://www.instagram.com/demo/'])
  for (const [method, expected] of [
    ['tiktok_keyword', { searchInput: 'sample', sortType: 0, publishTimeType: 0, maxCount: 300 }],
    ['tiktok_hashtag', { tag: 'sample', maxVideoCount: 300 }],
    ['tiktok_bgm', { musicUrl: 'https://www.tiktok.com/music/example-1234567890', maxVideoCount: 300 }],
    ['tiktok_followers', { uniqueId: 'sample', maxCount: 300 }],
    ['instagram_hashtag', { tag: 'sample', maxVideoCount: 300 }],
    ['instagram_following', { username: 'sample', maxCount: 300 }],
    ['instagram_followers', { username: 'sample', maxCount: 300 }],
    ['instagram_tagged', { username: 'sample', maxVideoCount: 300 }],
    ['youtube_keyword', { searchInput: 'sample', maxVideoCount: 300 }],
  ]) {
    await run('source-discovery-quote', '--method', method, '--project-id', projectId, '--term', expected.musicUrl ?? 'sample', '--count', '300')
    assert.deepEqual(requests.at(-1)[2], { method, projectId, ...expected })
  }
  const count = requests.length
  await assert.rejects(run('full-discovery-list', '--limit', '51'), failure(6, /--limit/))
  await assert.rejects(run('source-discovery-quote', '--method', 'instagram_followers', '--project-id', projectId, '--seeds', 'bad'), failure(6, /--seeds/))
  await assert.rejects(run('full-discovery-submit', ...full, '--idempotency-key', 'not-uuid'), failure(6, /UUID/))
  for (const [flag, value] of [
    ['--filters-json', '{"unknown":true}'],
    ['--filters-json', '{"followerRanges":[{"min":100,"ignored":50}]}'],
    ['--options-json', '{"sort_by":"irrelevant"}'],
  ]) {
    const args = ['full-discovery-quote', '--lane', 'instagram-keyword', '--project-id', projectId, '--term', 'topic', flag, value]
    await assert.rejects(run(...args), failure(6, /--filters-json|--options-json|followerRanges/))
  }
  assert.equal(requests.length, count)

  const settle = ['full-discovery-settle', '--task-id', settleId]
  const chargedPath = fullURL + '/tasks/' + settleId + '/settle'
  await assert.rejects(run(...settle), failure(8, /27 creators.*1.1 AI credits/))
  await assert.rejects(run(...settle, '--confirm-spend', '--max-points', '1'), failure(8, /1.1 AI credits/))
  assert.equal(requests.some(([, url]) => url === chargedPath), false)
  settlementStatus = { ...pending, status: 'PROCESSING' }
  await assert.rejects(run(...settle, '--confirm-spend'), failure(6, /no result/))
  settlementStatus = { ...pending, pendingSettlement: null }
  await assert.rejects(run(...settle, '--confirm-spend'), failure(5, /amount/))
  settlementStatus = pending
  settlementResponse = 'redirect'
  await assert.rejects(run(...settle, '--confirm-spend'), failure(5, /same task/))
  assert.equal(requests.some(([, url]) => url === '/unexpected'), false)
  settlementResponse = 'disconnect'
  await assert.rejects(run(...settle, '--confirm-spend'), failure(5, /same task/))
  assert.deepEqual(requests.at(-1), ['POST', chargedPath, {}])
  assert.equal((await run(...settle)).chargedPoints, 1.1)
  assert.deepEqual(requests.at(-1), ['GET', fullURL + '/tasks/' + settleId, null])
  settlementResponse = 'ok'
  settlementStatus = pending
  assert.equal((await run(...settle, '--confirm-spend', '--max-points', '1.1')).chargedPoints, 1.1)
  assert.equal(spent(), 54)
})

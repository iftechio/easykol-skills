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

function entryPath() {
  return process.env.EASYKOL_TEST_ENTRY
    || fileURLToPath(new URL('../dist/index.js', import.meta.url))
}

test('social-data and social-data-limits run without a paid budget across 8 platforms', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'easykol-social-data-'))
  const requests = []
  const server = createServer(async (req, res) => {
    let raw = ''
    for await (const chunk of req) raw += chunk
    requests.push({
      method: req.method,
      path: req.url,
      budgetHeader: req.headers['x-easykol-budget-id'] ?? null,
      body: raw ? JSON.parse(raw) : undefined,
    })
    res.setHeader('content-type', 'application/json')
    if (req.url === '/external/v1/data/limits') {
      return res.end(JSON.stringify({ data: { free: true, creditsCost: 0, limits: { qps: 2, qpm: 120 } } }))
    }
    return res.end(JSON.stringify({ data: { ok: true, echoedPath: req.url, echoedBody: raw ? JSON.parse(raw) : null } }))
  })
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve))
    rmSync(dir, { recursive: true, force: true })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  // Deliberately DO NOT write active-budget.json: free social-data calls must never require a paid budget lock.
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ apiBase: base, apiKey: 'fixture', email: 'caller@example.com' }))

  const run = (args) => execute(process.execPath, [entryPath(), ...args], {
    env: { ...process.env, EASYKOL_CONFIG_DIR: dir, EASYKOL_API_BASE: base },
  })

  const limits = JSON.parse((await run(['social-data-limits'])).stdout).data
  assert.equal(limits.free, true)
  assert.equal(limits.creditsCost, 0)

  const xUser = JSON.parse((await run(['social-data', '--endpoint', 'x/user', '--target', 'example_handle'])).stdout).data
  assert.equal(xUser.echoedPath, '/external/v1/data/x/user')
  assert.deepEqual(xUser.echoedBody, { username: 'example_handle' })

  const xTweets = JSON.parse((await run(['social-data', '--endpoint', '/external/v1/data/x/tweets', '--ids', '111,222'])).stdout).data
  assert.deepEqual(xTweets.echoedBody, { tweetIds: ['111', '222'] })

  const xTweetsTarget = JSON.parse((await run(['social-data', '--endpoint', 'x/tweets', '--target', 'https://x.com/demo/status/1891234567890'])).stdout).data
  assert.deepEqual(xTweetsTarget.echoedBody, { tweetIds: ['https://x.com/demo/status/1891234567890'] })

  const reddit = JSON.parse((await run(['social-data', '--endpoint', 'reddit/posts', '--subreddit', 'r/SaaS', '--sort', 'new', '--limit', '5'])).stdout).data
  assert.deepEqual(reddit.echoedBody, { subreddit: 'SaaS', sort: 'new', limit: 5 })

  const redditSubUrl = JSON.parse((await run(['social-data', '--endpoint', 'reddit/posts', '--target', 'https://www.reddit.com/r/ChatGPT/'])).stdout).data
  assert.deepEqual(redditSubUrl.echoedBody, { subreddit: 'ChatGPT' })

  const ttGeo = JSON.parse((await run(['tiktok-comment-country', '--video-id', 'https://www.tiktok.com/@creator/video/7382910293847102938?is_from_webapp=1'])).stdout).data
  assert.equal(ttGeo.echoedPath, '/external/v1/video-comments/tiktok-country?videoId=7382910293847102938')

  const li = JSON.parse((await run(['social-data', '--endpoint', 'linkedin/company', '--target', 'example-co'])).stdout).data
  assert.deepEqual(li.echoedBody, { companySlug: 'example-co' })

  const threadsPost = JSON.parse((await run(['social-data', '--endpoint', 'threads/post', '--target', 'demo', '--code', 'ABC123'])).stdout).data
  assert.deepEqual(threadsPost.echoedBody, { username: 'demo', code: 'ABC123' })

  const ytRelated = JSON.parse((await run(['social-data', '--endpoint', 'youtube/related', '--target', 'dQw4w9WgXcQ', '--limit', '10'])).stdout).data
  assert.deepEqual(ytRelated.echoedBody, { videoId: 'dQw4w9WgXcQ', count: 10 })

  // Validation failures exit 6 before sending any HTTP request
  const sentBeforeErrors = requests.length
  await assert.rejects(run(['social-data', '--endpoint', 'unknown/path', '--target', 'x']), { code: 6 })
  await assert.rejects(run(['social-data', '--endpoint', 'x/tweets', '--ids', '1,2,3,4,5,6,7,8,9,10,11']), { code: 6 })
  await assert.rejects(run(['social-data', '--endpoint', 'reddit/posts', '--subreddit', 'SaaS', '--limit', '99']), { code: 6 })
  await assert.rejects(run(['social-data', '--endpoint', 'instagram/user']), { code: 6 })
  assert.equal(requests.length, sentBeforeErrors)
  assert.ok(requests.every((r) => r.budgetHeader === null))
})

test('creator-recent-posts forwards validated --content-type to backend', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'easykol-recent-content-type-'))
  const requests = []
  const server = createServer(async (req, res) => {
    let raw = ''
    for await (const chunk of req) raw += chunk
    requests.push({ path: req.url, body: raw ? JSON.parse(raw) : undefined })
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({ data: { items: [], truncated: false, billing: { unit: 'AI_CREDIT', basis: 'per_query', ratePoints: 0.1, maxPoints: 0.1, chargedPoints: 0.1 } } }))
  })
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve))
    rmSync(dir, { recursive: true, force: true })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ apiBase: base, apiKey: 'fixture', email: 'caller@example.com' }))
  writeFileSync(join(dir, 'active-budget.json'), JSON.stringify({ budgetId: 'bgt_fixture', status: 'ACTIVE', label: null, maxPoints: 100, spentPoints: 0, reservedPoints: 0, remainingPoints: 100 }))

  const run = (args) => execute(process.execPath, [entryPath(), ...args], {
    env: { ...process.env, EASYKOL_CONFIG_DIR: dir, EASYKOL_API_BASE: base },
  })

  await run(['creator-recent-posts', '--url', 'https://www.youtube.com/@example', '--limit', '10', '--content-type', 'shorts'])
  assert.deepEqual(requests, [
    { path: '/external/v1/creators/recent-posts', body: { url: 'https://www.youtube.com/@example', limit: 10, contentType: 'shorts' } },
  ])
  await assert.rejects(
    run(['creator-recent-posts', '--url', 'https://www.youtube.com/@example', '--content-type', 'invalid']),
    { code: 6 },
  )
})

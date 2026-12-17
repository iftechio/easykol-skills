import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const api = fileURLToPath(new URL('../../skills/easykol/scripts/api.cjs', import.meta.url))
const verifier = fileURLToPath(new URL('../../skills/easykol/scripts/verify-post-citations.cjs', import.meta.url))

function verify(cwd, input) {
  return spawnSync(process.execPath, [verifier], {
    cwd, input, encoding: 'utf8', timeout: 5000,
    env: { EASYKOL_CONFIG_DIR: cwd, EASYKOL_API_BASE: 'http://127.0.0.1:1' },
  })
}

test('verifies excerpts against the saved stdout of creator-recent-posts', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'easykol-citations-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const profileUrl = 'https://www.instagram.com/example_press/'
  const firstPost = {
    id: 'block-print',
    text: 'I carved the block. Then I printed the pattern on linen.',
    url: 'https://www.instagram.com/p/ExampleLinen/',
    publishedAt: '2026-09-01T12:34:56.000Z',
  }
  const secondPost = { id: 'book-cover', text: 'I painted the cover in gouache.' }
  const requests = []
  const server = createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    requests.push({ method: req.method, path: req.url, body: JSON.parse(body) })
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({ data: { platform: 'INSTAGRAM', profileUrl, items: [firstPost, secondPost] } }))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ apiBase: `http://127.0.0.1:${server.address().port}`, apiKey: 'fixture', email: 'tester@example.com' }))
  writeFileSync(join(dir, 'active-budget.json'), JSON.stringify({ budgetId: 'bgt_fixture', status: 'ACTIVE', label: null, maxPoints: 1000, spentPoints: 0, reservedPoints: 0, remainingPoints: 1000 }))
  const { stdout } = await promisify(execFile)(process.execPath, [api, 'creator-recent-posts', '--url', profileUrl, '--limit', '2'], {
    env: { EASYKOL_CONFIG_DIR: dir, EASYKOL_API_BASE: `http://127.0.0.1:${server.address().port}` },
    timeout: 10000,
  })
  assert.deepEqual(requests, [{ method: 'POST', path: '/external/v1/creators/recent-posts', body: { url: profileUrl, limit: 2 } }])
  writeFileSync(join(dir, 'recent.json'), stdout)

  const first = { receipt: 'recent.json', profileUrl, postId: firstPost.id, quote: 'I printed the pattern on linen.' }
  const second = { receipt: join(dir, 'recent.json'), profileUrl, postId: secondPost.id, quote: 'painted the cover' }
  const good = verify(dir, JSON.stringify([first, second]))
  assert.equal(good.status, 0, good.stderr)
  const rows = JSON.parse(good.stdout)
  assert.deepEqual(rows.map(row => [row.index, row.ok, row.field, row.quote, row.url, row.publishedAt]), [
    [0, true, 'data.items[0].text', first.quote, firstPost.url, firstPost.publishedAt],
    [1, true, 'data.items[1].text', second.quote, null, null],
  ])

  const invalid = [
    { ...first, profileUrl: 'https://www.instagram.com/example_binder/' },
    { ...first, postId: 'unlisted' },
    { ...first, quote: second.quote },
    { ...first, quote: 'I carved the block. I painted the cover in gouache.' },
    { ...first, quote: 'I embroidered the pattern myself.' },
  ]
  const mixed = verify(dir, JSON.stringify([...invalid, first]))
  assert.equal(mixed.status, 1, mixed.stderr)
  const results = JSON.parse(mixed.stdout)
  assert.equal(results.length, invalid.length + 1)
  for (const [index, row] of results.slice(0, -1).entries()) {
    assert.equal(row.index, index)
    assert.equal(row.ok, false)
    assert.match(row.reason, /\S/)
  }
  assert.deepEqual(results.at(-1), { ...rows[0], index: invalid.length })
})

test('rejects malformed JSON and non-array inputs with exit 2', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'easykol-invalid-citations-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  for (const input of ['[', '{"receipt":"recent.json"}']) {
    const result = verify(dir, input)
    assert.equal(result.status, 2, result.stderr)
  }
})

import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const execute = promisify(execFile)
const entry =
  process.env.EASYKOL_TEST_ENTRY ||
  fileURLToPath(new URL('../dist/index.js', import.meta.url))

function createRunner(configDir, apiBase) {
  return (args) =>
    execute(process.execPath, [entry, ...args], {
      env: { ...process.env, EASYKOL_CONFIG_DIR: configDir, EASYKOL_API_BASE: apiBase },
    })
}

test('competitor research commands plan, submit under budget, recover by requestId, read paginated items/creators, contacts, and shortlist', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'easykol-competitor-research-'))
  const planFile = join(dir, 'plan.json')
  const reportFile = join(dir, 'report.json')
  const runId = '3e17caad-17ff-44c7-8f8b-a1fb09cd1668'
  const requestId = 'comp-acme-20261216'
  const calls = []

  const planResponse = {
    brand: 'AcmeCam',
    products: ['Acme X5'],
    keywords: ['AcmeCam', 'Acme X5'],
    hashtags: ['acmecam'],
    accounts: ['https://www.instagram.com/acmecam'],
    platforms: ['TIKTOK', 'INSTAGRAM'],
    depth: 'standard',
    charge: { quoted: 20, charged: 0, refunded: 0, net: 0 },
    suggestedDateRange: { fromDate: '2026-09-18', toDate: '2026-12-16' },
  }

  const server = createServer(async (req, res) => {
    let raw = ''
    for await (const chunk of req) raw += chunk
    const url = new URL(req.url, 'http://127.0.0.1')
    calls.push({
      method: req.method,
      path: url.pathname,
      query: Object.fromEntries(url.searchParams.entries()),
      budgetId: req.headers['x-easykol-budget-id'],
      body: raw ? JSON.parse(raw) : undefined,
    })

    res.setHeader('content-type', 'application/json')
    if (req.method === 'POST' && url.pathname === '/external/v1/competitor-research/plans') {
      return res.end(JSON.stringify({ statusCode: 1000, data: planResponse }))
    }
    if (req.method === 'POST' && url.pathname === '/external/v1/competitor-research/runs') {
      res.setHeader('x-budget-id', 'bgt_comp_1')
      res.setHeader('x-budget-status', 'ACTIVE')
      res.setHeader('x-budget-max-points', '50')
      res.setHeader('x-budget-spent-points', '20')
      res.setHeader('x-budget-remaining-points', '30')
      return res.end(
        JSON.stringify({
          statusCode: 1000,
          data: {
            id: runId,
            requestId,
            status: 'queued',
            charge: { quoted: 20, charged: 20, refunded: 0, net: 20 },
            webUrl: `https://app.easykol.com/competitorResearch/${runId}`,
            replayed: false,
          },
        }),
      )
    }
    if (req.method === 'GET' && url.pathname === '/external/v1/competitor-research/runs') {
      return res.end(
        JSON.stringify({
          statusCode: 1000,
          data: {
            items: [{ id: runId, status: 'completed', webUrl: `https://app.easykol.com/competitorResearch/${runId}` }],
            page: 1,
            pageSize: 20,
            hasMore: false,
          },
        }),
      )
    }
    if (
      req.method === 'GET' &&
      url.pathname === `/external/v1/competitor-research/runs/by-request/${requestId}`
    ) {
      return res.end(
        JSON.stringify({
          statusCode: 1000,
          data: { id: runId, webUrl: `https://app.easykol.com/competitorResearch/${runId}` },
        }),
      )
    }
    if (req.method === 'GET' && url.pathname === `/external/v1/competitor-research/runs/${runId}`) {
      const summaryOnly = url.searchParams.get('summaryOnly') === 'true'
      return res.end(
        JSON.stringify({
          statusCode: 1000,
          data: {
            id: runId,
            status: 'completed',
            webUrl: `https://app.easykol.com/competitorResearch/${runId}`,
            summary: { totalItems: 2, totalCreators: 1, byCategory: { disclosed: 1, signal: 1, mention: 0 } },
            ...(summaryOnly ? {} : { items: [{ postId: 'p1' }], creators: [{ creatorId: 'c1' }] }),
          },
        }),
      )
    }
    if (req.method === 'GET' && url.pathname === `/external/v1/competitor-research/runs/${runId}/items`) {
      return res.end(
        JSON.stringify({
          statusCode: 1000,
          data: {
            runId,
            total: 2,
            filteredTotal: 1,
            offset: 0,
            limit: 10,
            nextOffset: null,
            hasMore: false,
            items: [{ postId: 'p1', category: 'disclosed' }],
          },
        }),
      )
    }
    if (req.method === 'GET' && url.pathname === `/external/v1/competitor-research/runs/${runId}/creators`) {
      return res.end(
        JSON.stringify({
          statusCode: 1000,
          data: {
            runId,
            total: 1,
            filteredTotal: 1,
            offset: 0,
            limit: 10,
            nextOffset: null,
            hasMore: false,
            creators: [{ creatorId: 'c1', platform: 'TIKTOK' }],
          },
        }),
      )
    }
    if (req.method === 'POST' && url.pathname === `/external/v1/competitor-research/runs/${runId}/contacts`) {
      return res.end(
        JSON.stringify({
          statusCode: 1000,
          data: { items: [{ platform: 'TIKTOK', creatorId: 'c1', links: [], emails: ['a@example.com'], emailStatus: 'available' }] },
        }),
      )
    }
    if (req.method === 'POST' && url.pathname === `/external/v1/competitor-research/runs/${runId}/shortlist`) {
      return res.end(
        JSON.stringify({
          statusCode: 1000,
          data: { batchId: 'b1', status: 'completed', added: 1, existing: 0, missing: 0, failed: 0 },
        }),
      )
    }
    res.statusCode = 404
    res.end(JSON.stringify({ error: 'NOT_FOUND' }))
  })

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve))
    rmSync(dir, { recursive: true, force: true })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ apiBase: base, apiKey: 'fixture', email: 'user@example.com' }))
  const run = createRunner(dir, base)

  // 1. Plan generation is free and works without an active budget
  const planOut = JSON.parse(
    (await run(['competitor-research-plan', '--brand', 'AcmeCam', '--platforms', 'TIKTOK,INSTAGRAM', '--output', planFile])).stdout,
  ).data
  assert.equal(planOut.brand, 'AcmeCam')
  assert.equal(planOut.savedPlanPath, planFile)
  assert.equal(statSync(planFile).mode & 0o777, 0o600)
  assert.equal(JSON.parse(readFileSync(planFile, 'utf8')).brand, 'AcmeCam')

  // 2. Submitting without an active user budget is blocked locally with exit code 8
  await assert.rejects(
    run(['competitor-research-submit', '--plan-file', planFile, '--request-id', requestId]),
    { code: 8 },
  )

  // 3. With active budget, submit unwraps planFile (stripping charge & suggestedDateRange) and sends X-EasyKOL-Budget-Id
  writeFileSync(
    join(dir, 'active-budget.json'),
    JSON.stringify({
      budgetId: 'bgt_comp_1',
      mode: 'server',
      status: 'ACTIVE',
      label: 'competitor test',
      maxPoints: 50,
      spentPoints: 0,
      reservedPoints: 0,
      remainingPoints: 50,
    }),
  )
  const submitOut = JSON.parse(
    (await run(['competitor-research-submit', '--plan-file', planFile, '--request-id', requestId])).stdout,
  ).data
  assert.equal(submitOut.id, runId)
  assert.equal(submitOut.webUrl, `https://app.easykol.com/competitorResearch/${runId}`)
  const submitCall = calls.find((c) => c.path === '/external/v1/competitor-research/runs' && c.method === 'POST')
  assert.equal(submitCall.budgetId, 'bgt_comp_1')
  assert.equal(submitCall.body.fromDate, '2026-09-18')
  assert.equal(submitCall.body.toDate, '2026-12-16')
  assert.equal('charge' in submitCall.body.plan, false)
  assert.equal('suggestedDateRange' in submitCall.body.plan, false)

  // 4. List, recover status by --request-id, read items, creators, full report to file, contacts, shortlist
  const listOut = JSON.parse((await run(['competitor-research-list'])).stdout).data
  assert.equal(listOut.items[0].id, runId)

  const statusOut = JSON.parse((await run(['competitor-research-status', '--request-id', requestId])).stdout).data
  assert.equal(statusOut.status, 'completed')
  assert.equal(statusOut.items, undefined)

  const itemsOut = JSON.parse(
    (await run(['competitor-research-items', '--run-id', runId, '--category', 'disclosed,signal', '--sort-by', 'views', '--limit', '10'])).stdout,
  ).data
  assert.equal(itemsOut.items[0].postId, 'p1')

  const creatorsOut = JSON.parse(
    (await run(['competitor-research-creators', '--run-id', runId, '--platform', 'TIKTOK', '--sort-by', 'disclosed', '--limit', '10'])).stdout,
  ).data
  assert.equal(creatorsOut.creators[0].creatorId, 'c1')

  const reportOut = JSON.parse(
    (await run(['competitor-research-report', '--run-id', runId, '--output', reportFile])).stdout,
  ).data
  assert.equal(reportOut.outputPath, reportFile)
  assert.equal(statSync(reportFile).mode & 0o777, 0o600)
  assert.equal(JSON.parse(readFileSync(reportFile, 'utf8')).items[0].postId, 'p1')

  const contactsOut = JSON.parse(
    (await run(['competitor-research-contacts', '--run-id', runId, '--creators', 'TIKTOK:c1', '--include-emails'])).stdout,
  ).data
  assert.deepEqual(contactsOut.items[0].emails, ['a@example.com'])

  const shortlistOut = JSON.parse(
    (await run(['competitor-research-shortlist', '--run-id', runId, '--project-id', 'proj-1', '--creators', 'TIKTOK:c1'])).stdout,
  ).data
  assert.equal(shortlistOut.added, 1)
})

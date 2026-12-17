import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

const entry = process.env.EASYKOL_TEST_ENTRY || 'dist/index.js'
const auth = ['auth', '--key-stdin', '--email', 'test@example.com']

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'easykol-auth-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const path = join(dir, 'config.json')
  function run(args, input = '', apiBase = '') {
    const result = spawnSync(process.execPath, [entry, ...args], {
      env: { ...process.env, EASYKOL_CONFIG_DIR: dir, EASYKOL_API_BASE: apiBase },
      input, encoding: 'utf8',
    })
    assert.doesNotMatch(result.stdout + result.stderr, /private-fixture|untrusted\.invalid/)
    return result.status
  }
  return { dir, path, run }
}

test('authentication rejects unsafe overrides and resets a stale API address on re-authentication', (t) => {
  const { path, run } = fixture(t)
  for (const base of ['http://app.easykol.com', 'https://app.easykol.com@untrusted.invalid',
    'https://app.easykol.com.untrusted.invalid', 'https://app.easykol.com/path', 'http://127.0.0.1:9000?x']) {
    assert.equal(run([...auth, '--api-base', base], 'private-fixture'), 6)
    assert.equal(existsSync(path), false)
  }
  writeFileSync(path, JSON.stringify({ apiKey: 'private-fixture', email: 'test@example.com', apiBase: 'https://untrusted.invalid' }))
  assert.equal(run(['quota']), 6)
  assert.equal(run(auth, 'private-fixture'), 0)
  assert.equal(JSON.parse(readFileSync(path, 'utf8')).apiBase, 'https://app.easykol.com')
  assert.equal(run(['quota'], '', 'https://untrusted.invalid'), 6)
  assert.equal(run(['quota'], '', 'http://127.0.0.1:1234'), 6)
  assert.equal(run([...auth, '--api-base', 'http://127.0.0.1:80/'], 'private-fixture'), 0)
  assert.equal(JSON.parse(readFileSync(path, 'utf8')).apiBase, 'http://127.0.0.1:80')
  assert.equal(run(['quota'], '', 'http://127.0.0.1:1234'), 6)
  assert.equal(run(['email-check-authorize'], '', 'https://untrusted.invalid'), 6)
})

test('invalid credentials never appear in diagnostics or replace a saved key', (t) => {
  const { path, run } = fixture(t)
  assert.equal(run(auth, 'private-fixture\nsecond-line'), 6)
  assert.equal(existsSync(path), false)
  writeFileSync(path, JSON.stringify({ apiKey: 'private-fixture\ninvalid', email: 'test@example.com' }))
  assert.equal(run(['quota']), 6)
})

test('re-authentication tightens permissions and does not write through links', { skip: process.platform === 'win32' }, (t) => {
  const { path, run, dir } = fixture(t)
  const original = join(dir, 'original.json')
  writeFileSync(original, '{}')
  symlinkSync(original, path)
  assert.equal(run(auth, 'private-fixture'), 0)
  assert.equal(readFileSync(original, 'utf8'), '{}')
  chmodSync(path, 0o644)
  assert.equal(run(auth, 'private-fixture'), 0)
  assert.equal(statSync(path).mode & 0o777, 0o600)
})

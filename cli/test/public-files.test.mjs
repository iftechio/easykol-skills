import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

test('public file check scans tracked blobs from cli/ and reports only paths and rule names', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'easykol-public-files-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  mkdirSync(join(dir, 'cli'))
  const env = { ...process.env }
  for (const key of Object.keys(env)) if (key.startsWith('GIT_')) delete env[key]
  const git = (...args) => execFileSync('git', args, { cwd: dir, env })
  const script = fileURLToPath(new URL('../scripts/check-public-files.mjs', import.meta.url))
  const check = () => spawnSync(process.execPath, [script], { cwd: join(dir, 'cli'), env, encoding: 'utf8' })
  git('init', '--quiet')
  writeFileSync(join(dir, '.env.example'), 'KEY=ek_xxx\nEMAIL=test@example.com')
  const token = 'ekdf_' + 't'.repeat(43)
  writeFileSync(join(dir, 'untracked'), token)
  symlinkSync('untracked', join(dir, 'link'))
  git('add', '-f', '.env.example', 'link')
  const clean = check()
  assert.equal(clean.status, 0, clean.stderr)

  writeFileSync(join(dir, '.env.local'), '')
  writeFileSync(join(dir, 'file with spaces.md'), [
    '-----BEGIN ' + 'OPENSSH PRIVATE KEY-----',
    'postgresql://' + 'user:placeholder123@example.invalid/db',
    token,
    'fixture@' + 'internal.test',
    '/Users/' + 'fixture/doc.txt',
  ].join('\n'))
  git('add', '-f', '.env.local', 'file with spaces.md')
  const failed = check()
  assert.equal(failed.status, 1)
  assert.equal(failed.stdout, '')
  assert.deepEqual(failed.stderr.trim().split('\n'), [
    '".env.local": credential file',
    ...['private key', 'database credentials', 'EasyKOL token', 'non-example email', 'local user path']
      .map((rule) => `"file with spaces.md": ${rule}`),
  ])
})

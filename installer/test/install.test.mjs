import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, readFile, writeFile, symlink, lstat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { clients, configPlan, legacyEndpoints, locations, detect } from '../clients.mjs'
import { companionSkills, install, version } from '../install.mjs'
import { discover, endpoint } from '../discovery.mjs'

const read = file => readFile(file, 'utf8')
const json = async file => JSON.parse(await read(file))
const missing = file => assert.rejects(lstat(file), { code: 'ENOENT' })
async function put(file, value) {
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, value)
}
async function fixture(t) {
  const home = await mkdtemp(join(tmpdir(), 'easykol-agent-test-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  return {
    home, manifest: join(home, '.easykol-agent', 'manifest.json'),
    run: (command, selected = clients, opts = {}) => install({ command, home, selected, env: {}, ...opts }),
  }
}

for (const client of clients) {
  test(client + ' preview, install, status, prepare, repeat and uninstall', async t => {
    const { run, home, manifest } = await fixture(t)
    const { skill, config } = locations(home, client, {})
    assert.equal((await run('setup', [client], { dryRun: true })).updated, false)
    await missing(config)
    await missing(manifest)
    assert.equal((await run('setup', [client])).updated, true)
    const record = (await json(manifest)).targets[client]
    assert.match(record.checksum, /^[a-f0-9]{64}$/)
    assert.equal(record.version, version)
    assert.equal(Object.keys(record.companionSkills).length, companionSkills.length)
    assert.match(await read(join(skill, 'SKILL.md')), /OAuth/)
    for (const name of companionSkills) {
      assert.match(await read(join(dirname(skill), name, 'SKILL.md')), /^---/m)
    }
    if (client === 'codex') assert.ok((await read(config)).includes(endpoint))
    else assert.equal((await json(config)).mcpServers.easykol.url, endpoint)
    assert.equal((await run('status', [client])).targets[0].mcp, 'managed')
    assert.equal((await run('setup', [client])).updated, false)
    assert.equal((await run('prepare')).updated, false)
    assert.equal((await run('uninstall')).updated, true)
    await missing(config)
    await missing(skill)
    for (const name of companionSkills) await missing(join(dirname(skill), name))
    await missing(manifest)
    assert.equal((await run('uninstall')).updated, false)
  })
  test(client + ' preserves manual connections and pre-existing Skills', async t => {
    const { run, home } = await fixture(t)
    const { skill, config } = locations(home, client, {})
    const custom = client === 'codex' ? '[mcp_servers."easykol"]\ncommand = "other"' :
      '{"mcpServers":{"easykol":{"command":"other"}},"theme":"dark"}'
    await put(config, custom)
    await put(join(skill, 'SKILL.md'), 'manual')
    const info = (await run('setup', [client])).targets[0]
    assert.equal(info.mcp, 'preserved')
    assert.equal(info.skill, 'preserved')
    await run('prepare')
    await run('uninstall')
    assert.equal(await read(config), custom)
    assert.equal(await read(join(skill, 'SKILL.md')), 'manual')
  })
  test(client + ' never takes ownership of edits', async t => {
    const { run, home } = await fixture(t)
    const { skill, config } = locations(home, client, {})
    await run('setup', [client])
    const changed = client === 'codex' ? (await read(config)) + 'enabled = false\n' :
      '{"mcpServers":{"easykol":{"url":"https://example.org"}}}'
    await put(config, changed)
    await put(join(skill, 'notes.txt'), 'preserve')
    assert.equal((await run('prepare')).updated, false)
    await run('uninstall')
    assert.equal(await read(config), changed)
    assert.equal(await read(join(skill, 'notes.txt')), 'preserve')
  })
}

test('preserve Codex line separators and avoid moving user options to another section', () => {
  const before = 'model = "custom"'
  const { next, ownership } = configPlan('codex', before)
  const remove = raw => configPlan('codex', raw, ownership, true)
  assert.equal(remove(next).next, before)
  const after = '[mcp_servers.other]\ncommand = "other"'
  assert.equal(remove(next + after).next, before + '\n' + after)
  for (const suffix of ['# custom\nenabled = false', '[mcp_servers.easykol.http_headers]', 'args = []']) {
    assert.equal(remove(next + suffix).state, 'preserved')
  }
})

test('settings keep other clients and fields through install and removal', () => {
  for (const client of ['cursor', 'claude']) {
    const obj = { first: 1, mcpServers: { other: { args: ['{', '":', '}'] } }, theme: 'dark' }
    const { next, ownership } = configPlan(client, JSON.stringify(obj))
    assert.equal(JSON.parse(next).mcpServers.easykol.url, endpoint)
    assert.deepEqual(JSON.parse(configPlan(client, next, ownership, true).next), obj)
    for (const s of ['{"a":1,"a":2}', '{"n":9007199254740993}', '{"mcpServers":[]}', '{']) {
      assert.throws(() => configPlan(client, s))
    }
  }
})

test('prepare upgrades only older managed bundles and respects a newer version', async t => {
  const { run, manifest } = await fixture(t)
  await run('setup', ['cursor'])
  const data = await json(manifest)
  data.targets.cursor.version = '0.0.1'
  await put(manifest, JSON.stringify(data))
  assert.equal((await run('prepare')).updated, true)
  assert.equal((await json(manifest)).targets.cursor.version, version)
  data.targets.cursor.version = '9999.0.0'
  await put(manifest, JSON.stringify(data))
  assert.equal((await run('prepare')).targets[0].skill, 'newer')
  assert.equal((await run('setup', ['cursor'])).updated, false)
})

test('overlapping destinations roll back the first client on second write failure', async t => {
  const { run, home, manifest } = await fixture(t)
  const env = { CODEX_HOME: join(home, '.cursor') }
  const { config, skill } = locations(home, 'codex', env)
  await put(config, 'model = "custom"')
  await assert.rejects(run('setup', ['codex', 'cursor'], { env }), /Concurrent Skill edit/)
  assert.equal(await read(config), 'model = "custom"')
  await missing(skill)
  for (const name of companionSkills) await missing(join(dirname(skill), name))
  await missing(manifest)
})

test('upgrades 0.9.8 managed /mcp config to /mcp/core and installs companion skills while preserving custom edits', async t => {
  const legacyUrl = legacyEndpoints[0]
  for (const client of clients) {
    const { run, home, manifest } = await fixture(t)
    const { skill, config } = locations(home, client, {})
    // Simulate a 0.9.8 installation (legacy /mcp URL, primary skill only, no companionSkills in manifest)
    await run('setup', [client])
    for (const name of companionSkills) await rm(join(dirname(skill), name), { recursive: true })
    const saved = await json(manifest)
    delete saved.targets[client].companionSkills
    saved.targets[client].version = '0.9.8'
    await put(manifest, JSON.stringify(saved, null, 2))
    const legacyConfig = client === 'codex'
      ? (await read(config)).replace(endpoint, legacyUrl)
      : JSON.stringify({ mcpServers: { easykol: client === 'claude' ? { type: 'http', url: legacyUrl } : { url: legacyUrl } } }, null, 2) + '\n'
    await put(config, legacyConfig)
    // Pre-create one user-edited companion skill to confirm it is preserved
    const manualCompanion = join(dirname(skill), companionSkills[0], 'SKILL.md')
    await put(manualCompanion, 'custom user skill')

    const res = await run('prepare', [client])
    assert.equal(res.updated, true)
    assert.equal(res.targets[0].mcp, 'update')
    assert.equal(res.targets[0].skill, 'update')
    if (client === 'codex') assert.ok((await read(config)).includes(endpoint))
    else assert.equal((await json(config)).mcpServers.easykol.url, endpoint)
    assert.equal(await read(manualCompanion), 'custom user skill')
    for (const name of companionSkills.slice(1)) {
      assert.match(await read(join(dirname(skill), name, 'SKILL.md')), /^---/m)
    }
    const updatedManifest = (await json(manifest)).targets[client]
    assert.equal(updatedManifest.companionSkills[companionSkills[0]], undefined)
    assert.equal(Object.keys(updatedManifest.companionSkills).length, companionSkills.length - 1)

    // Uninstalling removes managed companions but keeps the user's edited companion
    await run('uninstall', [client])
    assert.equal(await read(manualCompanion), 'custom user skill')
    for (const name of companionSkills.slice(1)) await missing(join(dirname(skill), name))
  }
})

test('preserves unmanaged legacy /mcp entries without taking ownership', () => {
  const legacyUrl = legacyEndpoints[0]
  const codexManual = '[mcp_servers.custom]\nurl = "' + legacyUrl + '"\n'
  assert.equal(configPlan('codex', codexManual).state, 'preserved')
  const jsonManual = JSON.stringify({ mcpServers: { custom: { url: legacyUrl } } })
  assert.equal(configPlan('cursor', jsonManual).state, 'preserved')
  assert.equal(configPlan('claude', jsonManual).state, 'preserved')
})

test('do not follow a linked settings file or acquire another process lock', async t => {
  const { run, home, manifest } = await fixture(t)
  const lock = join(dirname(manifest), 'update.lock')
  await mkdir(lock, { recursive: true })
  await assert.rejects(run('setup'), { code: 'EEXIST' })
  await rm(lock, { recursive: true })
  const external = join(home, 'manual.json')
  await put(external, '{}')
  await symlink(external, join(home, '.claude.json'))
  await assert.rejects(run('setup'), /shared file/)
  await missing(manifest)
  assert.equal(await read(external), '{}')
})

test('detect PATH clients and reuse native plugins and shared Skills', async t => {
  const { run, home } = await fixture(t)
  await writeFile(join(home, 'codex'), '', { mode: 0o700 })
  assert.ok((await detect(home, { PATH: home })).includes('codex'))
  await put(join(home, '.codex/config.toml'), '[plugins."easykol@catalog"]\nenabled = true')
  await put(join(home, '.claude/plugins/installed_plugins.json'), '{"plugins":{"easykol@catalog":[{"scope":"user"}]}}')
  await put(join(home, '.agents/skills/easykol/SKILL.md'), 'shared')
  const { targets } = await run('setup')
  assert.deepEqual(targets.map(x => x.skill), ['plugin', 'plugin', 'preserved'])
  await run('uninstall')
  assert.equal(await read(join(home, '.agents/skills/easykol/SKILL.md')), 'shared')
})

test('do not re-enable disabled plugins or recreate a native connection after migration', async t => {
  const { run, home } = await fixture(t)
  await run('setup')
  const { config, skill } = locations(home, 'codex', {})
  await rm(skill, { recursive: true })
  await put(config, 'plugins."easykol@catalog".enabled = false')
  await put(join(home, '.claude/plugins/installed_plugins.json'), '{"plugins":{"easykol@catalog":[{"scope":"project"}]}}')
  await put(join(home, '.cursor/plugins/local/easykol/.cursor-plugin/plugin.json'), '{"name":"easykol"}')
  assert.equal((await run('setup')).updated, false)
  assert.equal((await run('prepare')).updated, false)
  await missing(skill)
  await run('uninstall')
  assert.equal(await read(config), 'plugins."easykol@catalog".enabled = false')
})

test('discovery requires a trusted OAuth challenge and PKCE, and caps attempts at three', async () => {
  const base = new URL(endpoint).origin
  const challenge = url => new Response(null, { status: 401, headers: { 'www-authenticate': 'Bearer resource_metadata="' + url + '"' } })
  const metadata = base + '/.well-known/oauth-protected-resource'
  let attempts = 0
  const wait = async () => {}
  const fake = async (url, init) => {
    assert.equal(init.redirect, 'error')
    assert.equal(init.headers?.Authorization, undefined)
    if (url === endpoint) return ++attempts < 3 ? new Response(null, { status: 503 }) : challenge(metadata)
    if (url === metadata) return Response.json({ resource: endpoint, authorization_servers: [base] })
    return Response.json({ issuer: base, code_challenge_methods_supported: ['S256'],
      registration_endpoint: base + '/register', authorization_endpoint: base + '/authorize', token_endpoint: base + '/token' })
  }
  assert.equal(await discover(fake, wait), true)
  assert.equal(attempts, 3)
  assert.equal(await discover(async () => challenge('https://example.org/metadata'), wait), false)
  attempts = 0
  assert.equal(await discover(async () => { attempts++; throw new Error('offline') }, wait), false)
  assert.equal(attempts, 3)
})

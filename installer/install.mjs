import { createHash, randomUUID } from 'node:crypto'
import { cp, lstat, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { clients, configPlan, detect, locations, pluginState } from './clients.mjs'

const primarySkill = 'easykol'
export const companionSkills = [
  'creator-discovery',
  'creator-vetting',
  'competitor-research',
  'pricing-analysis',
  'outreach',
  'campaign-review',
]
const skillSource = name => fileURLToPath(new URL('../skills/' + name, import.meta.url))
export const version = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).version

async function stat(path) {
  try { return await lstat(path) } catch (e) { if (e.code !== 'ENOENT') throw e }
}

async function read(path) {
  const s = await stat(path)
  if (!s) return null
  if (!s.isFile() || s.nlink !== 1) throw new Error('Cannot edit a shared file')
  return readFile(path, 'utf8')
}

async function checksum(dir) {
  const h = createHash('sha256')
  async function visit(relative) {
    for (const name of (await readdir(join(dir, relative))).sort()) {
      const key = relative + name
      const p = join(dir, key)
      const s = await lstat(p)
      if (s.isDirectory()) await visit(key + '/')
      else if (s.isFile()) h.update(JSON.stringify([key, s.size])).update(await readFile(p))
      else throw new Error('Unsupported file in the Skill')
    }
  }
  await visit('')
  return h.digest('hex')
}

async function atomic(path, before, next) {
  if (next === before) return
  const tmp = path + '.easykol-' + randomUUID()
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  try {
    if (next !== null) await writeFile(tmp, next, { flag: 'wx', mode: 0o600 })
    if (await read(path) !== before) throw new Error('Concurrent configuration edit')
    if (next === null) await rm(path)
    else await rename(tmp, path)
  } finally { await rm(tmp, { force: true }) }
}

function newer(installed) {
  if (!/^\d+\.\d+\.\d+$/.test(installed)) return true
  const previous = installed.split('.').map(Number)
  const current = version.split('.').map(Number)
  for (let i = 0; i < 3; i++) if (previous[i] !== current[i]) return previous[i] > current[i]
  return false
}

async function replaceSkill(src, path, before, after, undo, cleanup) {
  const tmp = path + '.stage-' + randomUUID()
  const backup = path + '.backup-' + randomUUID()
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  try {
    if (after) {
      await cp(src, tmp, { recursive: true, force: false, errorOnExist: true })
      if (await checksum(tmp) !== after) throw new Error('Incomplete Skill copy')
    }
    const s = await stat(path)
    if (s && !s.isDirectory()) throw new Error('Not a Skill directory')
    if ((s ? await checksum(path) : null) !== before) throw new Error('Concurrent Skill edit')
    if (before) await rename(path, backup)
    let installed = false
    undo.push(async () => {
      if (installed) {
        if (await checksum(path) !== after) throw new Error('Edited during update')
        await rm(path, { recursive: true })
      }
      if (before) await rename(backup, path)
    })
    if (after) {
      await rename(tmp, path)
      installed = true
    }
    if (before) cleanup.push(() => rm(backup, { recursive: true, force: true }))
  } finally { await rm(tmp, { recursive: true, force: true }) }
}

async function plan(home, client, env, cmd, record, bundled) {
  const loc = locations(home, client, env)
  const { config, root, skill } = loc
  const remove = cmd === 'uninstall'
  if (record && (record.skill !== skill || record.config !== config)) throw new Error('Home changed')
  const old = await read(config)
  const plugin = !remove && await pluginState(root, client, old)
  if (plugin) return { client, mcp: plugin, skill: plugin }
  const isNewer = Boolean(record?.version && newer(record.version))
  const rawMcp = configPlan(client, old, record?.mcp, remove)
  const mcp = isNewer && !remove && rawMcp.state === 'update' ? { state: 'managed' } : rawMcp
  const s = await stat(skill)
  const shared = !s && await stat(join(home, '.agents', 'skills', primarySkill))
  const shouldManage = record?.checksum && (!s || s.isDirectory())
  const digest = shouldManage && s ? await checksum(skill) : null
  let state
  if (shared || (s && (!shouldManage || digest !== record.checksum))) state = 'preserved'
  else if (remove) state = s ? 'remove' : 'absent'
  else if (isNewer) state = 'newer'
  else if (!s) state = 'add'
  else state = digest === bundled[primarySkill] && record.version === version ? 'managed' : 'update'

  const companions = []
  for (const name of companionSkills) {
    const dir = join(dirname(skill), name)
    const recorded = record?.companionSkills?.[name]
    const cs = await stat(dir)
    const cShared = !cs && await stat(join(home, '.agents', 'skills', name))
    const cManage = Boolean(recorded) && (!cs || cs.isDirectory())
    const cDigest = cManage && cs ? await checksum(dir) : null
    let cState
    if (cShared || (cs && (!cManage || cDigest !== recorded))) cState = 'preserved'
    else if (remove) cState = cs ? 'remove' : 'absent'
    else if (isNewer) cState = 'newer'
    else if (!['add', 'update', 'managed'].includes(state)) cState = 'skip'
    else if (!cs) cState = 'add'
    else cState = cDigest === bundled[name] && record?.version === version ? 'managed' : 'update'
    const cChange = ['add', 'update', 'remove'].includes(cState) && (cmd !== 'prepare' || Boolean(record?.checksum))
    companions.push({ name, dir, recorded, digest: cDigest, state: cState, change: cChange })
  }

  const effectiveSkillState = !remove && state === 'managed' &&
    companions.some(c => c.state === 'add' || c.state === 'update') ? 'update' : state
  const result = {
    client,
    mcp: mcp.state,
    skill: effectiveSkillState,
    installedVersion: s && digest === record?.checksum ? record?.version ?? null : null,
  }
  if (cmd === 'status') {
    if (result.skill === 'add') result.skill = 'missing'
    if (mcp.state === 'add') result.mcp = 'missing'
    return result
  }
  const changeConfig = Object.hasOwn(mcp, 'next') && (cmd !== 'prepare' || mcp.state === 'update')
  const changeSkill = ['update', 'remove', 'add'].includes(state) && (cmd !== 'prepare' || record?.checksum)
  const companionChanges = companions.filter(c => c.change)
  if (cmd === 'prepare' && mcp.state === 'add') result.mcp = 'missing'
  if (cmd === 'prepare' && result.skill === 'add' && !record?.checksum) result.skill = 'missing'
  if (!changeConfig && !changeSkill && !companionChanges.length && !remove) return result
  const next = { ...record, skill, config }
  if (changeConfig) next.mcp = mcp.ownership
  if (changeSkill && !remove) {
    next.checksum = bundled[primarySkill]
    next.version = version
  }
  if (!remove) {
    const nextCompanions = {}
    for (const c of companions) {
      if (c.change) nextCompanions[c.name] = bundled[c.name]
      else if (c.state === 'managed' && c.recorded) nextCompanions[c.name] = c.recorded
    }
    if (Object.keys(nextCompanions).length) {
      next.companionSkills = nextCompanions
      if (!changeSkill && companionChanges.length && record?.checksum) next.version = version
    } else delete next.companionSkills
  }
  return { ...result, async apply(records, undo, cleanup) {
    if (changeSkill) await replaceSkill(skillSource(primarySkill), skill, digest, remove ? null : bundled[primarySkill], undo, cleanup)
    for (const c of companionChanges) {
      await replaceSkill(skillSource(c.name), c.dir, c.digest, remove ? null : bundled[c.name], undo, cleanup)
    }
    if (changeConfig) {
      await atomic(config, old, mcp.next)
      undo.push(() => atomic(config, mcp.next, old))
    }
    if (remove) delete records[client]
    else records[client] = next
  } }
}

export async function install({ home, env, command, selected, dryRun }) {
  const root = join(home, '.easykol-agent')
  const manifest = join(root, 'manifest.json')
  const lock = join(root, 'update.lock')
  const commit = !dryRun && command !== 'status'
  const remove = command === 'uninstall'
  const undo = [], cleanup = []
  let committed = false
  if (commit) {
    await mkdir(root, { recursive: true, mode: 0o700 })
    if (!(await lstat(root)).isDirectory()) throw new Error('Invalid state directory')
    await mkdir(lock, { mode: 0o700 })
  }
  try {
    const previous = await read(manifest)
    const data = previous === null ? { schema: 1, targets: {} } : JSON.parse(previous)
    if (data.schema !== 1) throw new Error('Unknown manifest version')
    const records = data.targets
    if (!records || Array.isArray(records) || typeof records !== 'object') throw new Error('Bad manifest')
    const managed = clients.filter(c => Object.hasOwn(records, c))
    const targets = (remove || command === 'prepare') ? managed.filter(c => !selected || selected.includes(c))
      : selected ?? (command === 'setup' ? await detect(home, env) : clients)
    if (command === 'setup' && !targets.length) throw new Error('No supported client')
    const bundled = Object.fromEntries(await Promise.all(
      [primarySkill, ...companionSkills].map(async name => [name, await checksum(skillSource(name))]),
    ))
    const plans = []
    for (const name of targets) {
      try { plans.push(await plan(home, name, env, command, records[name], bundled)) }
      catch (err) { err.client = name; throw err }
    }
    const changes = plans.filter(p => p.apply)
    if (commit && changes.length) {
      for (const change of changes) await change.apply(records, undo, cleanup)
      await atomic(manifest, previous, Object.keys(records).length
        ? JSON.stringify({ schema: 1, targets: records }, null, 2) + '\n' : null)
    }
    committed = true
    return { command, version, dryRun, updated: commit && changes.length > 0,
      targets: plans.map(({ apply, ...info }) => ({
        ...info, installedVersion: commit && ['add','update'].includes(info.skill) ? version :
          commit && remove ? null : info.installedVersion,
      })) }
  } catch (err) {
    for (const rollback of undo.reverse()) {
      try { await rollback() } catch { err.rollbackIncomplete = true }
    }
    throw err
  } finally {
    if (commit) {
      if (committed) await Promise.allSettled(cleanup.map(fn => fn()))
      await rm(lock, { recursive: true, force: true })
    }
  }
}

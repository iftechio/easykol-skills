import { access, constants, readFile } from 'node:fs/promises'
import { delimiter, join, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { endpoint } from './discovery.mjs'

export const clients = ['codex', 'claude', 'cursor']
export function locations(home, client, env) {
  const override = client === 'codex' ? env.CODEX_HOME : client === 'claude' ? env.CLAUDE_CONFIG_DIR : null
  const root = override ? resolve(override) : join(home, '.' + client)
  const config = client === 'claude'
    ? (override ? join(root, '.claude.json') : join(home, '.claude.json'))
    : join(root, client === 'codex' ? 'config.toml' : 'mcp.json')
  return { config, skill: join(root, 'skills', 'easykol'), root }
}

export async function detect(home, env) {
  const found = []
  const extensions = process.platform === 'win32' ? ['.cmd', '.exe', '.bat', ''] : ['']
  for (const client of clients) {
    const paths = (env.PATH ?? '').split(delimiter).filter(Boolean)
      .flatMap(dir => extensions.map(ext => join(dir, client + ext)))
    paths.push(locations(home, client, env).root)
    if (client === 'cursor' && process.platform === 'darwin') paths.push('/Applications/Cursor.app')
    for (const file of paths) {
      try {
        await access(file, constants.X_OK)
        found.push(client)
        break
      } catch (err) { if (!['ENOENT', 'EACCES', 'ENOTDIR'].includes(err.code)) throw err }
    }
  }
  return found
}

async function optionalJson(file) {
  try { return JSON.parse(await readFile(file, 'utf8')) }
  catch (err) { if (err.code !== 'ENOENT') throw err }
}

export async function pluginState(root, client, config) {
  if (client === 'codex') {
    // A marketplace cache can outlive an uninstall. Check active registrations.
    const sections = (config ?? '').split(/(?=^[ \t]*\[)/m)
    if (sections.some(section =>
      /^\s*\[\s*plugins\s*\.\s*["']easykol@[^"']+["']\s*\]/i.test(section) &&
      /^\s*enabled\s*=\s*true\b/m.test(section))) return 'plugin'
    if (/["']easykol@[^"']+["']/i.test(config ?? '')) return 'preserved'
    return
  }
  const file = (...parts) => optionalJson(join(root, ...parts))
  if (client === 'cursor' && (await file('plugins', 'local', 'easykol', '.cursor-plugin', 'plugin.json'))?.name === 'easykol') {
    return 'preserved'
  }
  const registry = await file('plugins', 'installed_plugins.json')
  const entries = registry?.plugins ?? {}
  const name = Object.keys(entries).find(name => name.split('@')[0] === 'easykol')
  if (!name) return
  const settings = await file('settings.json')
  if (settings?.enabledPlugins?.[name] === false ||
      !Array.isArray(entries[name]) || !entries[name].some(item => item?.scope === 'user')) return 'preserved'
  return 'plugin'
}

const begin = '# BEGIN easykol-agent managed MCP'
export const legacyEndpoints = ['https://app.easykol.com/mcp']
const managedEndpoints = [endpoint, ...legacyEndpoints]
const codexBlock = url => [begin, '[mcp_servers.easykol]', 'url = "' + url + '"', '# END easykol-agent managed MCP'].join('\n')
const block = codexBlock(endpoint)
const jsonEntry = (client, url) => (client === 'claude' ? { type: 'http', url } : { url })
const plain = v => v && typeof v === 'object' && !Array.isArray(v)

// JSON.parse silently keeps the last duplicate key and rounds large integers.
// Decline ambiguous input before rewriting a client's shared settings.
function parseSettings(text) {
  const obj = JSON.parse(text, (_, value) => {
    if (typeof value === 'number' && (!Number.isFinite(value) ||
      (Number.isInteger(value) && !Number.isSafeInteger(value)))) throw new Error('Unsafe number')
    return value
  })
  const stack = []
  for (const [token] of text.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}]/g)) {
    if (token === '{') stack.push(new Set())
    else if (token === '}') stack.pop()
    else if (token.endsWith(':')) {
      const key = JSON.parse(token.slice(0, -1))
      if (stack.at(-1).has(key)) throw new Error('Duplicate setting')
      stack.at(-1).add(key)
    }
  }
  return obj
}

function codexConflict(text) {
  return /(?:^|\n)\s*(?:\[{1,2}\s*)?["']?mcp_servers["']?\s*\.\s*["']?easykol["']?\s*(?:\]|\.|=)/i.test(text)
    || /(?:^|\n)\s*(?:["']?easykol["']?\s*(?:=|\.)|["']?mcp_servers["']?\s*=)/i.test(text)
    || managedEndpoints.some(url => text.includes(url))
}

export function configPlan(client, raw, record, remove) {
  const text = raw ?? ''
  if (client === 'codex') {
    const matched = record?.owned && text.indexOf(begin) === text.lastIndexOf(begin)
      ? managedEndpoints.map(url => ({ url, chunk: codexBlock(url) })).find(item => text.includes(item.chunk))
      : null
    if (matched) {
      const start = text.indexOf(matched.chunk)
      const prefix = text.slice(0, start)
      const suffix = text.slice(start + matched.chunk.length)
      // A TOML table continues past the end comment until the next header.
      const first = suffix.split(/\r?\n/).map(line => line.trim()).find(line => line && !line.startsWith('#'))
      if ((prefix && !prefix.endsWith('\n')) || (suffix && !suffix.startsWith('\n')) ||
          (first && !first.startsWith('[')) || codexConflict(prefix + suffix)) {
        return { state: 'preserved' }
      }
      if (remove) {
        const tail = suffix.replace(/^\n/, '')
        const rest = (record.separator && !tail ? prefix.slice(0, -1) : prefix) + tail
        return { state: 'remove', next: record.created && !rest ? null : rest }
      }
      if (matched.url === endpoint) return { state: 'managed' }
      return { state: 'update', next: prefix + block + suffix, ownership: record }
    }
    if (text.includes(begin) || codexConflict(text)) return { state: 'preserved' }
    if (remove) return { state: 'absent' }
    const separator = Boolean(text && !text.endsWith('\n'))
    return { state: 'add', next: text + (separator ? '\n' : '') + block + '\n',
      ownership: { owned: true, created: raw === null, separator } }
  }
  const obj = raw === null ? {} : parseSettings(text)
  if (!plain(obj) || (Object.hasOwn(obj, 'mcpServers') && !plain(obj.mcpServers))) throw new Error('Invalid MCP configuration')
  const servers = obj.mcpServers ?? {}
  const entry = jsonEntry(client, endpoint)
  const matchedUrl = record?.owned
    ? managedEndpoints.find(url => isDeepStrictEqual(servers.easykol, jsonEntry(client, url)))
    : null
  if (matchedUrl) {
    if (remove) {
      delete servers.easykol
      if (record.newSection && !Object.keys(servers).length) delete obj.mcpServers
      return { state: 'remove', next: record.created && !Object.keys(obj).length ? null : JSON.stringify(obj, null, 2) + '\n' }
    }
    if (matchedUrl === endpoint) return { state: 'managed' }
    obj.mcpServers = { ...servers, easykol: entry }
    return { state: 'update', next: JSON.stringify(obj, null, 2) + '\n', ownership: record }
  }
  if (Object.keys(servers).some(name => name.toLowerCase() === 'easykol') || Object.values(servers).some(server =>
    typeof server?.url === 'string' && managedEndpoints.includes(server.url.replace(/\/$/, '')))) return { state: 'preserved' }
  if (remove) return { state: 'absent' }
  const newSection = !obj.mcpServers
  obj.mcpServers = { ...servers, easykol: entry }
  return { state: 'add', next: JSON.stringify(obj, null, 2) + '\n',
    ownership: { owned: true, created: raw === null, newSection } }
}

#!/usr/bin/env node
import { homedir } from 'node:os'
import { parseArgs } from 'node:util'
import { clients } from './clients.mjs'
import { discover, endpoint } from './discovery.mjs'
import { install, version } from './install.mjs'

const usage = 'easykol-agent setup|status|prepare|uninstall [--clients codex,claude,cursor] [--dry-run] [--json]'
const json = process.argv.includes('--json')
try {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    clients: { type: 'string' }, 'dry-run': { type: 'boolean' }, json: { type: 'boolean' },
    version: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
  } })
  if (values.help || values.version) {
    console.log(values.help ? usage : version)
  } else {
    const [command] = positionals
    const selected = values.clients === undefined ? undefined :
      [...new Set(values.clients.split(',').map(s => s.trim() === 'claude-code' ? 'claude' : s.trim()))]
    if (positionals.length !== 1 || !['setup','status','prepare','uninstall'].includes(command) ||
      selected?.some(c => !clients.includes(c))) throw new Error('Usage')
    const dryRun = !!values['dry-run']
    const discovery = !dryRun && ['setup','status'].includes(command) ? await discover() : null
    if (discovery === false && command === 'setup') throw new Error('Discovery failed')
    const result = await install({ command, dryRun, selected, home: homedir(), env: process.env })
    const next = []
    if (result.targets.some(t => t.mcp === 'preserved' || t.skill === 'preserved')) {
      next.push('Existing configuration or edited Skill preserved. Check its URL and permissions before using it.')
    }
    if (discovery === false) {
      next.push('OAuth discovery failed. Check network access and retry status.')
      process.exitCode = 1
    }
    if (command === 'setup' || command === 'status') {
      next.push('OAuth is managed by the client. Reload your client, sign in, then run list_workspaces and get_quota (free).')
      if (result.targets.some(t => t.client === 'codex' && ['add','managed'].includes(t.mcp))) {
        next.push('Codex: codex mcp login easykol')
      }
    }
    if (json) console.log(JSON.stringify({ ...result, endpoint, discovery, authorization: 'not_checked', next }))
    else {
      console.log('EasyKOL ' + version + ' · ' + command + (dryRun ? ' (preview)' : ''))
      for (const t of result.targets) console.log(t.client + ' · MCP ' + t.mcp + ' · Skill ' + t.skill)
      if (!result.targets.length) console.log('No installer-managed targets.')
      if (discovery) console.log('OAuth discovery ready · ' + endpoint)
      next.forEach(line => console.log(line))
    }
  }
} catch (e) {
  const message = e.rollbackIncomplete ? 'Restore incomplete. Keep the adjacent backup and review local changes.' :
    e.client ? 'Cannot safely update ' + e.client + '. Check its settings or use --clients to select other clients.' :
    e.code === 'EEXIST' ? 'Installer busy. Check for a running update before removing a stale update.lock.' :
    e.message === 'Discovery failed' ? 'OAuth discovery failed. No configuration written.' :
    e.message === 'No supported client' ? 'No client detected. Specify --clients codex,claude,cursor or use ' + endpoint :
    e.message === 'Usage' || e.code?.startsWith('ERR_PARSE_ARGS') ? usage :
    'Cannot safely update local files. Check permissions, client settings and installation paths.'
  if (json) console.log(JSON.stringify({ error: message, updated: false }))
  else console.error(message)
  process.exitCode = 1
}

// Skill-local API transport. Built into one file with only Node built-in imports.
import { parseArgs, type ParseArgsConfig } from 'node:util'
import { API_COMMANDS, describe, type CommandDef } from './commands'
import { CLI_VERSION, CONFIG_PATH, currentApiBase, emit, EXIT, fail, loadConfig } from './core'

const doctorCommand: CommandDef = {
  name: 'doctor',
  summary: 'Check Skill runtime, config and API connectivity',
  billing: 'free',
  options: [],
  async run() {
    const cfg = loadConfig()
    const apiBase = currentApiBase(cfg)
    let reachable = false
    try {
      reachable = (await fetch(apiBase, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(10_000) })).status < 500
    } catch { /* Report connectivity without invoking installers or registries. */ }
    emit({
      runtime: 'skill',
      node: process.version,
      nodeOk: Number(process.versions.node.split('.')[0]) > 18 || (Number(process.versions.node.split('.')[0]) === 18 && Number(process.versions.node.split('.')[1]) >= 3),
      configPath: CONFIG_PATH,
      hasApiKey: Boolean(cfg.apiKey),
      hasEmail: Boolean(cfg.email),
      apiBase,
      reachable,
    })
  },
}

const commands: CommandDef[] = [
  doctorCommand,
  ...API_COMMANDS.map((command) => command.name === 'auth'
    ? { ...command, options: command.options.filter((o) => !o.flags.startsWith('--key ')) }
    : command),
]

function describeCompact(cmd: CommandDef) {
  return { name: cmd.name, billing: cmd.billing, summary: cmd.summary }
}

function suggestCommands(input: string): string[] {
  const needle = input.toLowerCase().trim()
  if (!needle) return []
  const parts = needle.split(/[-_]+/).filter((p) => p.length >= 2)
  const scored = commands
    .map((c) => {
      const name = c.name.toLowerCase()
      let score = 0
      if (name.includes(needle) || needle.includes(name)) score += 5
      for (const part of parts) {
        if (name.includes(part)) score += 2
        else if (c.summary.toLowerCase().includes(part)) score += 1
      }
      return { name: c.name, score }
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
  return scored.slice(0, 5).map((item) => item.name)
}

async function main() {
  const [name, ...args] = process.argv.slice(2)
  if (name === '--version') return void process.stdout.write(`${CLI_VERSION}\n`)
  if (!name || name === '--help' || name === 'schema') {
    let schemaTarget: string | undefined
    let compact = false
    let filterTerm: string | undefined
    for (let i = 0; i < args.length; i += 1) {
      const arg = args[i]
      if (arg === '--all') continue
      if (arg === '--compact') {
        compact = true
        continue
      }
      if (arg === '--filter') {
        filterTerm = requiredFlagValue(args[++i], '--filter')
        continue
      }
      if (arg.startsWith('--filter=')) {
        filterTerm = requiredFlagValue(arg.slice('--filter='.length), '--filter')
        continue
      }
      if (arg.startsWith('--')) {
        fail(EXIT.PARAMS, `Unknown schema option: ${arg}. Valid options: --all, --compact, --filter <keyword>`)
      }
      if (!schemaTarget) schemaTarget = arg
      else fail(EXIT.PARAMS, `Unexpected extra argument: ${arg}`)
    }
    if (schemaTarget) {
      const found = commands.find((c) => c.name === schemaTarget)
      if (!found) {
        const hints = suggestCommands(schemaTarget)
        const suffix = hints.length ? `; closest commands: ${hints.join(', ')}` : ''
        fail(EXIT.PARAMS, `Unknown operation: ${schemaTarget}${suffix}`)
      }
      return emit(compact ? describeCompact(found) : describe(found))
    }
    const needle = filterTerm?.toLowerCase()
    const list = needle
      ? commands.filter(
          (c) =>
            c.name.toLowerCase().includes(needle) ||
            c.summary.toLowerCase().includes(needle),
        )
      : commands
    return emit({ commands: list.map(compact ? describeCompact : describe) })
  }
  if (name === 'exit-codes') return emit(EXIT)
  const command = commands.find((c) => c.name === name)
  if (!command) {
    const hints = suggestCommands(name)
    const suffix = hints.length ? `; closest commands: ${hints.join(', ')}` : ''
    fail(EXIT.PARAMS, `Unknown operation: ${name}${suffix}; use schema --compact or schema --all`)
  }
  if (args.includes('--help')) return emit(describe(command))
  const options: NonNullable<ParseArgsConfig['options']> = {}
  for (const option of command.options) {
    const match = /^--([a-z0-9-]+)(?:\s+([<[]))?/.exec(option.flags)
    if (!match) throw new Error(`Unsupported option definition: ${option.flags}`)
    options[match[1]] = { type: match[2] ? 'string' : 'boolean' }
  }
  let values
  try {
    values = parseArgs({ args, options, strict: true, allowPositionals: false }).values
  } catch (error: any) {
    const validFlags = command.options.map((o) => o.flags).join(', ') || '(no options)'
    fail(EXIT.PARAMS, `${error.message}. Valid options for ${command.name}: ${validFlags}`)
  }
  const opts: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(values)) {
    const positive = key.startsWith('no-') ? key.slice(3) : key
    opts[positive.replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase())] = key.startsWith('no-') ? !value : value
  }
  await command.run(opts)
}

function requiredFlagValue(val: string | undefined, flag: string): string {
  const trimmed = val?.trim()
  if (!trimmed) fail(EXIT.PARAMS, `Missing required value for ${flag}`)
  return trimmed
}

main().catch((error: any) => fail(EXIT.GENERIC, error?.message || String(error)))

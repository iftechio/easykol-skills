import { Command } from 'commander'
import { API_COMMANDS, describe } from './commands'
import { TOOL_COMMANDS } from './tooling'
import { CLI_VERSION, emit, EXIT, fail } from './core'

const commands = [...TOOL_COMMANDS, ...API_COMMANDS]

const program = new Command()
program
  .name('easykol')
  .description('EasyKOL CLI — KOL discovery over the EasyKOL API (used by the easykol agent skill)')
  .version(CLI_VERSION)

// API commands (single source of truth in commands.ts)
for (const cmd of commands) {
  const c = program.command(cmd.name).description(`${cmd.summary} [${cmd.billing}]`)
  for (const o of cmd.options) c.option(o.flags, o.description)
  c.action((opts) =>
    cmd.run(opts).catch((e: any) => fail(EXIT.GENERIC, e?.message || String(e))),
  )
}

function suggestCommands(input: string): string[] {
  const needle = input.toLowerCase().trim()
  if (!needle) return []
  const parts = needle.split(/[-_]+/).filter((p) => p.length >= 2)
  return commands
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
    .slice(0, 5)
    .map((item) => item.name)
}

// schema — self-description so the agent never has to memorize parameters
program
  .command('schema [command]')
  .description('Print the command tree (full or --compact), or one command schema [free]')
  .option('--all', 'print the full command tree')
  .option('--compact', 'omit per-command option lists to save LLM context tokens')
  .option('--filter <keyword>', 'filter commands by name or summary keyword')
  .action((command: string | undefined, opts: { compact?: boolean; filter?: string }) => {
    const format = opts.compact
      ? (c: (typeof commands)[number]) => ({ name: c.name, billing: c.billing, summary: c.summary })
      : describe
    if (command) {
      const found = commands.find((d) => d.name === command)
      if (!found) {
        const hints = suggestCommands(command)
        const suffix = hints.length ? `; closest commands: ${hints.join(', ')}` : ''
        fail(EXIT.PARAMS, `Unknown command: ${command}${suffix}`)
      }
      emit(format(found))
      return
    }
    const needle = opts.filter?.trim().toLowerCase()
    const list = needle
      ? commands.filter(
          (c) =>
            c.name.toLowerCase().includes(needle) ||
            c.summary.toLowerCase().includes(needle),
        )
      : commands
    emit({ commands: list.map(format) })
  })

// exit-codes — agents drive error handling off these
program
  .command('exit-codes')
  .description('List CLI exit codes and their meaning [free]')
  .action(() => {
    emit({
      0: 'success',
      1: 'generic error',
      2: 'unauthenticated — run easykol auth',
      3: 'quota insufficient — top up',
      4: 'forbidden — feature not in plan',
      5: 'network error',
      6: 'bad parameters',
      7: 'rate limited',
      8: 'user budget required or reached — ask the user how many AI credits they want to spend, then run budget-start or budget-topup',
    })
  })

program.parseAsync(process.argv).catch((e: any) => fail(EXIT.GENERIC, e?.message || String(e)))

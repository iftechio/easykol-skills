import type { CommandDef } from './commands'
import {
  type ActiveBudgetState,
  apiRequest,
  clearActiveBudget,
  emit,
  EXIT,
  fail,
  loadActiveBudget,
  required,
  saveActiveBudget,
} from './core'

function parsePositivePoints(raw: unknown, flag: string): number {
  const n = Number(required(raw, flag))
  if (!Number.isFinite(n) || n <= 0 || n > 100_000) {
    fail(EXIT.PARAMS, `${flag} must be a positive number up to 100000`)
  }
  return Math.round(n * 1000) / 1000
}

function resolveBudgetId(opts: Record<string, any>): string {
  const explicit = typeof opts.budgetId === 'string' ? opts.budgetId.trim() : ''
  if (explicit) return explicit
  const active = loadActiveBudget()
  if (active?.budgetId) return active.budgetId
  fail(
    EXIT.BUDGET,
    'No active user budget. Ask the user how many AI credits they want to spend, then run `budget-start --points <N>`.',
    { hint: 'Run budget-start --points <N> after confirming with the user' },
  )
}

export const BUDGET_COMMANDS: CommandDef[] = [
  {
    name: 'budget-start',
    summary: 'Start a server-enforced AI credit budget after the user states how many credits to spend',
    billing: 'free',
    options: [
      { flags: '--points <number>', description: 'user-approved maximum AI credits for this task (required)' },
      { flags: '--label <text>', description: 'optional task label for this budget' },
    ],
    run: async (opts) => {
      const maxPoints = parsePositivePoints(opts.points, '--points')
      const body: Record<string, unknown> = { maxPoints }
      if (typeof opts.label === 'string' && opts.label.trim()) {
        body.label = opts.label.trim().slice(0, 120)
      }
      const data = await apiRequest<ActiveBudgetState>({
        method: 'POST',
        path: '/budgets',
        body,
      })
      saveActiveBudget(data)
      emit(data)
    },
  },
  {
    name: 'budget-status',
    summary: 'Check spent, reserved and remaining AI credits for the current task budget',
    billing: 'free',
    options: [
      { flags: '--budget-id <id>', description: 'budget ID (defaults to active budget)' },
    ],
    run: async (opts) => {
      const budgetId = resolveBudgetId(opts)
      const data = await apiRequest<ActiveBudgetState>({
        method: 'GET',
        path: `/budgets/${encodeURIComponent(budgetId)}`,
      })
      if (data.status === 'CLOSED') {
        clearActiveBudget()
      } else {
        saveActiveBudget(data)
      }
      emit(data)
    },
  },
  {
    name: 'budget-topup',
    summary: 'Add user-approved AI credits to an active budget after the user agrees to continue',
    billing: 'free',
    options: [
      { flags: '--points <number>', description: 'additional AI credits approved by the user (required)' },
      { flags: '--budget-id <id>', description: 'budget ID (defaults to active budget)' },
    ],
    run: async (opts) => {
      const addPoints = parsePositivePoints(opts.points, '--points')
      const budgetId = resolveBudgetId(opts)
      const data = await apiRequest<ActiveBudgetState>({
        method: 'POST',
        path: `/budgets/${encodeURIComponent(budgetId)}/topup`,
        body: { addPoints },
      })
      saveActiveBudget(data)
      emit(data)
    },
  },
  {
    name: 'budget-close',
    summary: 'Close the active task budget when work is complete so the next task asks the user again',
    billing: 'free',
    options: [
      { flags: '--budget-id <id>', description: 'budget ID (defaults to active budget)' },
    ],
    run: async (opts) => {
      const budgetId = resolveBudgetId(opts)
      const data = await apiRequest<ActiveBudgetState>({
        method: 'POST',
        path: `/budgets/${encodeURIComponent(budgetId)}/close`,
        body: {},
      })
      clearActiveBudget()
      emit(data)
    },
  },
]

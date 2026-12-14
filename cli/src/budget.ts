import { randomUUID } from 'node:crypto'
import type { CommandDef } from './commands'
import {
  type ActiveBudgetState,
  apiCall,
  apiRequest,
  clearActiveBudget,
  currentApiBase,
  emit,
  EXIT,
  fail,
  failHttp,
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

function resolveBudgetState(opts: Record<string, any>): { budgetId: string; local: ActiveBudgetState | null } {
  const explicit = typeof opts.budgetId === 'string' ? opts.budgetId.trim() : ''
  const active = loadActiveBudget()
  if (explicit) {
    const local = active && active.budgetId === explicit && active.mode === 'local' ? active : null
    return { budgetId: explicit, local }
  }
  if (active?.budgetId) {
    return { budgetId: active.budgetId, local: active.mode === 'local' ? active : null }
  }
  fail(
    EXIT.BUDGET,
    'No active user budget. Ask the user how many AI credits they want to spend, then run `budget-start --points <N>`.',
    { hint: 'Run budget-start --points <N> after confirming with the user' },
  )
}

export const BUDGET_COMMANDS: CommandDef[] = [
  {
    name: 'budget-start',
    summary: 'Start an AI credit budget after the user states how many credits to spend',
    billing: 'free',
    options: [
      { flags: '--points <number>', description: 'user-approved maximum AI credits for this task (required)' },
      { flags: '--label <text>', description: 'optional task label for this budget' },
    ],
    run: async (opts) => {
      const maxPoints = parsePositivePoints(opts.points, '--points')
      const label = typeof opts.label === 'string' && opts.label.trim() ? opts.label.trim().slice(0, 120) : null
      const body: Record<string, unknown> = { maxPoints, ...(label ? { label } : {}) }
      const base = currentApiBase()
      const res = await apiCall({ method: 'POST', path: '/budgets', body })
      if (res.ok) {
        const data = (res.json?.data ?? res.json) as ActiveBudgetState
        const state: ActiveBudgetState = { ...data, mode: 'server' }
        saveActiveBudget(state)
        emit(state)
        return
      }
      // Graceful zero-downtime fallback if the server does not yet have /external/v1/budgets deployed.
      if (res.status === 404) {
        const now = new Date()
        const state: ActiveBudgetState = {
          budgetId: `local_${randomUUID().replace(/-/g, '')}`,
          mode: 'local',
          status: 'ACTIVE',
          label,
          maxPoints,
          spentPoints: 0,
          reservedPoints: 0,
          remainingPoints: maxPoints,
          createdAt: now.toISOString(),
          updatedAt: now.toISOString(),
          expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString(),
        }
        saveActiveBudget(state)
        emit(state)
        return
      }
      failHttp(base, res)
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
      const { budgetId, local } = resolveBudgetState(opts)
      if (local || budgetId.startsWith('local_')) {
        if (!local) fail(EXIT.BUDGET, 'Local budget not found or expired. Run `budget-start --points <N>`.')
        emit(local)
        return
      }
      const data = await apiRequest<ActiveBudgetState>({
        method: 'GET',
        path: `/budgets/${encodeURIComponent(budgetId)}`,
      })
      if (data.status === 'CLOSED') {
        clearActiveBudget()
      } else {
        saveActiveBudget({ ...data, mode: 'server' })
      }
      emit({ ...data, mode: 'server' })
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
      const { budgetId, local } = resolveBudgetState(opts)
      if (local || budgetId.startsWith('local_')) {
        if (!local) fail(EXIT.BUDGET, 'Local budget not found or expired. Run `budget-start --points <N>`.')
        if (local.status === 'CLOSED') fail(EXIT.BUDGET, 'This budget is closed. Run `budget-start --points <N>`.')
        const maxPoints = Math.round((local.maxPoints + addPoints) * 1000) / 1000
        const remainingPoints = Math.max(0, Math.round((maxPoints - local.spentPoints) * 1000) / 1000)
        const updated: ActiveBudgetState = {
          ...local,
          status: remainingPoints > 0 ? 'ACTIVE' : 'EXHAUSTED',
          maxPoints,
          remainingPoints,
          updatedAt: new Date().toISOString(),
        }
        saveActiveBudget(updated)
        emit(updated)
        return
      }
      const data = await apiRequest<ActiveBudgetState>({
        method: 'POST',
        path: `/budgets/${encodeURIComponent(budgetId)}/topup`,
        body: { addPoints },
      })
      saveActiveBudget({ ...data, mode: 'server' })
      emit({ ...data, mode: 'server' })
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
      const { budgetId, local } = resolveBudgetState(opts)
      if (local || budgetId.startsWith('local_')) {
        if (!local) {
          clearActiveBudget()
          fail(EXIT.BUDGET, 'Local budget not found.')
        }
        const closed: ActiveBudgetState = {
          ...local,
          status: 'CLOSED',
          updatedAt: new Date().toISOString(),
        }
        clearActiveBudget()
        emit(closed)
        return
      }
      const data = await apiRequest<ActiveBudgetState>({
        method: 'POST',
        path: `/budgets/${encodeURIComponent(budgetId)}/close`,
        body: {},
      })
      clearActiveBudget()
      emit({ ...data, mode: 'server' })
    },
  },
]

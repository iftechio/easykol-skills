import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { CONFIG_DIR, DEFAULT_API_BASE, EXIT, fail, loadConfig } from './core'

const purpose = 'email_diagnostics'
const deviceCodePattern = /^[0-9a-f]{64}$/
const trialTokenPattern = /^ekdem_[A-Za-z0-9_-]{43}$/
const statePath = join(CONFIG_DIR, 'email-diagnostics-auth.json')

type Pending = {
  status: 'authorization_pending'
  apiBase: string
  deviceCode: string
  verificationUrl: string
  expiresAt: number
  interval: number
  nextPollAt: number
}

type Approved = { status: 'approved'; apiBase: string; token: string; expiresAt: number }
type State = Pending | Approved
type DeviceResponse = {
  purpose?: string
  status?: string
  deviceCode?: string
  userCode?: string
  verificationUriComplete?: string
  expiresIn?: number
  interval?: number
  token?: string
  expiresAt?: string
}

function apiBase() {
  return (process.env.EASYKOL_API_BASE || loadConfig().apiBase || DEFAULT_API_BASE).replace(/\/$/, '')
}

function currentState(): State | undefined {
  try {
    const state: State = JSON.parse(readFileSync(statePath, 'utf8'))
    if (state.apiBase === apiBase() && state.expiresAt > Date.now()) return state
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
      fail(EXIT.GENERIC, 'Unable to read the local email check authorization.')
  }
}

function saveState(state: State) {
  const stagingPath = `${statePath}.${randomUUID()}.tmp`
  mkdirSync(CONFIG_DIR, { recursive: true, mode: 0o700 })
  try {
    writeFileSync(stagingPath, JSON.stringify(state), { mode: 0o600, flag: 'wx' })
    renameSync(stagingPath, statePath)
  } finally {
    rmSync(stagingPath, { force: true })
  }
}

function describe(state?: State) {
  if (state?.status === 'approved') {
    return { status: 'ready', expiresAt: new Date(state.expiresAt).toISOString() }
  }
  if (state?.status !== 'authorization_pending') return { status: 'authorization_required' }
  return {
    status: state.status,
    verificationUrl: state.verificationUrl,
    expiresAt: new Date(state.expiresAt).toISOString(),
    retryAfterSeconds: Math.max(0, Math.ceil((state.nextPollAt - Date.now()) / 1000)),
  }
}

async function deviceRequest(base: string, step: 'code' | 'token', body: object): Promise<DeviceResponse> {
  try {
    const response = await fetch(`${base}/api/device-auth/${step}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(15_000),
    })
    const result = await response.json()
    if (response.ok && result?.statusCode === 1000 && result.data) return result.data
  } catch {
    fail(EXIT.NETWORK, 'The EasyKOL email check authorization server could not be reached.')
  }
  fail(EXIT.UNAUTH, 'EasyKOL did not accept the email check authorization request.')
}

function verificationLink(value?: string, userCode?: string): string {
  try {
    const url = new URL(value ?? '')
    if (
      [DEFAULT_API_BASE, 'https://easykol.com'].includes(url.origin) &&
      url.pathname === '/device-bind' && !url.username && !url.password && !url.hash &&
      typeof userCode === 'string' && /^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(userCode) &&
      url.searchParams.get('user_code') === userCode && [...url.searchParams].length === 1
    ) return url.href
  } catch {
    // A malformed URL may not be opened.
  }
  fail(EXIT.UNAUTH, 'EasyKOL did not return a valid approval link.')
}

export async function startEmailTrialAuthorization(newApproval = false) {
  const previous = currentState()
  if (!newApproval && previous) return describe(previous)

  const base = apiBase()
  const data = await deviceRequest(base, 'code', { deviceName: 'EasyKOL Skill', purpose })
  const { deviceCode, interval, expiresIn } = data
  if (
    data.purpose !== purpose || typeof deviceCode !== 'string' || !deviceCodePattern.test(deviceCode) ||
    typeof interval !== 'number' || !Number.isInteger(interval) || interval < 1 || interval > 60 ||
    typeof expiresIn !== 'number' || !Number.isInteger(expiresIn) || expiresIn < 1 || expiresIn > 1800
  ) fail(EXIT.UNAUTH, 'EasyKOL did not return email check authorization details.')

  const pending: Pending = {
    status: 'authorization_pending', apiBase: base, deviceCode, interval,
    verificationUrl: verificationLink(data.verificationUriComplete, data.userCode),
    expiresAt: Date.now() + expiresIn * 1000, nextPollAt: Date.now(),
  }
  saveState(pending)
  return describe(pending)
}

export async function pollEmailTrialAuthorization() {
  const state = currentState()
  if (state?.status !== 'authorization_pending' || state.nextPollAt > Date.now()) return describe(state)

  state.nextPollAt = Date.now() + state.interval * 1000
  saveState(state)
  const data = await deviceRequest(state.apiBase, 'token', { deviceCode: state.deviceCode })
  if (data.status === 'slow_down') {
    state.interval = Math.min(state.interval + 5, 60)
    state.nextPollAt = Date.now() + state.interval * 1000
    saveState(state)
  }
  if (data.status === 'authorization_pending' || data.status === 'slow_down') return describe(state)
  if (data.status === 'expired' || data.status === 'denied') {
    rmSync(statePath, { force: true })
    return { status: data.status }
  }

  const expiresAt = Date.parse(data.expiresAt ?? '')
  if (data.status !== 'approved' || !data.token || !trialTokenPattern.test(data.token) ||
    expiresAt <= Date.now() || expiresAt > Date.now() + 16 * 60 * 1000 || !Number.isFinite(expiresAt)) {
    fail(EXIT.UNAUTH, 'EasyKOL did not return a valid email check authorization.')
  }
  const approved: Approved = { status: 'approved', apiBase: state.apiBase, token: data.token, expiresAt }
  saveState(approved)
  return describe(approved)
}

export function emailTrialBearer() {
  const state = currentState()
  if (state?.status !== 'approved' || !trialTokenPattern.test(state.token)) {
    fail(EXIT.UNAUTH, 'Free email checking requires EasyKOL approval.', {
      hint: 'Use email-check-authorize, then email-check-authorize-poll after approval.',
    })
  }
  return state.token
}

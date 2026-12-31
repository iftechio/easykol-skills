import { setTimeout as sleep } from 'node:timers/promises'

export const endpoint = 'https://app.easykol.com/mcp/core'
const origin = new URL(endpoint).origin

async function check(fetcher) {
  async function request(url, init) {
    const response = await fetcher(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(7000) })
    if ([408, 429].includes(response.status) || response.status >= 500) {
      throw new Error('Temporary discovery error')
    }
    return response
  }
  const challenge = await request(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', method: 'initialize', id: 1, params: {
      protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'easykol-agent', version: '1' },
    } }),
  })
  const resourceUrl = /resource_metadata="([^"]+)"/i.exec(challenge.headers.get('www-authenticate') ?? '')?.[1]
  if (challenge.status !== 401 || ![origin + '/.well-known/oauth-protected-resource',
    origin + '/.well-known/oauth-protected-resource/mcp',
    origin + '/.well-known/oauth-protected-resource/mcp/core'].includes(resourceUrl)) return false
  const metadata = await request(resourceUrl)
  if (!metadata.ok) return false
  const resource = await metadata.json()
  if (resource.resource !== endpoint || !resource.authorization_servers?.includes(origin)) return false
  const server = await request(origin + '/.well-known/oauth-authorization-server')
  if (!server.ok) return false
  const auth = await server.json()
  return auth.issuer === origin && auth.code_challenge_methods_supported?.includes('S256') &&
    ['authorization_endpoint', 'token_endpoint', 'registration_endpoint'].every(k =>
      typeof auth[k] === 'string' && new URL(auth[k]).origin === origin)
}

// Discovery is anonymous. Only the client owns the OAuth session.
export async function discover(fetcher = fetch, wait = sleep) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return Boolean(await check(fetcher))
    } catch {
      if (attempt < 3) await wait(400 * attempt)
    }
  }
  return false
}

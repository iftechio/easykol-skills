// Scan the Git index, including files outside cli/. Read blobs by ID so that
// neither tracked symlinks nor local replacements can lead outside the checkout.
import { execFileSync } from 'node:child_process'

const sensitiveFile = /(?:^|\/)(?:\.env(?:\.[^/]+)?|[^/]+\.env|\.netrc|\.npmrc|id_(?:rsa|dsa|ecdsa|ed25519)|[^/]+\.(?:key|p12|pfx|ppk|pem)|credentials\.json|feishu-auth\.json)$/i
const rules = [
  ['private key', /-----BEGIN(?: [A-Z0-9]+)* PRIVATE KEY(?: BLOCK)?-----/],
  ['database credentials', /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|rediss?):\/\/[^\s:/@]*:(?!(?:password|example|changeme|\$\w+)@)[^\s/@<>{}]+@[^\s/]+/i],
  ['EasyKOL token', /\bek(?:d|df|dem|f)?_[\w-]{24,}/],
  ['registry or source-control token', /\b(?:npm_|gh[pousr]_|github_pat_)[A-Za-z0-9_]{30,}/],
  ['non-example email', /[\w.+-]{1,64}@(?!example\.(?:com|org|net)\b|[\w.-]+\.invalid\b|users\.noreply\.github\.com\b)(?:[\w-]+\.)+[a-z]{2,}\b/i],
  ['local user path', /(?:^|[\s"'(`=])(?:\/(?:Users|home)\/|[a-z]:[\\/]+Users[\\/]+)[\w.-]+[\\/]/i],
]

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] })
}

function report(path, rule) {
  // Never include matched text or a snippet, even for malformed input.
  console.error(`${JSON.stringify(path)}: ${rule}`)
  process.exitCode = 1
}

try {
  const entries = git('ls-files', '--full-name', '--stage', '-z', '--', ':/')
  for (const entry of entries.split('\0')) {
    if (!entry) continue
    const tab = entry.indexOf('\t')
    const [mode, id] = entry.slice(0, tab).split(' ')
    const path = entry.slice(tab + 1)
    if (!mode.startsWith('100')) continue
    if (sensitiveFile.test(path) && !/\.(?:example|sample|template)$/i.test(path)) report(path, 'credential file')
    const content = git('cat-file', 'blob', id)
    for (const [name, pattern] of rules) if (pattern.test(content)) report(path, name)
  }
} catch {
  report('Git index', 'unable to scan tracked files')
}

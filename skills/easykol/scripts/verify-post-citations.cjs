const { readFileSync, statSync } = require('node:fs')

function nonempty(value) {
  return typeof value === 'string' && value.trim().length > 0
}

function readReceipt(path) {
  let contents
  try {
    if (!statSync(path).isFile()) return { reason: 'receipt_not_a_file' }
    contents = readFileSync(path, 'utf8')
  } catch {
    return { reason: 'receipt_unreadable' }
  }
  let envelope
  try {
    envelope = JSON.parse(contents)
  } catch {
    return { reason: 'receipt_invalid_json' }
  }
  if (envelope?.status !== 'ok' || !Array.isArray(envelope.data?.items)) {
    return { reason: 'receipt_invalid_envelope' }
  }
  return { data: envelope.data }
}

function verify(row, index, receipts) {
  const fail = reason => ({ index, ok: false, reason })
  if (![row?.receipt, row?.profileUrl, row?.postId, row?.quote].every(nonempty)) {
    return fail('missing_or_invalid_input')
  }
  if (!receipts.has(row.receipt)) receipts.set(row.receipt, readReceipt(row.receipt))
  const { data, reason } = receipts.get(row.receipt)
  if (reason) return fail(reason)
  if (!nonempty(data.profileUrl)) return fail('receipt_missing_profile_url')
  if (data.profileUrl !== row.profileUrl) return fail('profile_url_mismatch')

  const matchesId = item => item?.id === row.postId
  const position = data.items.findIndex(matchesId)
  if (position < 0) return fail('post_id_not_found')
  if (data.items.slice(position + 1).some(matchesId)) return fail('ambiguous_post_id')
  const post = data.items[position]
  if (!nonempty(post.text)) return fail('post_text_missing')
  if (!post.text.includes(row.quote)) return fail('quote_not_found')
  if ([post.url, post.publishedAt].some(value => value != null && typeof value !== 'string')) {
    return fail('invalid_post_metadata')
  }
  return {
    index,
    ok: true,
    profileUrl: data.profileUrl,
    postId: post.id,
    field: `data.items[${position}].text`,
    quote: row.quote,
    url: post.url || null,
    publishedAt: post.publishedAt || null,
  }
}

function main() {
  let rows
  try {
    rows = JSON.parse(readFileSync(0, 'utf8'))
  } catch {
    process.stderr.write('Expected a JSON array of citations on stdin.\n')
    return 2
  }
  if (!Array.isArray(rows)) {
    process.stderr.write('Expected a JSON array of citations on stdin.\n')
    return 2
  }
  const receipts = new Map()
  const results = rows.map((row, index) => verify(row, index, receipts))
  process.stdout.write(JSON.stringify(results, null, 2) + '\n')
  return results.some(result => !result.ok) ? 1 : 0
}

process.exitCode = main()

import { basename, extname } from 'node:path'

const SAFE_EXTENSION_MIME_MAP: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.txt': 'text/plain',
  '.csv': 'text/csv',
  '.doc': 'application/msword',
  '.xls': 'application/vnd.ms-excel',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.zip': 'application/zip',
}

function inferSafeAttachmentMime(filename: string): string {
  const ext = extname(filename).toLowerCase()
  return SAFE_EXTENSION_MIME_MAP[ext] ?? 'application/octet-stream'
}
import type { CommandDef } from './commands'
import { apiRequest, emit, EXIT, fail, readLocalBinaryFile, readLocalTextFile, readStdin, required } from './core'

async function readJsonPayload(opts: Record<string, any>): Promise<Record<string, unknown>> {
  if (opts.body !== undefined && opts.bodyFile !== undefined) {
    fail(EXIT.PARAMS, 'Pass either --body or --body-file, not both')
  }
  const raw =
    opts.body !== undefined
      ? String(opts.body)
      : opts.bodyFile !== undefined
        ? opts.bodyFile === '-'
          ? await readStdin()
          : readLocalTextFile(String(opts.bodyFile), '--body-file')
        : fail(EXIT.PARAMS, 'Provide JSON payload via --body or --body-file')
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (err: any) {
    fail(EXIT.PARAMS, `Invalid JSON payload: ${err?.message || String(err)}`)
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    fail(EXIT.PARAMS, 'JSON payload must be an object')
  }
  return { ...(parsed as Record<string, unknown>) }
}

const enc = (value: string | undefined, name: string) =>
  encodeURIComponent(required<string>(value, name).trim())

function freeCmd(cmd: Omit<CommandDef, 'billing'>): CommandDef {
  return { ...cmd, billing: 'free (0 AI credits)' }
}

export const EMAIL_MAILBOX_COMMANDS: CommandDef[] = [
  // ── Inbox & Sync ─────────────────────────────────────────────────────
  freeCmd({
    name: 'email-inbox-messages',
    summary: 'List synced inbox/sent messages for an owned connected mailbox',
    options: [
      { flags: '--email <address>', description: 'owned connected mailbox address (required)' },
      { flags: '--folder <name>', description: 'optional folder filter, e.g. INBOX, SENT' },
      { flags: '--from <text>', description: 'filter by sender address/name' },
      { flags: '--to <text>', description: 'filter by recipient address' },
      { flags: '--subject <text>', description: 'filter by subject substring' },
      { flags: '--limit <n>', description: 'page size, 1–100 (default 20)' },
      { flags: '--offset <n>', description: 'pagination offset' },
    ],
    async run(opts) {
      emit(
        await apiRequest({
          path: '/email/inbox/messages',
          query: {
            email: required<string>(opts.email, '--email').trim(),
            folder: opts.folder,
            from: opts.from,
            to: opts.to,
            subject: opts.subject,
            limit: opts.limit,
            offset: opts.offset,
          },
        }),
      )
    },
  }),
  freeCmd({
    name: 'email-inbox-message',
    summary: 'Read a single synced email message (text/HTML body, headers, attachment metadata)',
    options: [{ flags: '--id <messageId>', description: 'synced EmailMessage ID (required)' }],
    async run(opts) {
      emit(await apiRequest({ path: `/email/inbox/messages/${enc(opts.id, '--id')}` }))
    },
  }),
  freeCmd({
    name: 'email-inbox-stats',
    summary: 'Get synced message statistics for an owned connected mailbox',
    options: [{ flags: '--email <address>', description: 'owned connected mailbox address (required)' }],
    async run(opts) {
      emit(
        await apiRequest({
          path: '/email/inbox/stats',
          query: { email: required<string>(opts.email, '--email').trim() },
        }),
      )
    },
  }),
  freeCmd({
    name: 'email-inbox-sync',
    summary: 'Trigger background inbox/sent sync for one or all owned mailboxes',
    options: [
      { flags: '--email <address>', description: 'owned connected mailbox address' },
      { flags: '--sync-all', description: 'sync all connected mailboxes owned by the account' },
      { flags: '--incremental', description: 'incremental sync (new messages only)' },
    ],
    async run(opts) {
      if (!opts.email && !opts.syncAll) {
        fail(EXIT.PARAMS, 'Provide --email <address> or --sync-all')
      }
      emit(
        await apiRequest({
          method: 'POST',
          path: '/email/inbox/sync',
          body: {
            ...(opts.email ? { email: String(opts.email).trim() } : {}),
            ...(opts.syncAll ? { syncAll: true } : {}),
            ...(opts.incremental ? { incremental: true } : {}),
          },
        }),
      )
    },
  }),
  freeCmd({
    name: 'email-inbox-threads',
    summary: 'List synced email conversation threads across owned mailboxes',
    options: [
      { flags: '--email <address>', description: 'optional mailbox filter' },
      { flags: '--counterparty <text>', description: 'optional counterparty email filter' },
      { flags: '--limit <n>', description: 'page size, 1–100 (default 20)' },
      { flags: '--offset <n>', description: 'pagination offset' },
    ],
    async run(opts) {
      emit(
        await apiRequest({
          path: '/email/inbox/threads',
          query: {
            email: opts.email,
            counterparty: opts.counterparty,
            limit: opts.limit,
            offset: opts.offset,
          },
        }),
      )
    },
  }),
  freeCmd({
    name: 'email-inbox-thread',
    summary: 'Read chronological messages and stage for a mailbox + counterparty conversation thread',
    options: [
      { flags: '--email <address>', description: 'owned mailbox address (required)' },
      { flags: '--counterparty <address>', description: 'counterparty email address (required)' },
      { flags: '--limit <n>', description: 'max messages, 1–100 (default 50)' },
    ],
    async run(opts) {
      emit(
        await apiRequest({
          path: '/email/inbox/threads/detail',
          query: {
            email: required<string>(opts.email, '--email').trim(),
            counterparty: required<string>(opts.counterparty, '--counterparty').trim(),
            limit: opts.limit,
          },
        }),
      )
    },
  }),

  // ── Saved Drafts CRUD ────────────────────────────────────────────────
  freeCmd({
    name: 'email-draft-list',
    summary: 'List saved email drafts',
    options: [],
    async run() {
      emit(await apiRequest({ path: '/email/drafts' }))
    },
  }),
  freeCmd({
    name: 'email-draft-get',
    summary: 'Read a saved email draft by ID',
    options: [{ flags: '--id <draftId>', description: 'saved draft ID (required)' }],
    async run(opts) {
      emit(await apiRequest({ path: `/email/drafts/${enc(opts.id, '--id')}` }))
    },
  }),
  freeCmd({
    name: 'email-draft-save',
    summary: 'Create or update a saved email draft (does not send mail)',
    options: [
      { flags: '--body <json>', description: 'draft JSON object (subject, content, to, cc, bcc, id, expectedUpdatedAt, ...)' },
      { flags: '--body-file <path>', description: 'JSON file path or - for stdin' },
    ],
    async run(opts) {
      const body = await readJsonPayload(opts)
      emit(await apiRequest({ method: 'POST', path: '/email/drafts', body }))
    },
  }),
  freeCmd({
    name: 'email-draft-delete',
    summary: 'Permanently delete a saved email draft',
    options: [
      { flags: '--id <draftId>', description: 'saved draft ID (required)' },
      { flags: '--confirm-delete', description: 'confirm permanent draft deletion (required)' },
    ],
    async run(opts) {
      if (!opts.confirmDelete) fail(EXIT.PARAMS, 'Confirm permanent deletion with --confirm-delete')
      emit(
        await apiRequest({
          method: 'DELETE',
          path: `/email/drafts/${enc(opts.id, '--id')}`,
          query: { confirmDelete: 'true' },
        }),
      )
    },
  }),

  // ── Attachments ──────────────────────────────────────────────────────
  freeCmd({
    name: 'email-attachment-upload',
    summary: 'Upload a local file as an email attachment and return its attachment ID',
    options: [
      { flags: '--file <path>', description: 'local file path to upload (required)' },
      { flags: '--filename <name>', description: 'override filename (defaults to file basename)' },
      { flags: '--mime-type <type>', description: 'override MIME type (auto-inferred from safe file extension, fallback application/octet-stream)' },
    ],
    async run(opts) {
      const filePath = required<string>(opts.file, '--file')
      const contentBase64 = readLocalBinaryFile(filePath, '--file').toString('base64')
      const filename = opts.filename ? String(opts.filename).trim() : basename(filePath)
      emit(
        await apiRequest({
          method: 'POST',
          path: '/email/attachments',
          body: {
            filename,
            mimeType: opts.mimeType ? String(opts.mimeType).trim() : inferSafeAttachmentMime(filename),
            contentBase64,
          },
          timeoutMs: 60_000,
        }),
      )
    },
  }),
  freeCmd({
    name: 'email-attachment-get',
    summary: 'Read metadata and download URL for an owned attachment',
    options: [{ flags: '--id <attachmentId>', description: 'attachment ID (required)' }],
    async run(opts) {
      emit(await apiRequest({ path: `/email/attachments/${enc(opts.id, '--id')}` }))
    },
  }),
  freeCmd({
    name: 'email-attachment-delete',
    summary: 'Delete an owned attachment record',
    options: [
      { flags: '--id <attachmentId>', description: 'attachment ID (required)' },
      { flags: '--confirm-delete', description: 'confirm deletion (required)' },
    ],
    async run(opts) {
      if (!opts.confirmDelete) fail(EXIT.PARAMS, 'Confirm deletion with --confirm-delete')
      emit(
        await apiRequest({
          method: 'DELETE',
          path: `/email/attachments/${enc(opts.id, '--id')}`,
          query: { confirmDelete: 'true' },
        }),
      )
    },
  }),

  // ── Bulk Send & Plan Cancel ──────────────────────────────────────────
  freeCmd({
    name: 'email-batch-send',
    summary: 'Submit an idempotent personalized bulk email batch (requires --confirm-bulk-send)',
    options: [
      { flags: '--body <json>', description: 'bulk batch JSON payload (requestId, templateId, receivers, ...)' },
      { flags: '--body-file <path>', description: 'JSON file path or - for stdin' },
      { flags: '--confirm-bulk-send', description: 'confirm user-authorized bulk batch submission (required)' },
    ],
    async run(opts) {
      if (!opts.confirmBulkSend) {
        fail(EXIT.PARAMS, 'Verify recipient list, template, sender, and schedule with the user, then pass --confirm-bulk-send')
      }
      const body = await readJsonPayload(opts)
      emit(
        await apiRequest({
          method: 'POST',
          path: '/email/batches',
          body: { ...body, confirmBulkSend: true },
          timeoutMs: 60_000,
        }),
      )
    },
  }),
  freeCmd({
    name: 'email-batch-receipt',
    summary: 'Check submission receipt for a bulk email batch requestId',
    options: [{ flags: '--request-id <uuid>', description: 'batch requestId (required)' }],
    async run(opts) {
      emit(await apiRequest({ path: `/email/batches/${enc(opts.requestId, '--request-id')}` }))
    },
  }),
  freeCmd({
    name: 'email-batch-stat',
    summary: 'Check daily sending quota and per-mailbox remaining allowance',
    options: [],
    async run() {
      emit(await apiRequest({ path: '/email/batches/stat' }))
    },
  }),
  freeCmd({
    name: 'email-batch-status-stats',
    summary: 'Check counts of bulk send plans grouped by status',
    options: [],
    async run() {
      emit(await apiRequest({ path: '/email/batches/status-stats' }))
    },
  }),
  freeCmd({
    name: 'email-plans-list',
    summary: 'List scheduled/pending/sent/failed bulk email plans',
    options: [
      { flags: '--page <n>', description: 'page number (default 1)' },
      { flags: '--page-size <n>', description: 'page size (default 20)' },
      { flags: '--status <list>', description: 'comma-separated status filters, e.g. PENDING,PAUSED' },
      { flags: '--using-email <address>', description: 'filter by sending mailbox' },
    ],
    async run(opts) {
      const statuses = opts.status
        ? String(opts.status)
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined
      emit(
        await apiRequest({
          method: 'POST',
          path: '/email/plans/list',
          body: {
            ...(opts.page ? { page: Number(opts.page) } : {}),
            ...(opts.pageSize ? { pageSize: Number(opts.pageSize) } : {}),
            ...(opts.usingEmail ? { usingEmail: String(opts.usingEmail).trim() } : {}),
            ...(statuses?.length ? { filters: { status: statuses } } : {}),
          },
        }),
      )
    },
  }),
  freeCmd({
    name: 'email-plan-cancel',
    summary: 'Cancel one pending auto or follow-up email plan before delivery',
    options: [
      { flags: '--plan-id <id>', description: 'plan ID (required)' },
      { flags: '--plan-type <type>', description: 'auto | followup (required)' },
      { flags: '--confirm-cancel', description: 'confirm plan cancellation (required)' },
    ],
    async run(opts) {
      const planType = required<string>(opts.planType, '--plan-type').trim()
      if (!['auto', 'followup'].includes(planType)) {
        fail(EXIT.PARAMS, '--plan-type must be auto or followup')
      }
      if (!opts.confirmCancel) fail(EXIT.PARAMS, 'Confirm cancellation with --confirm-cancel')
      emit(
        await apiRequest({
          method: 'POST',
          path: `/email/plans/${enc(opts.planId, '--plan-id')}/cancel`,
          body: { planType, confirmCancel: true },
        }),
      )
    },
  }),
  freeCmd({
    name: 'email-plans-cancel-many',
    summary: 'Cancel multiple pending bulk email plans',
    options: [
      { flags: '--ids <list>', description: 'comma-separated plan IDs (required)' },
      { flags: '--confirm-cancel', description: 'confirm cancellation (required)' },
    ],
    async run(opts) {
      const ids = required<string>(opts.ids, '--ids')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
      if (!ids.length) fail(EXIT.PARAMS, '--ids must contain at least one plan ID')
      if (!opts.confirmCancel) fail(EXIT.PARAMS, 'Confirm cancellation with --confirm-cancel')
      emit(
        await apiRequest({
          method: 'POST',
          path: '/email/plans/cancel-many',
          body: { ids, confirmCancel: true },
        }),
      )
    },
  }),

  // ── Conversation Stages / Tags ───────────────────────────────────────
  freeCmd({
    name: 'email-stages-list',
    summary: 'List built-in and custom outreach conversation stages/tags',
    options: [],
    async run() {
      emit(await apiRequest({ path: '/email/stages' }))
    },
  }),
  freeCmd({
    name: 'email-stage-create',
    summary: 'Create a custom outreach conversation stage/tag',
    options: [
      { flags: '--name <text>', description: 'stage name (required)' },
      { flags: '--color <key>', description: 'optional color token' },
    ],
    async run(opts) {
      emit(
        await apiRequest({
          method: 'POST',
          path: '/email/stages',
          body: {
            name: required<string>(opts.name, '--name').trim(),
            ...(opts.color ? { color: String(opts.color).trim() } : {}),
          },
        }),
      )
    },
  }),
  freeCmd({
    name: 'email-stage-update',
    summary: 'Rename or recolor a custom outreach conversation stage/tag',
    options: [
      { flags: '--id <stageId>', description: 'custom stage ID (required)' },
      { flags: '--name <text>', description: 'new stage name' },
      { flags: '--color <key>', description: 'new color token' },
    ],
    async run(opts) {
      if (!opts.name && !opts.color) fail(EXIT.PARAMS, 'Provide --name and/or --color')
      emit(
        await apiRequest({
          method: 'PATCH',
          path: `/email/stages/${enc(opts.id, '--id')}`,
          body: {
            ...(opts.name ? { name: String(opts.name).trim() } : {}),
            ...(opts.color ? { color: String(opts.color).trim() } : {}),
          },
        }),
      )
    },
  }),
  freeCmd({
    name: 'email-stage-delete',
    summary: 'Delete a custom outreach conversation stage/tag',
    options: [
      { flags: '--id <stageId>', description: 'custom stage ID (required)' },
      { flags: '--confirm-delete', description: 'confirm deletion (required)' },
    ],
    async run(opts) {
      if (!opts.confirmDelete) fail(EXIT.PARAMS, 'Confirm deletion with --confirm-delete')
      emit(
        await apiRequest({
          method: 'DELETE',
          path: `/email/stages/${enc(opts.id, '--id')}`,
          query: { confirmDelete: 'true' },
        }),
      )
    },
  }),
  freeCmd({
    name: 'email-conversation-stage-set',
    summary: 'Set outreach stage/tag on an owned email record or synced conversation thread',
    options: [
      { flags: '--conversation-key <key>', description: 'emailRecordId or sync:<senderId>:<counterparty> (required)' },
      { flags: '--stage <nameOrKey>', description: 'built-in stage name or custom:<id> key (required)' },
      { flags: '--summary <text>', description: 'optional conversation note/summary' },
    ],
    async run(opts) {
      emit(
        await apiRequest({
          method: 'PUT',
          path: '/email/conversations/stage',
          body: {
            conversationKey: required<string>(opts.conversationKey, '--conversation-key').trim(),
            stage: required<string>(opts.stage, '--stage').trim(),
            ...(opts.summary !== undefined ? { summary: String(opts.summary) } : {}),
          },
        }),
      )
    },
  }),
]

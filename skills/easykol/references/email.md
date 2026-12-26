# Email templates and outreach

See [API response status codes](error-codes.md#external-api-response-status-codes) for HTTP and business outcomes.

Requires a backend release supporting `/external/v1/email` and the bundled
API script exposing `email-template-list`. Check `node "{baseDir}/scripts/api.cjs" schema <command>` before execution. A 404
means unavailable endpoint or inaccessible template; distinguish only when verified.
Use the configured API key and email. For web-only actions or a verified API
availability issue, use the [email web workflow](email-web.md) under the intended
account. Keep credentials out of prompts, logs and output.
Apply the [email action scope](outreach-workflow.md) to both API
and web operations. Pass a confirmation flag only for the user-authorized
action after verifying its scope. The API helper stops on redirects for email
writes. If a change returns a redirect, check the current state before another
attempt.

## Check an email before sending

- A free EasyKOL account can approve check-only access without an API key.
  Run `email-check-authorize` and show the official approval link. Ask the user
  to sign in to the intended account and approve, then run `email-check-authorize-poll`
  at the returned interval. Continue the same check after approval. Use
  `--free-trial` with the quote, check and status commands for this account.
  If the user switches accounts, start `email-check-authorize --new-approval`
  and verify the new account in the approval page.
  When `freeOnly` is true and no free checks remain, explain that paid checks
  need standard EasyKOL API access. Keep credentials out of the conversation.
- Run `email-check-quote` before checking. Each EasyKOL account gets 10 free
  successful checks in total. Subsequent successful checks cost 0.01 task points
  each. State the current cost before the check and report the remaining free
  uses afterward. The quote is free.
- Run `email-check --body-file -` with JSON via stdin. Use a new UUID in
  `requestId` for each new check. Supply `subject` and `content` for pasted copy
  or `templateId` for an accessible saved template. A sending mailbox is only
  needed for sending. When the quote is paid, add `--confirm-spend` once the
  user has authorized 0.01 task points for that check.
- Show the risks reported in the result, with the affected text or field when
  supplied. If there are no reported flags, say no checked risks were found.
  Keep internal examples, templates, the complete rule list and thresholds private.
  Keep a requested rewrite separate from the detection report.
- For a lost response use `email-request-status --request-id <requestId>`. If the
  server permits a retry, reuse the same identifier and unchanged payload.
  An edited draft is a new check. Check results do not predict inbox delivery.

## Write personalized outreach

- When the user first chooses EasyKOL writing, explain the value and price in
  their language. You can say, “EasyKOL looks at up to 10 recent posts and the
  creator's content tags to find a specific opening tied to your collaboration.
  It applies public email research and creator-outreach guidance to the subject,
  opening and request so the creator can quickly see why you're reaching out
  and how to reply. A completed draft costs 0.05 task points. You can edit it
  before sending.” Mention EasyKOL's aggregated outreach experience when the
  response confirms that evidence was used. Use the evidence actually returned
  when explaining the draft. The user can also send their own copy or saved template.
  For Chinese-speaking users, you can say, “我会参考这位达人最近最多 10 条作品和已有的内容标签，挑出与本次合作相关的作品细节写进开头，也会参考公开邮件研究和海外达人建联实践，把合作提议和下一步写清楚。每生成一封扣 0.05 任务点，你可以编辑草稿，再决定是否发送。”
- Run `email-draft --body-file - --confirm-spend` after the user authorizes
  0.05 task points per draft. Send a `requestId`, either a `brief` or an accessible
  `templateId`, and the creator's `kolId` or `creatorUrl`. Use `language: "en"`
  for briefs. If the user wants another language, use a template in that language.
  Include the user's brand, offer, deliverables and explicit constraints in the brief.
  When the user wants the exact wording of a template, fill only authorized
  variables and send the reviewed subject and body as custom copy.
- Present the subject and draft for review. When the service provides a grounded
  reason, briefly explain the referenced work and its relevance. Use the actual
  amount of available evidence. Keep internal template choices and implementation
  details private. Use the returned `draftId` for the unchanged approved draft.
  If the user edits the text, send their reviewed subject and content as custom copy.
- Preserve the request ID until the result is known. Use `email-request-status`
  after a lost response before considering generation again. When a stored draft
  has expired, disclose the price before creating a new one.

## Analyze a reply and prepare a counteroffer

- Identify the email thread in the linked EasyKOL account. Use
  `email-conversation-analyze --id <emailRecordId>` and report the latest substantive
  reply, confirmed quote and currency, the requested deliverables and any unclear
  terms. Use the quote evidence returned by the service.
- `email-conversation-negotiate --id <emailRecordId> --body-file -` takes a
  `requestId`, `currency` and `maxAmount`. Pass `targetAmount`, `strategy` or
  `instruction` when provided. State the proposed amount, currency and terms
  before sending. If the quote, required terms or the user's price limit is
  unclear, resolve the gap first. Sending is a separate authorized action.
- Send a reviewed reply in the original thread. Use its `replyToEmailRecordId`
  and the verified sender and recipient. Keep exact sender, recipient and thread
  scope when returning to a pending request.

## Templates

- `email-template-list`, `email-template-get --id`: read existing content first.
- `email-template-create`, `email-template-update --id`: JSON via `--body-file`
  (or `--body-file -` and stdin). Fields: name, subject, content, tags, cc,
  aiPersonalizedOpeningEnabled. Owner, enterprise and record state cannot be changed.
- `--shared` selects the authenticated email's enterprise. Writes require its
  administrator. Never reuse a previous customer's enterprise.
- `email-followup-template-list [--stage]`, `email-followup-template-create`,
  `email-followup-template-update --id`: stage-specific copy. Fields: stage, name,
  subject, content, cc, bcc, sortOrder; create also accepts shared (administrator).
  Only the creator can update a follow-up template.
- Supported variable: `{{nickname}}`. Preserve variables when rewriting.
  Pending batch plans load the saved template at delivery. Before updating
  an existing template via API, check its queued use in the web send plans.
  Save changes only within the scope the user authorized and respect template
  count limits.

Example update: `{"subject":"A collaboration idea for {{nickname}}","content":"Hi {{nickname}}, ..."}`.
Save the user's reviewed text or draft within their authorized scope. Verify the
saved template by ID. If the user designates it as their usual template for a
project, use `email-project-template-set --project-id <projectId> --template-id <id>`.
On later requests for that project, look up the preference with
`email-project-template-get --project-id <projectId>`. The preference is stored
for this account and Skill installation. Fetch the saved template, preserve
formatting and voice, and verify the final text before sending. Apply any
explicit template choice on the current request first.

## Automatic follow-ups

Read `email-followups-get --id` first. `email-followups-set --id --body-file ...`
accepts `followupEmails: [{"content":"...","daysAfter":3}]` with whole days >= 1 and requires
`--confirm-scheduled-changes`. Saving synchronizes pending scheduled emails,
including adding future follow-ups to active threads. Explain this impact and get
authorization for the concrete sequence before setting the flag. Existing authorization
applies when it already covers the change. A replacement can cancel pending steps.
The helper verifies the returned template and saved sequence. If the result is
uncertain, read the saved sequence and review pending plans before considering
another change.
Apply the environment’s data-deletion rules before changing or clearing a
sequence. EasyKOL runs the scheduled sequence and checks for replies in the
original conversation. Check the thread and mailbox status in the web workflow
when a plan is paused or a reply has not synced.
Subjects stay `Re: <first email subject>`; per-follow-up subjects are unsupported.
Sequence access follows the web template access rules; enterprise members can
configure accessible shared sequences, which also affects team pending schedules.

## Inbox, drafts, attachments, bulk batches and conversation stages (API)

All commands below cost **0 AI credits** and operate strictly on the
authenticated account's owned mailboxes and records:

- **Inbox & sync**: `email-inbox-messages --email <mailbox>` lists synced messages
  with `--folder`, `--from`, `--to`, `--subject`; `email-inbox-message --id <id>`
  reads the full text/HTML body and attachment metadata; `email-inbox-threads`
  and `email-inbox-thread --email <mailbox> --counterparty <addr>` read synced
  conversations chronologically; `email-inbox-stats` reports sync counts;
  `email-inbox-sync` triggers a background mailbox sync.
- **Saved drafts CRUD**: `email-draft-list`, `email-draft-get --id <id>`,
  `email-draft-save --body <json>` (supports `expectedUpdatedAt` optimistic lock;
  never sends mail), and `email-draft-delete --id <id> --confirm-delete`.
- **Attachments**: `email-attachment-upload --file <path>` uploads a local file
  to EasyKOL storage and returns an attachment ID; `email-attachment-get --id <id>`
  and `email-attachment-delete --id <id> --confirm-delete` manage owned attachments.
- **Bulk send batches & plan cancellation**: Check allowance with `email-batch-stat`
  and queue counts with `email-batch-status-stats` / `email-plans-list`. Submit an
  idempotent bulk batch only after explicit user review with
  `email-batch-send --body-file <file> --confirm-bulk-send` (include a fresh UUID
  `requestId`; never auto-retry on timeout — inspect `email-batch-receipt --request-id <uuid>`).
  Cancel pending plans before delivery using `email-plan-cancel --plan-id <id> --plan-type auto|followup --confirm-cancel`
  or `email-plans-cancel-many --ids <id1,id2> --confirm-cancel`.
- **Conversation stages / tags**: `email-stages-list`, `email-stage-create`,
  `email-stage-update`, `email-stage-delete --confirm-delete`, and
  `email-conversation-stage-set --conversation-key <emailRecordId|sync:...> --stage <nameOrKey>`.

## Sending a single email

Use the [web batch workflow](email-web.md#personalized-bulk-sending) for groups.

`email-senders` lists connected mailboxes without credentials. New mailbox binding
and reauthorization still use the web flow; do not claim API binding is supported.
`email-sender-default --id` sets an owned connected mailbox as default.
`email-sender-nickname --id --body-file` accepts `{"nickname":"Name"}`.
`email-sender-limit --id --body-file` accepts `{"autoEmailDailyLimit":50}`;
0 disables automatic sending on that mailbox, and the web maximum still applies.
The limit must be an integer and applies to automatic emails. Change mailbox
settings only when the user requests that setting change.

Before `email-send --body-file ... --confirm-send`, verify the actual recipient,
sender, subject, content, CC/BCC and automatic follow-up sequence. Use the
verified addresses in `email` and `usingEmail` so delivery uses the addresses
the user authorized. Fields also include templateId or followUpTemplateId,
kolId, projectId, subject, content, replyToEmailRecordId. When sending to a
creator surfaced from search or favorites, carry the verified `kolId` (and
`projectId` when scoped to a project) rather than sending an unlinked email-only
payload; for an email-only recipient or an address associated with multiple
creators, confirm the intended creator and address with the user before sending.
Include a new `requestId`
for each newly authorized send. Choose `draftId`, custom `subject` and `content`,
or a saved template as the source. An approved `draftId` sends the saved draft
without text overrides. Supplying a project and creator can also mark that
creator as liked, matching web sending; include this effect in the review.

When the user wants to visually inspect delivery status, replies, or batch
plans in a browser, jump directly in one hop to
[Send Details](https://app.easykol.com/email/sendDetails),
[Inbox](https://app.easykol.com/email/inbox), or
[Batch Send](https://app.easykol.com/email/batchSend) instead of navigating
through menus or scraping the app.

Never retry sending automatically: a network error may occur after delivery. Check
`email-request-status` with the original ID and mailbox/web records, and report
uncertain delivery before considering another send.
Use `email-record --id <returned-record-id>` to check a result. `submissionState=ACCEPTED`
means a persisted `sentAt` confirms submission; it does not guarantee inbox delivery.
`UNCONFIRMED` means `sentAt` is missing, even if legacy `status` says SENT. Do not
claim success or resend based on status alone. `isRead` / `isReplied` are stored
tracking signals, not proof of human reading or live polling.
`email-records [--page 1 --page-size 20 --to ... --template-id ...]` lists records
in the web template-owner scope and own follow-ups. Shared-template API sends can
also be read individually by their sender using `email-record`; keep returned IDs.
The list supports recipient and template filters. For read/reply filters, date
ranges, batch progress, CSV, or enterprise totals, use [web reporting](email-web.md#records-replies-and-reporting).
Existing web email rules and limits apply, with no additional API AI credits.
Do not expose internal model/provider names in copy or explanations.

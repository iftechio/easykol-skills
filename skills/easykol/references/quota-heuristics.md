# Quota Heuristics

EasyKOL bills against your membership quota (same credits as the web app).

## Keep paid work within the user's server-enforced budget

Every paid Skill task starts with the user's explicit credit limit:
1. Run `quota` (free) and ask the user: **"How many AI credits do you want to spend on this task?"** (include relevant unit prices so the user can pick a number).
2. Only after the user gives a number, run `budget-start --points <N>` (free). Never fabricate a budget number without explicit user approval.
3. Every paid CLI command automatically sends `X-EasyKOL-Budget-Id` to the server. The server atomically reserves and settles actual charges (cached free reuses charge 0; async zero-result refunds restore the budget) and blocks with HTTP `429` (`EXTERNAL_BUDGET_EXCEEDED`, CLI exit 8) before exceeding the ceiling.
4. When the budget is reached, stop immediately, deliver all usable results already collected, report spent vs. approved credits, and ask if the user wants to run `budget-topup --points <N>`.
5. Run `budget-close` when delivering final results so the next task always asks the user for a fresh budget.

## Instructions for common spending decisions

| Situation | Agent instruction |
| --- | --- |
| “I have 20 credits. See how many you can find.” | Quote and run one batch when authorized. Inspect the qualified yield and read all free pages. Expand only when it serves the target within the authorized scope. Report the count and shortfall when further spending is unlikely to help. |
| “Find 100” or “get more” | Count unique creators across saved pages and rounds first. Reuse free pages of the existing task. A new paid batch needs a remaining target or a requested expansion. Preserve the existing conditions and stop at the requested count. |
| “Find high-quality creators” or “verify fit” | Start with the search's AI assessment, current account data and evidence. Shortlist before buying enrichment. For each paid lookup, identify the exact missing requirement and how the returned field could change the decision. Leave other candidates pending. |
| “Show me proof for each creator” | Collect proof for the deliverable rows. Reuse returned profiles, work links, receipts and available public evidence. If proof is required only for accepted creators, avoid calls for excluded rows. Batch or deduplicate by stable account and work ID. |
| “Check audience, emails, or store links” | Reuse existing data and reports before buying new data. Apply each check to the accounts that need it. Use grouped email calls when practical. Quote the selected audience tier and number of accounts before starting; a broad discovery request alone does not imply a full audience audit or paid contact extraction. |
| “The search returned nothing” | Check readiness, effective filters and settlement. For a settled empty batch, explain what was returned and use free preparation to diagnose a possible change. Preserve hard conditions and the user's keyword and tag choices. Try another paid direction only within an authorized search plan. |
| Submission or a paid lookup times out | Use the existing task, batch, request ID or idempotency key for recovery where supported. If a paid lookup has no supported recovery route and its charge is unclear, report the uncertainty and leave the evidence pending before any paid retry. |
| “This is spending too much” or “Why is this so slow?” | Pause new paid submissions and stop dispatching pending paid lookups. Read already-submitted task results and settlement for free. Explain what each charge bought and present the usable results already collected. Resume paid work when the user confirms they want to continue. |
| The agent is about to run a loop | Deduplicate first, cap the number of eligible accounts by the approved amount, and compute the maximum total for the entire loop before the first call. A small per-call charge can become the largest cost of the task. |

Example user wording the agent should honor:

- “At most 5 credits total. Read saved results and give me one quoted search
  batch. Show the shortlist and its clickable profile links before expanding.”
- “Screen from the search results first. Spend up to 1 credit on missing
  evidence for genuinely promising candidates. Return the rest as pending.”
- “Show me the proposed keywords and tags first. Wait for my selection
  before starting Fast or Standard search. You can choose if I say so.”
- “If we're short, return the verified results, actual charges, pending
  reservations and the reason for the shortfall. Stop paid work at the cap.”

## V2 search billing

`search-v2` and `search-next` reserve the server quote (same rules as the web app),
not N displayed creators. 1 task point = 10 raw quota. Currently a normal batch
usually reserves 1 point; selected advanced filters multiply it to 2. Read quote
rather than hard-coding prices. Zero delivered results are refunded in settlement;
a refund is final only when settlement.pending=false.

`task` reads stored pages for free. Changing offset/limit does not create a batch.
`search` explicitly retains the V1 per-result contract (N raw quota).

## Cost per Command

| Command | Cost | Notes |
|---------|------|-------|
| `doctor` | free | Local + connectivity check |
| `auth` | free | Saves API key and email |
| `quota` | free | Shows remaining credits |
| `budget-start` / `budget-status` / `budget-topup` / `budget-close` | free | Manages the user-approved server-enforced AI credit budget for the current task |
| `social-data-limits` / `social-data` | free (0 AI credits) | 8-platform public basic social data (YouTube, Instagram, TikTok, X, Threads, Reddit, Facebook, LinkedIn); subject to QPS/QPM/daily caps, no budget lock required |
| `x-search-pricing` / `x-search-result` / `x-search-history` / `x-search-project-status` / `x-search-favorite` | free (0 AI credits) | Check X/Reddit pricing, read saved results/history, or save X search creators into an owned project |
| `x-search` | Live quote from `x-search-pricing` | X (Twitter) (`1.0` credit; `0.5` under low-result threshold; `0` on empty) or Reddit (`2.0` credits) creator search with idempotent `requestId` (free trial slots apply when eligible) |
| `x-search-reddit-page` / `x-search-reddit-export` | **1.0 AI credit** per new page or export | Paginate (`--page >= 2`) or export CSV (`--output <file.csv>`) for a saved Reddit creator search (`--search-id`); replays with the same identity are free |
| `email-inbox-*` / `email-draft-*` / `email-attachment-*` / `email-batch-*` / `email-plans-*` / `email-stages-*` / `email-conversation-stage-set` | free (0 AI credits) | Mailbox inbox reads/sync, draft CRUD, attachments, bulk send/cancel (subject to mailbox daily sending limits), and conversation stages |
| `schema` / `exit-codes` | free | API helper self-description |
| `parse-v2` | free | Mode-specific preparation and task-point quote |
| `more-words` | free | More keyword suggestions |
| `search-v2` / `search-next` | **server batch quote** | task-point reservation; excess/zero-result refunds at settlement |
| `task` | free | Existing task and stored pages |
| `source-discovery-submit` | Website quote for the source and requested count | Obtaining a quote, polling and reading stored pages are free. |
| `hashtag-discovery-submit` / `hashtag-discovery-retry` | Website price for the selected tags and counts, or one failed child on manual retry | Read the current tag state and quote before submitting. Save the root task and batch ID for recovery. |
| `full-discovery-submit` | Website rate for creators delivered | Read the live unit price before submission. Total charges depend on delivery and the email filter. Quotes, task lists, status and result pages are free. |
| `competitor-research-plan` | free (0 AI credits) | Generates brand/product keywords, hashtags, official accounts, quote and default date range. |
| `competitor-research-submit` | **10 / 20 / 30 AI credits** (`quick` / `standard` / `deep`) | Matches web **按竞品** pricing. Charged upfront with no auto-refund on failure. Retrying the same `--request-id` with identical inputs adds no charge. |
| `competitor-research-list` / `status` / `items` / `creators` / `report` / `contacts` / `shortlist` | free (0 AI credits) | Check existing runs, poll progress, read paginated works/creators, fetch verified contacts (emails follow membership access), or shortlist into an owned project. |
| `search` | **N raw quota** | Original V1 contract |
| `kol` | 0.1 AI credits per 5 successful calls | Charged in batches of 5 calls |
| `creator-recent-posts` | 0.1 AI credits per successful query | An empty result for a stored profile counts as successful. Failed queries do not charge. |
| `tiktok-cart` | 0.1 AI credits per successful query | Uses the same billing as recent posts. Failed queries do not charge. |
| `fake-followers` | 2 AI credits per new standalone sample report | Eligible reuse and `fake-followers-result` are free. |
| `favorites-*` | 0 | Project favorites (incl. `TWITTER`), sharing, `favorites-export-columns`, and custom-column favorites Excel export. |
| `creators-by-email` | 0.1 AI credits per returned creator | Zero matches are free. Default `--limit 20` caps at 2 points (max `--limit 60` caps at 6 points). |
| `video` | 0.1 AI credits per 5 successful video data queries | 50 successful queries total 1 AI credit. Web video refresh and AI content analysis have separate billing. |
| `tracked-videos` / `tracked-video-trends` | free (0 AI credits) | Read already-tracked campaign placement videos and historical trend snapshots. |
| `similar` | **1 AI credit per call** | Same rate regardless of returned result count; `similar-result --task-id <id>` reads/resumes for free |
| `emails` | **0.1 AI credits per 5 URLs** | Rounded up (`1` URL = `0.1`, `6` URLs = `0.2`); `emails-result --task-id <id>` reads/resumes for free |
| `lite-audience-preview` / `lite-audience-list` / `lite-audience-get` / `lite-audience-export` | free (0 AI credits) | Preview & quote up to 100 mixed YT/TT/IG profiles, read batch results, or export Excel ([Lite Audience](lite-audience.md)). |
| `lite-audience-submit` | **0.1 AI credits per successful uncached creator** | Verify live pricing via `lite-audience-preview` first. Ten successful uncached creators cost 1 credit; cache hits and failed items are free. |
| `video-comments-precheck` / `video-comments-get` / `video-comments-latest` / `video-comments-export` | free (0 AI credits) | Pre-check comment scraping price, poll task status, read latest completed report, or download comments Excel. |
| `video-comments-submit` | **1.0 fetch + 1.0 AI insight = 2.0 AI credits** | Fetch fee is waived (`1.0` total) when reusing a recent comment snapshot; failed tasks refund to `0`. |
| `tiktok-comment-country` | free (0 AI credits) | Read unlocked TikTok commenter country distribution. |
| `tiktok-comment-country-unlock` | **1.0 AI credit per 100 commenters** | Unlocks `--batches` (`1–5`, 100 commenters per batch). |
| `exclude-list-stats` / `exclude-list-preview` / `exclude-list-task` / `exclude-list-clear` | free (0 AI credits) | Read, preview, poll, or clear account/team creator exclusion blocklists. |
| `exclude-list-add` | **0 AI credits for local/inventory URLs** (`0.1` per live-crawled shortlink row) | Check `exclude-list-preview` first; standard inventory/profile URLs add for free. |
| `short-links-list` / `short-link-create` / `short-link-update` / `short-link-stats` / `short-link-delete` | free (0 AI credits) | Create, update, inspect 30-day UV/PV click trends, or delete UTM campaign tracking short links. |
| `brand-monitors-list` / `brand-monitor-report` / `brand-monitor-export` | free (0 AI credits) | List owned brand monitoring projects, read up to 31-day mention reports, or export mentions CSV/XLSX. |
| `tiktok-shop-hot-videos` / `tiktok-shop-hot-products` | free (0 AI credits) | Read trending TikTok Shop commerce videos and 28-day GMV/sales product catalogs. |
| `audience` | **1 / 2 / 6 AI credits** | The default is 2×. A free quota read verifies deployment support for 1× or 6× before submission. Recent results at the same or a higher tier can be reused for free. |
| `audience-result` | 0 | Read an existing audience task by ID |

## Existing helper calls

For analysis and writing in the current Skill workflow, use the user's own AI.
The prices below apply to existing helper calls when explicitly requested by
name. Check the live quote before invoking a paid call.

| Command | Cost | Notes |
|---|---|---|
| `video-analysis` | **0.5 AI credits** | New task acceptance. Resuming with the same task ID adds no charge. |
| `video-analysis-result` | free | Read the status and report of an existing task by ID |
| `email-check` | First 10 successful checks per account free, then 0.01 task points per successful check | `email-check-quote` shows the cost and free uses remaining. Reuse the request ID for a retry. |
| `email-draft` | 0.05 task points per successful draft | Ask only when authorization for this amount is missing. Checking the result by request ID is free. |
| `email-conversation-analyze` / `email-conversation-negotiate` | 0 | Analyze an accessible conversation or prepare a counteroffer draft. |

## Search Session Budget

The shared guard uses raw quota, default **50 quota = 5 task points** per 2-hour
window (`EASYKOL_SEARCH_SESSION_BUDGET`). V2 converts quoted points ×10, records a
reservation keyed by request identity, and reconciles actual net cost on finalized
task reads. Retrying the same request does not add another reservation. Pending
refunds conservatively remain reserved. Saved request files live in
`~/.easykol/search-tasks/`; do not delete them while submission outcome is uncertain.

V1 search retains its limit soft cap of 30 and hard max of 50. These limits
are not V2 pricing rules. V2 uses batchCount, and reading stored rows is free.

Exit 8 means the proposed spend exceeds the guard. Explain the quote and current
spend, and use --confirm-spend only with existing explicit user authorization.
Authorization persists across necessary stages and turns within the approved
scope; do not ask for the same permission repeatedly. Never silently expand scope.
On quota exhaustion (exit 3), stop paid work and report the returned top-up action.

## Checking Quota

Run `node "{baseDir}/scripts/api.cjs" quota` when the user asks, at session start, and before any plan that
may cost more than the user's requested result count. The response shows total,
used, remaining, and daily limits.

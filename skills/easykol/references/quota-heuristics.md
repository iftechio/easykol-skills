# Quota Heuristics

EasyKOL bills against your membership quota (same credits as the web app).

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
| `schema` / `exit-codes` | free | API helper self-description |
| `parse-v2` | free | Mode-specific preparation and task-point quote |
| `more-words` | free | More keyword suggestions |
| `search-v2` / `search-next` | **server batch quote** | task-point reservation; excess/zero-result refunds at settlement |
| `task` | free | Existing task and stored pages |
| `source-discovery-submit` | Website quote for the source and requested count | Obtaining a quote, polling and reading stored pages are free. |
| `hashtag-discovery-submit` / `hashtag-discovery-retry` | Website price for the selected tags and counts, or one failed child on manual retry | Read the current tag state and quote before submitting. Save the root task and batch ID for recovery. |
| `full-discovery-submit` | Website rate for creators delivered | Read the live unit price before submission. Total charges depend on delivery and the email filter. Quotes, task lists, status and result pages are free. |
| `search` | **N raw quota** | Original V1 contract |
| `kol` | 0.1 AI credits per 5 successful calls | Charged in batches of 5 calls |
| `creator-recent-posts` | 0.1 AI credits per successful query | An empty result for a stored profile counts as successful. Failed queries do not charge. |
| `tiktok-cart` | 0.1 AI credits per successful query | Uses the same billing as recent posts. Failed queries do not charge. |
| `fake-followers` | 2 AI credits per new standalone sample report | Eligible reuse and `fake-followers-result` are free. |
| `favorites-*` | 0 | Project favorites, sharing and standard favorites Excel export. |
| `creators-by-email` | 0.1 AI credits per returned creator | Zero matches are free. Default cap of 20 creators costs at most 2 points. |
| `video` | 0.1 AI credits per 5 successful video data queries | 50 successful queries total 1 AI credit. Web video refresh and AI content analysis have separate billing. |
| `similar` | **1 AI credit per call** | Same rate regardless of returned result count |
| `emails` | **0.1 AI credits per 5 URLs** | Rounded up. 1 URL costs 0.1 AI credits and 6 URLs cost 0.2 AI credits. |
| [Lite Audience for TikTok, Instagram and YouTube](lite-audience.md) | **0.1 AI credits per successful uncached creator when billing is enabled** | Verify live pricing before submitting. Ten successful uncached creators cost 1 credit. Cached and failed items are free. |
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

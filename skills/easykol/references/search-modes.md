# Intelligent Search V2

See [API response status codes](error-codes.md#external-api-response-status-codes) for HTTP and business outcomes.

The bundled script uses the external V2 backend. It includes fast, standard,
beta, tag and keyword. Each option requires a compatible API deployment.

## Call chain

User requirement → API helper `search-v2 --mode` → free POST `/external/v2/intelligent-search/parse`
→ prepared parameters + task-point quote → quote-based local budget guard
→ POST `/external/v2/intelligent-search` with stable `idempotencyKey`
→ atomic quota reservation and WEB_SEARCH task creation → existing queue/worker
→ persisted results → GET `/external/v2/intelligent-search/{taskId}`
→ completed task → POST `/{taskId}/next` with a fresh key → inherited parameters.

| Mode | Behavior |
|------|----------|
| fast (default) | Target 40/batch; stored-data recall, hard-condition checks and text relevance; refresh after delivery |
| standard | Target 30/batch; stable unified search, profile relevance, realtime hydration/pruning |
| beta | Target 30/batch; AI relevance screening, crawler refresh and filtering with updated creator data; optional visual screening |
| tag | Search by explicit `--tags`. Target 40/batch for historical data and 30/batch for realtime data |
| keyword | Search by explicit `--keywords`. Target 40/batch for historical data and 30/batch for realtime data |

Use one batch by default. Fast, standard, tag and keyword accept 1–10 batches.
Beta accepts 1–20 batches on a compatible deployment. Older APIs can reject
beta requests for more than one batch and the tag or keyword mode. Use
`quote.targetResults` for the current target. The delivered count depends on
available matches.

Tag and keyword modes default to historical data. Set `--search-data-mode realtime`
for realtime data. These modes accept an optional sentence and use the explicit
inputs without AI rewriting.
Only beta accepts `--visual` and `--product`. `--audience` and `--ideal-influencer`
require `--product`; consumer demographics never become creator gender/age filters.

Check the [filter reference](search-filters.md) for platform rules and
[valid content keys](search-filters.md#content-filter-keys). Verify `parameters`
in the preview and `effectiveParameters` on the saved task.

By default, a V2 search uses a virtual project for the current user. To attach
the task to an owned project, pass `search-v2 --project-id <id>`. Include that
ID on later queries in the round. Beta `--visual` can assign LIKE and DISLIKE
ratings to new creators. Enable it in a project only with permission for these
changes. Search respects exclusions and previously delivered results in both scopes.

## Search rounds

The first `search-v2` generates a random `searchRoundId`. Reuse it with
`--round-id` on every new direction of the same brief. An integration can set
`EASYKOL_SEARCH_ROUND_ID` for just those subprocesses. Keep that ID separate from
the per-request idempotency key. A completed task's full visible account list
is excluded from future queries in the round, even when the user only read the
first page. Read unused rows in that task for free before buying more results.
Use the same authenticated account, project and round across directions. The service matches account IDs across
queries even when words change. Accounts on different platforms remain distinct.

Example for a brief allowing three batches across two directions. The first
query returns 35 of the requested 60. Use the first response's actual round ID
and request the remaining 25 from the second direction, with up to two batches.

```sh
node "{baseDir}/scripts/api.cjs" search-v2 --platform YOUTUBE --mode keyword --keywords 'road cycling' --regions US --target 60 --max-batches 1
node "{baseDir}/scripts/api.cjs" search-v2 --platform YOUTUBE --mode keyword --keywords 'bike fit' --regions US --round-id SAVED_ROUND_ID --target 25 --max-batches 2
```

- `--target` counts new accounts in this call. `--batches` selects the initial
  order. `--max-batches` caps total batches across that order and its automatic
  continuations. Omitting the cap authorizes only the initial order. Apply any
  stricter user budget and never infer extra paid capacity from a shortfall.
- In target mode, `data` contains the merged delivery. `fill.tasks` lists source
  IDs, delivered counts and individual settlements. `taskId` is the latest task.
  `fill.shortfall` and `fill.stopReason` distinguish target reached, no progress,
  batch limit, session budget, pending work, deadline and failure. Each task's
  stored export still covers that individual task. If the next batch exceeds the
  budget, the helper returns the collected rows and `fill.stopReason=budget`.
  Deliver those rows and resume only within an approved budget.
- To recover a partial fill, replay its original command with the original root
  key. A replay reconstructs the delivery from the same tasks, so replace the
  partial output. `--no-wait` submits only the first task. Resume without it to
  finish the fill. An unsupported round field stops preparation before charging.
  Never silently retry without the round. Round results are readable on COMPLETED.

## Commands

For paid Fast or Standard calls, use the confirmed or explicitly delegated
lists described in the [search workflow](search-workflow.md#search-workflow).

```sh
node "{baseDir}/scripts/api.cjs" search-v2 --mode fast --platform TIKTOK --sentence 'Gaming creators in US' --regions US --keywords 'SELECTED_KEYWORDS' --tags 'SELECTED_TAGS'
node "{baseDir}/scripts/api.cjs" search-v2 --mode standard --platform INSTAGRAM --sentence 'Fitness creators in UK' --regions GB --keywords 'SELECTED_KEYWORDS' --tags 'SELECTED_TAGS'
node "{baseDir}/scripts/api.cjs" search-v2 --mode beta --platform YOUTUBE --sentence 'Running equipment reviewers' --product 'Running headphones' --audience 'Runners'
node "{baseDir}/scripts/api.cjs" search-v2 --mode keyword --platform YOUTUBE --keywords 'running shoes,shoe reviews' --search-data-mode realtime
node "{baseDir}/scripts/api.cjs" parse-v2 --mode fast --platform TIKTOK --sentence 'Gaming creators in US'
node "{baseDir}/scripts/api.cjs" task --task-id TASK_ID --offset 0 --limit 100
node "{baseDir}/scripts/api.cjs" task --task-id WEB_TASK_ID --project-id PROJECT_ID --attitude NORATE
node "{baseDir}/scripts/api.cjs" search-export --task-id WEB_TASK_ID --project-id PROJECT_ID --attitude LIKE --output ./favorites.xlsx
node "{baseDir}/scripts/api.cjs" search-next --task-id COMPLETED_TASK_ID --idempotency-key campaign-next-002
```

`--no-wait` returns the task immediately; `--timeout` controls the polling wait.
There is no V2 `--limit` on search creation. Use `task --limit` to read stored rows.
Present only the user's requested number; a small displayed list still costs the
whole quoted batch.

## Result contract

- `searchMode`, `effectiveParameters`: actual saved execution.
- `status`: persisted state, including PENDING, PROCESSING, RESULT_READY,
  COMPLETING, COMPLETED, FAILED and pause states. `resultsReady` allows reading.
- `total`, `nextOffset`: current task's delivered rows / next stored page.
- `counts.delivered` reports the number delivered when available. A missing count
  or a failed task does not establish zero matches.
- A FAILED task with `resultsReady=true` may have paid historical results.
  Read or export them for free. Target mode counts their unique rows and stops
  with `fill.stopReason=failed`. Never automatically replace a failed task.
- `data`: kolId, creator profile, current platform metrics, metricsUpdatedAt
  (platform row update timestamp), `reason`, `evidence` and `screening` (passed or unverified).
  Each row may have an empty reason or null evidence. When present, evidence
  includes `matches` (type and optional field, value and detail), `recommendation`
  and `retrieval` (available match counts and flags). Missing information is
  unknown. Never turn a retrieval hit into proof of a post or collaboration.
  A project task can show prior batches. For `search-next --target`, the helper
  excludes the original project task’s stored rows when counting new matches.
- `quote`: taskPoints, reserved price, batchCount and targetResults.
- `settlement`: actual charged/refunded/net task points and pending flag. Wait for
  pending=false before calling a refund final. Cached metrics can refresh after
  delivery, while task membership and reasons stay pinned to the task.

## Recovery

The API helper saves exact request bodies and keys in ~/.easykol/search-tasks/ before
submitting. With a task ID, keep reading that task. If submission timed out before
an ID was received, run the same command with its printed `--idempotency-key`;
`search-v2` can recover from the journal without repeating platform/sentence flags.
For an uncertain submission, the helper first looks up the exact saved request
for free. This also works after the original submission used the last credit.
A match returns the original task. If a paid search failed to enter the
queue, recovery can resume that task without another charge. Only a missing
task (HTTP 404) permits replay of that same body and key under the active
budget. A different request returns 409 and stops recovery. A missing or
expired budget (code 3952) requires a new user-approved budget for paid work.
The key is scoped to the authenticated user and must contain 8–128 characters.
Never recover by making a new key or switching to V1.

When the API lacks server budgets, the local fallback holds the quoted credits
before submission. Other searches using the same profile cannot use those credits,
even if the connection drops. Check `budget-status` for reserved, spent and
remaining credits. A definitive rejection releases the hold. An acknowledged
charge is reconciled to its final net cost on a task read. A replacement budget
does not inherit an earlier request's charge.

After upgrading, resume with the original key. The helper checks unfinished
requests for free, including older records without a task ID. If a project or legacy no-round
continuation lacks the source creator list, it reads the saved source pages
before counting new creators toward the target.

A continuation keeps the source mode and filters. It inherits the batch count
unless the user requests and authorizes another count with `--batches`. Wait for
COMPLETED and follow the latest returned task ID. On 409 for an existing child, read
that child and continue from it. A failed child can be replaced with a newly
authorized continuation from its completed parent; refund status remains separate.

Original `search` / `parse` commands retain their V1 names, options and output.
Use `search-v2` for new intelligent searches. On a compatible deployment, use
`task`, `search-next` or `search-export` with the exact `--project-id` and task ID
for an owned website task. If a deployed API rejects a
field, follow [deployment error guidance](error-codes.md) before taking further
action.

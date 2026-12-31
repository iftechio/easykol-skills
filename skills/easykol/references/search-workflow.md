# Creator discovery and search results

For the eight core tools, owner approval and verified pagination, use [the core workflow](core-tools.md). This page covers the full catalog and existing tasks. Never switch catalogs to bypass a limit or a hard condition.

See [API response status codes](error-codes.md#external-api-response-status-codes) for HTTP and business outcomes.

Turn a natural-language request into a shortlist of relevant creators.

When the user specifies a native platform source or asks for background full
collection, use the [crawler hub workflow](crawlers.md). Preserve the
selected source, filters and scope. For content fit, apply the same
[work evidence checks](creator-match-review.md) to crawler candidates.

### X (Twitter) and Reddit creator search

Use `x-search-pricing`, `x-search`, `x-search-result`, `x-search-history`,
`x-search-project-status`, and `x-search-favorite` via `scripts/api.cjs` (see
[X and Reddit creator search API](x-search.md)) to run semantic Smart or Keyword
creator discovery on X (Twitter) and Reddit, check live quotes, and save X
creators directly into EasyKOL projects (`favorites-list --platform TWITTER`).
You can also open the signed-in [X Smart Search page](https://app.easykol.com/x-smart-search)
for one-hop visual inspection.

Keep average and median **post views** distinct (`--min-avg-views` vs
`--min-median-views`) and report the available matching posts or profile
evidence. Provide clickable X profile links. For a mixed-platform brief, run
`x-search` for X/Reddit and `search-v2` below for YouTube, TikTok, and
Instagram, counting unique creators toward the requested total. For a single
known X profile, see [profile lookup](creator-evaluation.md#profile).

### Choose a Mode

The bundled helper calls the deployed external V2 API. Read
`{baseDir}/references/search-modes.md` for the request / result contract.

| User intent | Mode | Existing web pipeline | Target per batch |
|-------------|------|-----------------------|------------------|
| Quick shortlist, no specified mode | `fast` (default; tell the user) | mode 8 historical, stored data + text relevance, background refresh | 40 |
| Normal / standard search | `standard` | mode 8 regular, profile relevance + realtime refresh and hard-filter recheck | 30 |
| Beta / Pro, product promotion fit or visual screening | `beta` | mode 7, product requirements + optional visual screening | 30 |
| Search with selected canonical tags | `tag` | mode 5 | 40 historical / 30 realtime |
| Search with explicit keywords | `keyword` | mode 6 | 40 historical / 30 realtime |

Use the live `quote.targetResults` for the current request. Default to one batch.
Use the specified mode when the user chooses one. For a new natural-language search,
use Beta when the brief calls for product fit or visual screening, and use standard
or fast for general discovery. A visual search setting alone supplies no evidence
of an action in a specific work. Use `--search-data-mode historical|realtime`
for tag or keyword mode, with historical as the default. Beta accepts 1–20 batches
on compatible deployments. If the backend still supports only a single beta
batch or rejects a requested mode, report the response and preserve the chosen
mode and budget.

To run a search in a project the user owns, resolve its ID with `favorites-projects`.
Pass `--project-id <id>` to `search-v2` and keep the same project for each direction
in the round. Leave the ID out of `parse-v2`. Check `effectiveParameters.projectId`
on the task. A workspace summary alone grants no permission to attach a search.
Beta `--visual` can assign LIKE or DISLIKE to new creators in that project. Use it
only when the user has authorized those ratings. Read
[project status](creator-workflows.md#project-favorites-and-excel) for recent task IDs.

For existing search tasks preserve their mode and filters; read
`{baseDir}/references/pro-pagination.md` before continuation.

### One search round per brief

Manage the round for the user. Start the first `search-v2` without a round ID.
Save its `searchRoundId` alongside the brief, task IDs, user target and number
already delivered. **Every later `search-v2` for that brief must pass
`--round-id <saved searchRoundId>`**, including changed keywords, tags,
languages, countries, platforms, modes, different angles and follow-up requests
for more. Use a fresh submission key for a new query. `search-next` inherits the
round. Run queries in order and wait for completion. On a round conflict, read
the in-flight task and resume the pending query with its original key.
Start a fresh round only for an independent brief or an explicit reset. Never
reuse a time window, account-wide last round or a different customer's ID.

When a headcount is requested, **use `--target` for the remaining new accounts**
and set `--max-batches` to the total authorized batches for this call, including
its initial batch. Start with one batch unless explicitly directed otherwise.
The helper reads stored pages first and automatically continues one batch at a
time. Subtract the distinct creators already delivered across all directions. For
“another 20”, the target is 20. For “100 in total” after 65, the target is 35.
Do not count a replay or a stored page twice. If a direction yields no new
matches, move to another allowed direction within the same round and remaining
budget. Keep every hard filter. Report the delivered count, gap and stop reason
if the allowed scope is exhausted. Never fill a gap with prior accounts.
See [round recovery and spending](search-modes.md#search-rounds).

### Search Workflow

1. Preflight the user's hard requirements. Preserve platform, creator region and
   language, follower and performance ranges, recent activity, contact and
   content filters. For Instagram, use the selected likes or views range. For views, preserve the
   requested average or median. See
   [search filters](search-filters.md) for platform-specific support.
   Audience demographics require separate `audience` analysis; unsupported metrics
   such as TikTok Shop fulfilment rate must remain unverified. Do not convert an
   unsupported hard condition to a keyword and claim verification.
2. Infer platform, countries and requested mode from context. Ask for a critical
   missing platform once. Put all target countries in one `--regions` list; omit
   filters the user did not specify rather than inventing thresholds. Consumer
   target age/gender belongs to Beta `--product` / `--audience`, not creator filters.
3. For a new Fast or Standard query, run free `parse-v2` for the selected mode and
   platform. Present the suggested keywords and canonical tags as separate lists
   with the batch quote. Let the user choose, edit, or decline either list.
   Wait for their selection before submitting a paid search unless they already
   provided the final lists or explicitly asked the AI to choose. A search
   brief or budget alone does not delegate the choice. With delegation, choose
   within scope and tell the user which lists will be used with the quote.
   Pass the exact confirmed or delegated lists via `--keywords` and `--tags`.
   If either list was explicitly declined, pass its flag with an empty string
   to send an empty array. Omitting the flag permits parser-generated values.
   Check the free preview's `parameters.keywords` and `parameters.canonicalTags`
   against the selection before the paid call. Use one batch by default. In
   explicit tag or keyword mode, pass the requested lists unchanged. Continue
   in the same round without asking again when a batch inherits the same
   approved lists. For a new or changed Fast or Standard list, use the same
   selection rule within that round.
4. Keep the returned `searchRoundId`, `taskId`, `idempotencyKey` and any bound project ID. `search-v2` waits for readable
   results by default; `--no-wait` returns immediately. A timeout is not a failed
   search. Resume `task --task-id <id>` for free; if submission outcome is uncertain,
   recover `search-v2 --idempotency-key <original-key>` from the saved local journal.
   Never start a replacement paid search because polling timed out.
5. Present up to the requested number from the readable results and deduplicate by
   `kolId` / URL. For each creator delivered, render their name or handle as a
   direct link to the returned `profileUrl` in chat and include a clickable
   profile link in the delivered table or export. A task link and a work link
   serve different purposes. If a result has no profile URL, use a platform
   profile URL only when its exact handle or channel ID is available and
   unambiguous. Otherwise mark the profile link unavailable and give the
   returned identifier. Compare required filters with `effectiveParameters` and verify
   supported hard conditions against returned fields. Keep missing or unapplied
   filters, missing metrics, `screening=unverified` and unsupported requirements
   marked as unverified. Describe
   partial candidates honestly. Contact presence does not prove a public or
   deliverable email; count actual non-empty emails when required.
6. For a shortlist that judges what creators make, show the work behind each
   judgment. Use the [creator match review](creator-match-review.md) to
   check required actions and hard conditions, cite the data EasyKOL returned,
   and separate demonstrated fit, missing evidence and proposed collaborations.
   Apply the same review when explaining an earlier recommendation.

For taxonomy filters and explicit empty keyword behavior, read
`{baseDir}/references/search-filters.md`. TikTok Shop is a stored-data hard filter,
not a live storefront check. If a filtered request returns zero, compare one-filter
variants and inspect `effectiveParameters` / funnel counts before blaming numeric
ranges. In fast mode, distinguish a true empty candidate pool from virtual-project
exclusion degradation.

`RESULT_READY` means results may be read, not that processing/settlement completed.
`COMPLETED` with `settlement.pending=true` still awaits refund reconciliation.
Unknown stage counts are `null`, not zero. Never label a failed or unfinished task
as zero recall or treat unknown judgments as rejection.

### Reading More Results and Continuing

- `task --task-id <id> --offset 50 --limit 50` reads another stored page **for free**.
  Exhaust the existing task's `nextOffset` before requesting another paid batch.
- When the authorized target needs another batch, wait for `COMPLETED`, then
  `search-next --task-id <latest-id>` using a new idempotency key. It inherits mode,
  platform and filters. Continue serially from each returned child task; do not
  branch from an older parent or launch parallel continuations.
- For a project-bound or owned website search, include `--project-id <id>` and the exact task ID.
  Use `task` filters for the requested category or attributes, and preserve them for
  `search-export`. `search-next --batches` changes continuation size within the
  authorized limit. The source filters and mode are inherited.
- Stop when the user's requested number is reached. Explain any shortfall and keep
  the mode and filters the user chose.

For Excel, use `search-export --task-id <id> --output <path>`. Add
`--project-id <id>` for tasks in an owned project and apply the requested result filters.
Creator emails are omitted by default. Use `--include-emails` when requested.
See [search results and export filters](search-filters.md#result-and-export-filters).

### Native search history links

For every delivered EasyKOL web-search batch, lead with the signed-in EasyKOL
results link for that exact task. Use the same results route as the website's
search history. Include one link per task when several tasks contributed to the
list. Keep direct creator profile links in the individual rows.

Build `https://app.easykol.com/search/webSearch` with URL-encoded query parameters:
`projectId`, `taskId`, `history=1`, `platform`, `status`, `fromMode`,
and `webSearchBeta=1`. Use the task's actual project, ID, and platform.
Follow the website history settings: Beta uses `fromMode=intelligent`, Fast
and Standard use `fromMode=intelligent-legacy`, Tag uses `fromMode=tags`,
and Keyword uses `fromMode=keyword`. Use `status=pending` for these modes
without visual screening and `status=favorite` for visual-screened Beta.
Here `status` selects the results tab, so a completed task can use `pending`.

For a bound project, use `effectiveParameters.projectId` directly. For other searches,
use a native link or project ID returned by the service or confirmed in the signed-in
account's search history. In API V2 rounds on deployments using virtual
round projects, searches in the same round share a project. Reuse a verified
project from that round when the task belongs to the same owner and the task
read confirms the round and platform. When the deployment contract and the
authenticated owner's user ID are verified, the round project ID is
`__external_api_v2__:<ownerUserId>:<first 24 hex characters of SHA-256("external-round-v1:" + searchRoundId)>`.
Some API responses omit the project and owner IDs. Resolve them from the
signed-in web history when needed. If the project cannot be verified, explain
that the native link is unavailable and still give the task ID and creator
profile links. A round ID, local report, or admin preview URL cannot serve as
the native results link.

### Budget Control

The API helper reserves the **server quote**, not the number of displayed rows. One task
point equals 10 raw quota. The shared rolling API helper search budget defaults to 50 raw
quota (5 points) per 2-hour window; finalized refunds reconcile on task reads.
Use `{baseDir}/references/quota-heuristics.md` for details.

Use one batch by default. For a user-authorized larger plan, sum the quoted batch
costs and continue within that authorization; do not request repeated permission
at every stage. If the plan exceeds the user's approved scope/budget or the API helper
returns exit 8, explain the extra cost and obtain approval before `--confirm-spend`.
Existing explicit approval persists across turns; never invent it.

For distinct niches in one brief, run focused searches serially with the same
`--round-id`, preserve shared filters and count each account once. Every search has its own batch quote: reducing the
number shown does **not** reduce its price. Keep the combined plan within the
user's authorized budget. `estimatedTotal` is not a complete candidate pool.

### Legacy Compatibility

`search` / `parse` keep their original V1 names, options and behavior. They do not share the V2 search
contract or support task continuation. `more-words` is also a V1 utility. Do not
silently use them when V2 returns 404 or a mode-specific request fails; report the
backend/version mismatch. Profile, video, emails, similar and audience commands use their own endpoints.

### Lookalike Discovery

Use `node "{baseDir}/scripts/api.cjs" similar --url <profile-url>` when the user wants creators similar to a
specific channel. This is async and takes ~30s; tell the user you are searching.
If polling times out (or `--submit-only` was passed), resume for free via
`similar-result --task-id <id>` rather than starting a second paid search.

Use [the similar-search filter list](search-filters.md#similar-filters)
for follower, region, language and performance ranges. `--dedup-days` defaults
to 3 and can be set to `0` to disable this history filter.

Present results the same way as `search` results.

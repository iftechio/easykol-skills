# EasyKOL External API Reference

The production API host is `https://app.easykol.com`. All examples require the
account's API key and bound email. Paths without a version prefix below use
`/external/v1`.

## Core creator workflow

Clients can opt into the [eight tools](../skills/easykol/references/core-tools.md) with `/mcp/core` (the `/mcp?profile=core` query alias is also accepted). Check `tools/list` before use. Call `account` with `{"action":"describe","tool":"discover_creators","operation":"explore"}` to get the exact fields. The plugin and `creator-` CLI commands select this profile. The full MCP catalog is documented below.

The HTTP paths in the following table are relative to `/external/v2/intelligent-search`. They use personal authentication and return the usual `data` envelope. Use the same JSON as the corresponding core action, excluding `action` and `budgetId`. Do not send credentials in the query string.

| HTTP request | Core action | Result |
|---|---|---|
| `POST /explore` | `discover_creators.explore` | Free, up to eight keyword or tag directions, contact and 30-day activity counts, pairwise overlap and quotes |
| `POST /briefs` | `account.request_budget` | Free, immutable plan, `budgetId` and owner-only `approvalUrl` |
| `GET /briefs/{budgetId}` | `account.budget` | Approval state, reservation, spent and remaining points |
| `POST /run` | `discover_creators.search` | One potentially paid batch. Set `X-EasyKOL-Budget-Id` and send only `queryIndex` and `searchMode` |
| `GET /{taskId}/verified` | `discover_creators.page` | Free, optional `offset`, `limit` (1–40) and `waitMs` (0–20000) |
| `GET /projects/{projectId}/history` | `manage_project.history` | Free, owned task history with `offset` and `limit` |

Search plans freeze the text, platform, allowlisted modes, directions, structured hard filters, target, optional owned project and shared credit ceiling. An owner must sign in and approve within 15 minutes. No API key or MCP action grants approval. Paid calls require the same workspace. Use `POST /external/v1/budgets/{budgetId}/close` to close. Changing scope or increasing the ceiling needs a new approval. Other API integrations retain their existing controls.

Only a completed task with saved evidence contributes verified counts. A page may include failed rows and rows with missing evidence. Read `status`, `failed` and `missing` per creator. The observed inventory and the paid delivery can differ. Business suitability, content fit and pricing require separate review.

## Hosted Remote MCP Server (OAuth 2.1)

Connect Streamable HTTP MCP clients directly to `https://app.easykol.com/mcp`
(103 tools with behavior `annotations`, 4 zero-credit MCP `resources`, JSON-RPC 2.0
batch support, covering `list_workspaces`, quota/budget, 8-platform social data,
V2 discovery, X/Reddit search, competitor research, viral outlier posts, batch Lite
Audience triage, video comment mining, exclusion blocklists, UTM short links, brand
monitoring, TikTok Shop hot catalogs, audience/fake-follower audits, favorites/custom
exports, and full mailbox workflows). Supports RFC 9728 /
RFC 8414 / RFC 7591 / RFC 7009 OAuth 2.1 (`/.well-known/oauth-protected-resource`,
`/.well-known/oauth-authorization-server`, `/oauth/register`, `/oauth/authorize`,
`/oauth/token`, `/oauth/revoke`) with PKCE `S256` and refresh rotation, or API Key headers.

See [Hosted Remote MCP Server](../skills/easykol/references/mcp-server.md).

## Batch Lite Audience, Comment Mining, Blocklists, Short Links, Brand Monitoring & TikTok Shop API

| Method and full path | Purpose | Billing |
|---|---|---|
| `POST /external/v1/lite-audience/preview` | Preview & quote up to 100 mixed YT/TT/IG profiles (`lite-audience-preview`). | Free |
| `POST /external/v1/lite-audience/batches` | Submit batch Lite Audience triage (`tier1_western` / `latam` / `sea` / `global`, `lite-audience-submit`). | 0.1 AI credit / uncached creator |
| `GET /external/v1/lite-audience/batches` & `GET /batches/:batchId` & `GET /batches/:batchId/export` | List, poll, or export XLSX for Lite Audience batches (`lite-audience-list`, `lite-audience-get`, `lite-audience-export`). | Free |
| `POST /external/v1/video-comments/pre-check` & `POST /tasks` | Pre-check or submit idempotent video comment scraping + AI pain-point/sentiment analysis (`video-comments-precheck`, `video-comments-submit`). | 1.0 fetch (waived on snapshot reuse) + 1.0 insight |
| `GET /external/v1/video-comments/tasks/:taskId` & `GET /latest` & `GET /tasks/:taskId/export` | Poll comment insight task, read latest completed insight, or export comments XLSX (`video-comments-get`, `video-comments-latest`, `video-comments-export`). | Free |
| `GET /external/v1/video-comments/tiktok-country` & `POST /tiktok-country/unlock` | Read or unlock TikTok commenter country distribution in batches of 100 (`tiktok-comment-country`, `tiktok-comment-country-unlock`). | Read free; unlock 1.0 credit / 100 commenters |
| `GET /external/v1/exclude-list/stats`, `POST /preview`, `POST /tasks`, `GET /tasks/:taskId`, `DELETE /clear` | Inspect, preview, upload (up to 1,000 URLs), poll, or clear account/team creator exclusion blocklist (`exclude-list-*`). | Free for local/inventory URLs |
| `GET/POST /external/v1/short-links`, `PATCH/DELETE /short-links/:id`, `GET /short-links/:id/stats` | Manage UTM campaign conversion tracking short links and 30-day UV/PV click trends (`short-link*`). | Free |
| `GET /external/v1/brand-monitoring/projects`, `GET /projects/:id/report`, `GET /projects/:id/mentions/export` | List owned brand monitoring projects, read daily mention reports (up to 31 days), or export CSV/XLSX (`brand-monitor*`). | Free |
| `GET /external/v1/tiktok-shop/hot-videos` & `GET /hot-products` | List trending TikTok Shop commerce videos and 28-day GMV/sales products (`tiktok-shop-hot-*`). | Free |

## X (Twitter) & Reddit Smart Search API

| Method and full path | Purpose | Billing |
|---|---|---|
| `GET /external/v1/x-search/pricing` | Query live AI credit pricing and remaining free-trial allowance (`x-search-pricing`). | Free |
| `POST /external/v1/x-search/search` | Run semantic Smart or Keyword X/Reddit search with canonical filters (`accountCountries`, `languages`, `minFollowers`, `maxFollowers`, `minViews`, `maxViews`, `viewMetric`, `hasEmail`, `verifiedOnly`, `publicOnly`, `days`, `limit`) and idempotent `requestId` (`x-search`). | Quoted AI credits |
| `POST /external/v1/x-search/search/result` | Read a saved search result by original `requestId` (`x-search-result`). | Free |
| `POST /external/v1/x-search/reddit/page` | Load an additional page (`pageNumber >= 2`) from `redditPage.searchId` (`x-search-reddit-page`). | 1.0 AI credit (replays free) |
| `POST /external/v1/x-search/reddit/export` | Export all matching creators of a saved Reddit search as CSV (`x-search-reddit-export`). | 1.0 AI credit (replays free) |
| `GET /external/v1/x-search/history` & `GET /external/v1/x-search/history/:requestId` | List recent searches or read one saved search detail (`x-search-history`). | Free |
| `POST /external/v1/x-search/project-status` | Check project favorite status for creators from authorized X searches (`x-search-project-status`). | Free |
| `POST /external/v1/x-search/project-favorite` | Save or update X creators in an owned EasyKOL favorites project (`x-search-favorite`). | Free |

See [X (Twitter) and Reddit Creator Search API](../skills/easykol/references/x-search.md).

## Mailbox, Drafts, Attachments, Bulk Batches & Stages API

Extends `/external/v1/email/*` with synced inbox reads/stats/sync/threads
(`GET /inbox/messages`, `GET /inbox/messages/:messageId`, `GET /inbox/stats`,
`POST /inbox/sync`, `GET /inbox/threads`, `GET /inbox/threads/detail`), saved
drafts with optimistic locking (`GET/POST /drafts`, `GET/DELETE /drafts/:id`),
base64 R2 attachments (`POST /attachments`, `GET/DELETE /attachments/:id`),
idempotent bulk batches (`POST /batches`, `GET /batches/:requestId`,
`GET /batches/stat`, `GET /batches/status-stats`), plan listing/cancellation
(`POST /plans/list`, `POST /plans/:planId/cancel`, `POST /plans/cancel-many`),
and outreach conversation stages (`GET/POST /stages`, `PATCH/DELETE /stages/:id`,
`PUT /conversations/stage`). Also adds `GET /external/v1/favorites/export-columns`
and custom `columns` on `POST /external/v1/favorites/:projectId/exports`.

See [Email API reference](../skills/easykol/references/email.md) and
[Creator workflows](../skills/easykol/references/creator-workflows.md).

## 8-platform 0-credit Social Data API

Query live public basic profiles, bio contacts/links, and bounded recent works
at **0 AI credits** across 8 platforms (**YouTube, Instagram, TikTok, X/Twitter,
Threads, Reddit, Facebook, LinkedIn**). Subject to per-account QPS, QPM, and
daily caps; requires a valid API key and bound email, with no `budget-start`
needed.

| Method and full path | Purpose | Billing |
|---|---|---|
| `GET /external/v1/data/limits` | Return active account QPS/QPM/daily caps and the enabled 26-route whitelist (`social-data-limits`). | Free (0 AI credits) |
| `POST /external/v1/data/{platform}/{action}` | Read public basic profiles, bio contacts, or bounded recent works across YouTube (5), Instagram (3), TikTok (4), X (`x/user`, `x/tweets`), Threads (3), Reddit (3), Facebook (3), and LinkedIn (3) (`social-data --endpoint <path>`). | Free (0 AI credits) |

See [8-platform 0-credit Social Data API](../skills/easykol/references/social-data.md).

## Competitor research (按竞品)

Reverse-search TikTok, Instagram, and/or YouTube works mentioning or collaborating
with a competitor brand or product, returning original posts, disclosure categories
(`disclosed`, `signal`, `mention`), commercial relationship labels, evidence quotes,
creator summaries, and a clickable native web report link (`webUrl`).

Uses the same pricing as the web app: `quick` = **10 AI credits**, `standard` = **20 AI credits**,
`deep` = **30 AI credits** per new run (charged upfront, no auto-refund on failure).
All planning, listing, status, report/items/creators reads, contact lookups, and project shortlisting
endpoints are **free (0 AI credits)**.

| Method and full path | Purpose | Billing |
|---|---|---|
| `POST /external/v1/competitor-research/plans` | Generate structured keywords, hashtags, official accounts, per-platform sources, price quote (`charge.quoted`) and `suggestedDateRange` from a brand, website/App Store/social URL, or brief. | Free |
| `POST /external/v1/competitor-research/runs` | Submit an asynchronous run (`requestId`, `plan`, `fromDate`, `toDate`). Idempotent by `requestId`; identical retries return `replayed: true` with no second charge. | 10 / 20 / 30 AI credits (`quick` / `standard` / `deep`) |
| `GET /external/v1/competitor-research/runs` | Paginated list of owned runs (`page`, `pageSize` 1–100) with `webUrl`. | Free |
| `GET /external/v1/competitor-research/runs/by-request/:requestId` | Recover a run receipt (`id`, `submission?`, `webUrl`) by client `requestId`. | Free |
| `GET /external/v1/competitor-research/runs/:id` | Read full report (`items`, `creators`, `summary`, `progress`, `coverage`, `peopleCoverage`, `failures`, `charge`, `webUrl`). Pass `?summaryOnly=true` for lightweight polling without `items`/`creators`. | Free |
| `GET /external/v1/competitor-research/runs/:id/items` | Paginated matched works (`platform`, `category`, `relationship`, `creatorId`, `sortBy=default\|views\|likes\|comments\|publishedAt`, `offset`, `limit` 1–200). | Free |
| `GET /external/v1/competitor-research/runs/:id/creators` | Paginated matched creators with `matchSummary` (`platform`, `category`, `sortBy=default\|followers\|posts\|disclosed\|views`, `offset`, `limit` 1–200). | Free |
| `POST /external/v1/competitor-research/runs/:id/contacts` | Resolve verified public channels (WhatsApp, LINE, reviewed contact forms) and membership-gated emails (`includeEmails`) for 1–500 creators in the report. | Free |
| `POST /external/v1/competitor-research/runs/:id/shortlist` | Add 1–100 verified report creators to an owned EasyKOL `projectId`. | Free |

See [competitor research workflow](../skills/easykol/references/competitor-research.md).

## Crawler hub

The website crawler hub has separate API-key routes in compatible releases.
Use `POST /external/v1/source-discovery/quote` and `POST /external/v1/source-discovery/tasks`
for a native platform source, or the same suffixes under `/external/v1/full-discovery`
for background keyword and hashtag tasks. Both expose authenticated
`GET /tasks/:taskId` and `GET /tasks/:taskId/results` under their respective
prefixes. Full discovery also provides `GET /tasks` for the caller's task list.
When a full task is waiting for payment, `POST /tasks/:taskId/settle` under the
full discovery prefix settles that existing task with the website's pricing.
For a TikTok or Instagram hashtag, `GET /external/v1/source-discovery/hashtag/:rootTaskId`
reads available related tags and per-step pricing. Under that root, `POST /batches`
submits one selection or continuation with a stable `batchId` and an optional
`maxTaskPoints`. `GET /batches/:batchId` reads the batch and its child task IDs.
`GET /tasks/:taskId/results` reads a root or child's stored results by page.
`POST /tasks/:taskId/retry` retries the original failed child under its website
billing rules.
See [methods, parameters, pagination and prices](../skills/easykol/references/crawlers.md).

## V2 intelligent search

Use `POST /external/v2/intelligent-search/parse` to prepare a request and receive
its quote for free. Submit the prepared `parameters` plus an `idempotencyKey`
to `POST /external/v2/intelligent-search`. Save the returned task ID and key.

- To attach the task to an owned project, add `projectId` (1–128 characters)
  to the creation request only. Omit it from the free parse request. Check
  `supportsProjectRounds=true` on the preview before sending a bound round. The CLI
  equivalent is `search-v2 --project-id <id>`. Check `effectiveParameters.projectId`
  and keep the ID on task reads, continuations and exports. Use a new idempotency
  key when switching projects. Beta visual screening can mark new
  creators LIKE or DISLIKE in the project. Confirm permission for these ratings
  before setting `useVisualScreening`.
- Pass the same optional `searchRoundId` to preparation and submission across queries
  for one brief. Use a unique 8–128 character ID beginning with a letter or digit.
  Letters, numbers, dots, underscores and hyphens are allowed. Each new query needs
  its own idempotency key. The API excludes visible results of earlier completed
  tasks for the same user, project and round, including when filters or modes change.
  `/next` inherits the round. Wait for completion before another submission.
  If another task is still running, the API responds with 409 and its ID.
  Requests without a round retain the original per-search scope.
- `searchMode` accepts `fast`, `standard`, `beta`, `tag` or `keyword` on a
  compatible deployment. The platform is required. Fast, standard and beta
  require `sentence`. Tag requires `canonicalTags` and keyword requires `keywords`.
- For tag and keyword, `searchDataMode` is `historical` by default and can be
  `realtime`. These modes use the supplied lists without AI rewriting.
- The default `batchCount` is 1. Fast, standard, tag and keyword allow up to 10.
  Beta allows up to 20 on compatible deployments. Earlier deployments may limit
  beta to one batch or reject the new modes. Read `quote.targetResults` and
  `quote.reserved` for the actual target and charge reservation.
- Use `avgMin` / `avgMax` for TikTok/YouTube average views or Instagram average
  likes. For Instagram, `viewMin` / `viewMax` are the separate views range.
  Choose one Instagram range per request. `useMedianPlayCount` selects median
  views for TikTok and YouTube `avgMin` / `avgMax` or Instagram `viewMin` /
  `viewMax`. It uses the 2x price. Keep it off for Instagram likes.
  For creator ethnicity / skin-color filtering, pass
  `skinColor` as an array of code keys from `asian`, `black`, `latino`, `indian`,
  `white`, `middleEast` (not inferred from `sentence`; uses the 2x advanced-filter
  price).
- See the [full content key tables](../skills/easykol/references/search-filters.md#content-filter-keys)
  for `mainCategory`, `subCategory`, `tone` (one key or an array), `toneExclude`,
  `formatTags` and `sceneTags` (arrays). These content options alone use the base price.
  See [search filters](../skills/easykol/references/search-filters.md) for language,
  activity (`lastPublishedDays` from 1 to 3650) and contact filters.
- Read `GET /external/v2/intelligent-search/{taskId}` for status, effective
  filters, saved result pages and settlement. Reads are free. Follow `nextOffset`
  to read more stored rows. To continue a completed task, `POST` to the same path
  with `/next` appended and a new request's `idempotencyKey`. The task keeps its
  source mode and filters. A continuation may explicitly change the batch count.
  Use the original key for recovery from an uncertain submission.
- To recover a task after losing the submission response, use the free
  `POST /external/v2/intelligent-search/recover`. Send `request` containing the
  exact original creation or continuation body, including its `idempotencyKey`.
  For a continuation, also send `sourceTaskId` alongside `request` with the ID
  from the original `/next` path. A match returns the normal V2 task response,
  even when the budget is exhausted. If the original charge was recorded but
  the queued job is missing, the server can resume that task under its original
  ID. Recovery never creates a new search or charges again. A 409 means the
  original request or charge could not be verified.
  Only a missing task (404) allows a budget-checked retry with the original
  body and key. Code 3952 means the budget is missing or expired.
- Sending an empty array for `tone`, `formatTags` or `sceneTags` prevents the
  parser from inferring that field. Omitting it allows inference.
- Each creator row in `data` includes `reason` (empty if unavailable) and
  `evidence` (null if unavailable). Evidence can include `matches` with a type
  and optional field, value and detail, a `recommendation` and `retrieval` match
  counts or flags. Preserve `screening` separately. See the [result contract](../skills/easykol/references/search-modes.md#result-contract).
- Provide the original project ID and task ID for an owned website search. To
  export Excel for free, read `GET /external/v2/intelligent-search/{taskId}/export`
  or use the helper's `search-export --task-id <id> --output <path>`. Creator
  emails are omitted unless requested with `--include-emails`. See the
  [result and export flags](../skills/easykol/references/search-filters.md#result-and-export-filters).

See [V2 search](../skills/easykol/references/search-modes.md) and
[deployment errors](../skills/easykol/references/error-codes.md) for the task
contract and how to handle an unsupported field or missing route.

## V1 project reads

Use a personal API key. All three reads are free.

| Method | Scope and response |
|---|---|
| `GET /external/v1/favorites` | `scope=own` by default. Use `limit` (1–100, default 20) and `cursor` to page through `items`. Keep the same scope with `nextCursor`. |
| `GET /external/v1/favorites/{projectId}` | Owned project by default. For this read and the list, active team administrators can use `scope=workspace` for currently shared summaries. Check `scope` on the response. |
| `GET /external/v1/favorites/{projectId}/status` | Owners only. Returns `project`, `favoriteCount` and up to ten `recentSearches` with `id`, `status`, `createdAt` and `updatedAt`. |

See [project commands](../skills/easykol/references/creator-workflows.md#project-favorites-and-excel).

## V1 profile, video and tracking

### Creator profile

`GET /external/v1/kol?url=<encoded-profile-url>` resolves a creator profile URL
on `TIKTOK`, `YOUTUBE`, `INSTAGRAM`, or `TWITTER` and returns standardized
profile fields, contact email when available, recent post medians, and stored
summary tags. Route rate limit is `100` requests per minute.
See [`GET /external/v1/kol` error codes](../skills/easykol/references/error-codes.md#get-externalv1kol-error-codes)
for the complete HTTP and business `statusCode` list.

### Video / post data

`GET /video?url=<encoded-video-or-post-url>` returns a unified video object.
The API charges 0.1 AI credits per 5 successful queries, or 1 AI credit per 50.
The web app's video refresh and AI content analysis use their own rates.
`shareCount` contains the platform's share count when available. For Instagram,
this is the paper-plane share metric. `repostCount` contains Instagram's distinct
double-arrow Repost metric when available. TikTok generally
provides `shareCount`; the current YouTube details contract provides neither
metric. For either field, `null` means unavailable from the upstream response,
not zero.

### AI video content analysis

`POST /ai-video-analysis` creates an asynchronous content analysis for a TikTok
or Instagram video up to 20 minutes. Send a client-generated UUID v4
`taskId`, the video `url`, a `prompt` of 1–2000 characters, and optionally a
language tag `language` (default `en`). The response includes `taskId`,
`status` and `pricePoints`.

Each new accepted task costs **0.5 AI credits**, using the browser extension's
video analysis rate. Resubmitting the same ID and inputs adds no charge. After
an uncertain submission, read the original ID before resubmitting with that ID.

`GET /ai-video-analysis/:taskId` is free and requires the account that submitted
the task through this API. A completed task returns `result.response` and `result.processedAt`.

---

## Existing tracked videos and posts

Both endpoints require the account email and a personal API key, which you can get or regenerate on the EasyKOL Skill setup page. The list follows the web placement visibility. Trend history is limited to the account's own placements, as on the web. Reads cost **0 AI credits**, including when the balance is zero.

- `GET /tracking/videos` lists stored placement metrics, including views, likes, comments, favorites and shares. Optional query parameters are `page` (starts at 1), `pageSize` (default 20, maximum 100), `platform` (platform code), `bloggerName`, `tagName` (full name of a visible placement tag), `startDate` and `endDate` (inclusive UTC publication dates in `YYYY-MM-DD` format). The response contains `data`, `total`, `page`, `pageSize` and `totalPages`. Each row has a tracking record `id` and indicates whether trend tracking was configured. `updatedAt` is the record update time.
- `GET /tracking/video-trends?publicationIds=<id1,id2>` takes up to 20 tracking record IDs from the list. It returns saved snapshots with `capturedAt` and metric counts. An empty `points` array means there are no stored snapshots for the current strategy. Inaccessible or missing records are omitted.

Unknown metric values are `null`. These queries read stored data without refreshing a post or creating a tracking task.

## Creator inventory lookups

The full paths below use the same authentication headers as the other API operations.

| Method and full path | Input | Billing |
|---|---|---|
| `POST /external/v1/creators/recent-posts` | JSON body with one YouTube, TikTok, or Instagram profile `url` and optional `limit` | 0.1 AI credits per successful query. Failed queries do not charge. |
| `POST /external/v1/creators/by-email` | JSON body with one complete `email` and optional `limit` | 0.1 AI credits per returned creator. Zero matches are free. |

Both limits are integers from 1 to 60 and default to 20. Both responses include
`truncated`, which indicates that more matching inventory rows exist beyond the limit.
Both include a `billing` object with `unit` (`AI_CREDIT`), `basis`
(`per_query` or `per_creator`), `ratePoints`, `maxPoints`, and the server's
actual `chargedPoints`. The default email lookup has a cap of 2 points.

Recent posts returns `platform`, `profileUrl`, `profileUpdatedAt`, and `items`.
Each item includes `id`, `type`, `url`, `text`, `publishedAt`, `viewCount`,
`likeCount` and `commentCount`. Missing values are `null`, and known publication
dates are ordered newest first. A profile missing from the inventory returns 404.
An existing profile with no stored posts returns an empty array and still counts
as a successful query. This endpoint reads the saved profile snapshot. A timeout
or connection loss can leave the charge outcome uncertain. Do not retry
automatically.

Email lookup trims the address and matches it case-insensitively against current
stored contact emails. Each entry in `creators` includes `id`, `platform`,
`username`, `nickname`, `profileUrl`, and `followerCount`. Missing fields are
`null`. The matched address and contact-source records are omitted from the
response. After a timeout or connection loss, check the outcome before choosing
whether to make another paid request.

## Authentication

Every request requires two headers:

```
ek-api-key: <your-api-key>
ek-api-email: you@example.com
```

Generate your API Key at [app.easykol.com/settings/quotaQuery](https://app.easykol.com/settings/quotaQuery).  
`ek-api-email` must match the email address bound to the key.

---

## Response Format

Successful JSON responses generally use HTTP `200` and business code `1000`.
Check the HTTP status first, then use the JSON business code for details.
V2 search export returns HTTP `200` with an XLSX workbook. External email
template creation uses HTTP `201` with `1000`. An asynchronous task can fail
while its status endpoint returns HTTP `200`. Read `data.status` to track it.

**Success**
```json
{
  "statusCode": 1000,
  "error": null,
  "message": "Request was successful",
  "data": {}
}
```

**Failure**
```json
{
  "statusCode": 1450,
  "error": "VALIDATION_ERROR",
  "message": "Request validation failed",
  "data": null
}
```

| HTTP | Common business code | Meaning |
| --- | --- | --- |
| 200 | `1000` for JSON | Request succeeded. |
| 201 | `1000` | External email template created. |
| 400 | `1400`, `1450` | Invalid input or request validation failed. |
| 401 | `1401` | Authentication failed. |
| 403 | `1403` or an account/credit-specific code | Access, account or quota prevented the request. |
| 404 | `1404` or a resource-specific code such as `3401` | The resource is missing or inaccessible. |
| 409 | `1409` | The request conflicts with an existing submission or task state. |
| 429 | `1429` or `1500` in a generic rate-limit response | Rate limited. Follow `Retry-After` when present. |
| 500 | `1500` for a generic failure | The service could not complete the request. |
| 503 | `1503` when returned by the application | Temporarily unavailable. |
| 502, 504 | May be absent | Gateway failure. |

See the [shared status and recovery reference](../skills/easykol/references/error-codes.md#external-api-response-status-codes)
for retry guidance and endpoint details.

---

## GET /quota

Returns the current account's quota usage. Use this before running searches to confirm you have sufficient credits.

**Quota cost:** free  
**Rate limit:** 120 req/min

**Request:** no body

**Response `data`:**
```json
{
  "total": 10000,
  "used": 1234,
  "remaining": 8766,
  "dailyUsed": 50,
  "dailyLimit": 10000
}
```

| Field | Type | Description |
|-------|------|-------------|
| total | number | Total quota on the account |
| used | number | Cumulative quota consumed |
| remaining | number | Available quota (= total − used, minimum 0) |
| dailyUsed | number | Quota consumed today |
| dailyLimit | number | Daily cap |

**Example:**
```bash
curl https://app.easykol.com/external/v1/quota \
  -H "ek-api-key: ek_xxx" \
  -H "ek-api-email: you@example.com"
```

---

## POST /intelligent-search/parse

Parses a natural-language description into canonical tags and keywords, with per-tag/keyword creator counts and an estimated total.

> **Note:** `/intelligent-search` runs this step automatically. Call `/parse` directly only when you need to inspect or override the intermediate tags/keywords.

**Quota cost:** free  
**Rate limit:** 30 req/min

**Request body:**
```json
{
  "sentence": "skincare creators on Instagram in the US with 100k+ followers",
  "platform": "INSTAGRAM",
  "regions": ["US"],
  "languages": ["en"],
  "minSubscribers": 100000,
  "maxSubscribers": 1000000,
  "avgMin": 1000,
  "avgMax": 50000
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| sentence | string | ✅ | Natural-language description, 1–500 chars |
| platform | string | ✅ | `TIKTOK` / `YOUTUBE` / `INSTAGRAM` |
| regions | string[] | — | ISO Alpha-2 country codes, e.g. `["US","GB"]` |
| languages | string[] | — | BCP-47 language codes, e.g. `["en","zh"]` |
| minSubscribers | number | — | Minimum follower count |
| maxSubscribers | number | — | Maximum follower count |
| avgMin | number | — | Min avg views (TikTok/YouTube) or avg likes (Instagram) |
| avgMax | number | — | Max avg views (TikTok/YouTube) or avg likes (Instagram) |

**Response `data`:**
```json
{
  "canonicalTags": [
    { "name": "Skincare", "count": 3010 },
    { "name": "Beauty Influencer", "count": 3292 }
  ],
  "keywords": [
    { "name": "skincare routine", "count": 420, "source": "ai" },
    { "name": "skincare", "count": 890, "source": "verbatim" }
  ],
  "estimatedTotal": 1000
}
```

| Field | Description |
|-------|-------------|
| canonicalTags[].name | Tag name — pass directly to `/intelligent-search` as `canonicalTags` |
| canonicalTags[].count | Creator count for this tag under current filters |
| keywords[].name | Keyword — pass directly to `/intelligent-search` as `keywords` |
| keywords[].count | Creator count for this keyword under current filters |
| keywords[].source | `verbatim` = extracted from sentence; `ai` = AI-expanded |
| estimatedTotal | Estimated total creators matching all tags + keywords + filters |

---

## POST /intelligent-search/more-words

Suggests additional keywords based on the original description, excluding ones already shown.

> **Note:** `/intelligent-search` triggers this automatically when results fall short of `limit`. Call it directly only for debugging or custom keyword expansion.

**Quota cost:** free  
**Rate limit:** 30 req/min

**Request body:**
```json
{
  "sentence": "skincare creators on Instagram",
  "platform": "INSTAGRAM",
  "exclude": ["skincare routine", "skincare"],
  "regions": ["US"],
  "languages": ["en"],
  "minSubscribers": 100000
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| sentence | string | ✅ | Original search description |
| platform | string | ✅ | `TIKTOK` / `YOUTUBE` / `INSTAGRAM` |
| exclude | string[] | ✅ | Keywords already shown — pass `[]` if none |
| regions | string[] | — | Same as `/parse` |
| languages | string[] | — | Same as `/parse` |
| minSubscribers | number | — | Same as `/parse` |
| maxSubscribers | number | — | Same as `/parse` |
| avgMin | number | — | Same as `/parse` |
| avgMax | number | — | Same as `/parse` |

**Response `data`:**
```json
{
  "keywords": [
    { "name": "anti-aging", "count": 215 },
    { "name": "glass skin", "count": 88 }
  ]
}
```

---

## POST /intelligent-search

Executes the KOL search and returns a list of matching creators.

**Quota cost:** N credits for N creators returned; 0 results = no charge  
**Rate limit:** 10 req/min

**Request body:**
```json
{
  "sentence": "skincare creators on Instagram",
  "platform": "INSTAGRAM",
  "regions": ["US", "GB"],
  "minSubscribers": 100000,
  "avgMin": 1000,
  "limit": 20,
  "languages": ["en"],
  "maxSubscribers": 1000000,
  "avgMax": 50000,
  "hasContactInfo": true,
  "gender": "female",
  "dedupDays": 3
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| sentence | string | ✅ | Natural-language description, 1–500 chars |
| platform | string | ✅ | `TIKTOK` / `YOUTUBE` / `INSTAGRAM` |
| regions | string[] | ✅ | ISO Alpha-2 country codes, at least one required, e.g. `["US","GB"]` |
| minSubscribers | number | ✅ | Minimum follower count |
| avgMin | number | ✅ | Min avg views (TikTok/YouTube) or avg likes (Instagram) |
| limit | integer | — | Number of results, 1–50, default 20 |
| canonicalTags | string[] | — | Tag names from `/parse` response — improves precision |
| keywords | string[] | — | Keywords from `/parse` or `/more-words` — improves precision |
| languages | string[] | — | BCP-47 language codes |
| maxSubscribers | number | — | Maximum follower count |
| avgMax | number | — | Max avg views (TikTok/YouTube) or avg likes (Instagram) |
| hasContactInfo | boolean | — | `true` = only return creators with a stored contact record |
| gender | string | — | `male` / `female` |
| dedupDays | integer | — | Dedup window 0–30 days: exclude creators this API key returned in the past N days. `0` = no dedup. Default `3` |

**Response `data`:**
```json
{
  "total": 20,
  "data": [
    {
      "nickname": "Jane Smith",
      "username": "janesmith",
      "profileUrl": "https://example.com/creator-profile",
      "followerCount": 520000,
      "averagePlayCount": null,
      "averageLikeCount": 8400,
      "region": "US",
      "language": "en",
      "email": "jane@example.com",
      "relevanceScore": 0.87,
      "reason": "Matched tag: Skincare"
    }
  ]
}
```

| Field | Description |
|-------|-------------|
| total | Number of creators returned in this response |
| data[].nickname | Display name |
| data[].username | Platform handle |
| data[].profileUrl | Profile page URL |
| data[].followerCount | Follower / subscriber count, may be null |
| data[].averagePlayCount | Avg views per video — TikTok/YouTube only, null for Instagram |
| data[].averageLikeCount | Avg likes per post — Instagram only, null for TikTok/YouTube |
| data[].region | Creator's region, may be null |
| data[].language | Primary language, may be null |
| data[].email | Contact email, may be empty string |
| data[].relevanceScore | Relevance score 0–1 |
| data[].reason | Human-readable match reason |

---

## Legacy V1 synchronous search workflow

```
1. GET  /quota                 check you have enough credits
2. POST /intelligent-search    describe what you want → get creators back  (costs N)
```

`/intelligent-search` handles everything automatically:

1. Parses your sentence into canonical tags and keywords
2. Uses an LLM to select all tags/keywords that are relevant to your intent
3. Executes the search (ES + semantic vector)
4. If the result count is below `limit`, automatically calls for more keywords and runs a supplement round to fill up the remaining slots
5. Returns the final merged list

You do **not** need to call `/parse` or `/more-words` manually. Those endpoints are available for debugging or advanced use cases where you want to inspect or override the intermediate steps.

### Advanced: override tags/keywords

If you pass `canonicalTags` or `keywords` directly, the automatic selection is skipped for that field and your values are used as-is. This lets you lock in specific tags after inspecting `/parse` output.

```json
{
  "sentence": "skincare creators in the US",
  "platform": "INSTAGRAM",
  "limit": 20,
  "canonicalTags": ["Skincare", "Beauty Influencer"],
  "keywords": ["glass skin", "anti-aging"]
}
```

---

## POST /web-search

This legacy external API exposes `searchType=smart` as mode 4. Its batch range
is specific to V1. For Smart Search Pro in the skill use
[V2 beta](../skills/easykol/references/pro-pagination.md). To continue a task
created in the web app, use its web result page.

Async KOL search — one endpoint, three modes: `tag` (tag-direct), `keyword`, `smart` (one-sentence semantic). Returns a `taskId`; poll `GET /web-search/{taskId}` for results. Results include refreshed follower counts and latest publication dates when available.

**Quota cost:** charged on submit as `base × batchCount`, refunded by actual result count on completion — **0 results = no charge**. TikTok/YouTube = 1 task point per batch, Instagram = 2.
**Rate limit:** 10 req/min

**Request body:**
```json
{
  "searchType": "smart",
  "platform": "YOUTUBE",
  "sentence": "US fitness YouTubers",
  "regions": ["US"],
  "languages": ["en"],
  "minSubscribers": 10000
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| searchType | string | ✅ | `tag` / `keyword` / `smart` |
| platform | string | ✅ | `TIKTOK` / `YOUTUBE` / `INSTAGRAM` |
| canonicalTags | string[] | tag | Required when `searchType=tag`. Tag names from `/intelligent-search/parse` |
| keywords | string[] | keyword | Required when `searchType=keyword`. AND-combined |
| sentence | string | smart | Required when `searchType=smart`. 1–500 chars |
| useVisualScreening | boolean | — | `smart` only: enable AI visual screening (more accurate, slower/costlier). Default `false` |
| regions | string[] | — | ISO Alpha-2 country codes |
| languages | string[] | — | BCP-47 language codes |
| minSubscribers / maxSubscribers | number | — | Follower range |
| avgMin / avgMax | number | — | Avg views (TikTok/YouTube) or avg likes (Instagram) |
| hasContactInfo | boolean | — | Only creators with a stored contact record |
| gender | string | — | `male` / `female` |
| lastPublishedDays | number | — | Only creators who posted within N days |
| batchCount | integer | — | 1–10; more = more results & more cost. Default 1 |

**Response `data`:** `{ "taskId": "cmweb...", "status": "PROCESSING" }`

> The same API key never returns creators it already returned before (auto-dedup, i.e. "next batch").

---

## GET /web-search/{taskId}

Poll a KOL search task. When `status=COMPLETED`, returns `total` and `data`. Polling is free.

**Quota cost:** free
**Rate limit:** 120 req/min

**Response `data` (completed):**
```json
{
  "taskId": "cmweb...",
  "status": "COMPLETED",
  "total": 1,
  "data": [
    {
      "nickname": "Fitness Creator",
      "username": "fitnesscreator",
      "profileUrl": "https://example.com/creator-profile",
      "followerCount": 250000,
      "averagePlayCount": 52000,
      "averageLikeCount": null,
      "region": "US",
      "language": "en",
      "email": "hello@example.com",
      "relevanceScore": 0.91,
      "reason": "Channel closely matches fitness training"
    }
  ]
}
```

| Field | Description |
|-------|-------------|
| status | `PENDING` / `PROCESSING` / `COMPLETED` / `FAILED` |
| total | Number of creators (when completed) |
| data[] | Same creator shape as `/intelligent-search` |

---

## Error Handling

Use the [response status table](../skills/easykol/references/error-codes.md#external-api-response-status-codes)
for authentication, quota, conflicts, rate limits and service failures. For
`GET /external/v1/kol`, see its [endpoint status table](../skills/easykol/references/error-codes.md#get-externalv1kol-error-codes).
Read a failed write's original task or receipt before retrying. Use the same key
and input for operations that support exact replay. Share an optional `traceId`
and the status codes with support. Redact credentials and private payloads.

---

## Rate Limits

| Endpoint | Limit |
|----------|-------|
| `POST /intelligent-search` | 10 req/min |
| `POST /intelligent-search/parse` | 30 req/min |
| `POST /intelligent-search/more-words` | 30 req/min |
| `POST /web-search` | 10 req/min |
| `GET /web-search/{taskId}` | 120 req/min |
| `GET /quota` | 120 req/min |

Exceeding the limit returns HTTP 429. Implement exponential backoff on the client side.

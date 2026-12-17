# Competitor Research (按竞品找达人)

See [API response status codes](error-codes.md#external-api-response-status-codes) for HTTP and business outcomes.

Use **Competitor Research** (`competitor-research-*`) when the user wants the EasyKOL web app's **按竞品** (competitor reverse-lookup) report: reverse-searching **TikTok**, **Instagram**, and/or **YouTube** by a competitor brand, product name, official website/App Store link, or brief to return original matched works (`items`), creators (`creators`), disclosure classifications (`disclosed`, `signal`, `mention`), commercial evidence quotes, and a clickable web report link (`webUrl`).

> **Do not confuse with `source-discovery --method instagram_tagged`.**
> - `source-discovery --method instagram_tagged` only collects Instagram accounts tagged on a single brand handle without returning original posts or cross-platform disclosure classification.
> - `competitor-research-*` runs the full cross-platform web **按竞品** pipeline across TikTok, Instagram, and YouTube, returning original post URLs, disclosure badges (`disclosed` = 公开合作, `signal` = 合作迹象, `mention` = 普通提及), commercial relationship tags (`paid`, `affiliate`, `gifted`, `partnership`, `unconfirmed`), evidence excerpts, creator breakdowns, and the native EasyKOL web report link.

## Pricing & Billing (Same as Web)

| Tier (`--depth`) | AI Credits | Scope |
| --- | --- | --- |
| `quick` | **10 AI credits** | Fast competitor scan across selected platforms |
| `standard` (default) | **20 AI credits** | Balanced coverage, enrichment and disclosure analysis |
| `deep` | **30 AI credits** | Deepest multi-round recall and coverage |

- **Free (0 AI credits):** `competitor-research-plan`, `competitor-research-list`, `competitor-research-status`, `competitor-research-items`, `competitor-research-creators`, `competitor-research-report`, `competitor-research-contacts`, and `competitor-research-shortlist`.
- **Upfront charge, no auto-refund:** `competitor-research-submit` deducts 10 / 20 / 30 AI credits when accepted. Failed or partial runs retain their charge (they are never auto-refunded; retry/recovery is handled by the backend queue).
- **Idempotency:** Always pass and record a stable `--request-id` (8–100 chars, `[a-zA-Z0-9_-]+`). Re-submitting with the same `--request-id` and identical plan/date range returns the existing run without charging again.
- **Budget rule:** Always run `quota` (free), check `competitor-research-list` first to see if a recent report already exists for the same competitor, confirm the user's AI credit budget (`budget-start --points <N>`), and show the plan & price before calling `competitor-research-submit`.

## Recommended Workflow

### 1. Check existing reports first (free)

```sh
node "{baseDir}/scripts/api.cjs" competitor-research-list --page 1 --page-size 20
```

If a recent report for the same brand, platforms, and date range already exists, read its results for free instead of starting a new paid run.

### 2. Generate and review the research plan (free)

```sh
node "{baseDir}/scripts/api.cjs" competitor-research-plan \
  --url "https://www.insta360.com" \
  --platforms TIKTOK,INSTAGRAM,YOUTUBE \
  --depth standard \
  --market US \
  --output "$HOME/.easykol/competitor-plan.json"
```

You can pass `--brand`, `--url` (official site, App Store/Google Play, or official social profile), `--brief` / `--brief-file`, `--products`, `--market`, `--positioning`, and `--scope brand|product`.

The response includes:
- Extracted `brand`, `aliases`, `products`, `keywords`, `hashtags`, official `accounts`, and per-platform `platformSources`
- `charge.quoted` (10 / 20 / 30 AI credits)
- `suggestedDateRange` (default 90-day inclusive window `{ fromDate, toDate }`)

Show the proposed brand, products, keywords, hashtags, official accounts, platforms, date range, and quoted credits to the user (or let the user edit `"$HOME/.easykol/competitor-plan.json"`) before submitting.

### 3. Submit the paid run

After the user approves the budget (`budget-start --points <N>`) and plan:

```sh
node "{baseDir}/scripts/api.cjs" competitor-research-submit \
  --plan-file "$HOME/.easykol/competitor-plan.json" \
  --from-date 2026-09-18 \
  --to-date 2026-12-16 \
  --request-id "comp-insta360-20261216"
```

- Returns `{ id, requestId, status, charge, webUrl, replayed }` immediately (standard/deep runs take several minutes).
- Always save `id`, `requestId`, and `webUrl`.
- Pass `--wait --timeout 600` only if you want the CLI to poll lightweight status until completion.
- If submission times out or disconnects, **do not generate a new `--request-id`**. Run `competitor-research-status --request-id <id>` first to recover the run ID.

### 4. Poll lightweight status and progressive counts (free)

```sh
node "{baseDir}/scripts/api.cjs" competitor-research-status --run-id <run-uuid>
```

Check `status` (`queued`, `running`, `completed`, `partial`, `failed`), `progress`, `summary` (`totalItems`, `totalCreators`, `byCategory`, `byPlatform`), `recoveryNotice` (if temporarily paused/retrying under system pressure), `failures`, and `webUrl`.

While `status` is `running`, progressive preview items may already be readable via `competitor-research-items` and `competitor-research-creators`. Wait until `completed` or `partial` before delivering final totals.

### 5. Read paginated works and creators (free)

Prefer paginated reads over dumping a huge report directly into context:

```sh
# Read disclosed collaborations and commercial signals first, sorted by views
node "{baseDir}/scripts/api.cjs" competitor-research-items \
  --run-id <run-uuid> \
  --category disclosed,signal \
  --sort-by views \
  --offset 0 --limit 50

# Read creators ranked by disclosed collaborations or followers
node "{baseDir}/scripts/api.cjs" competitor-research-creators \
  --run-id <run-uuid> \
  --category disclosed,signal \
  --sort-by disclosed \
  --offset 0 --limit 50
```

Each item includes `platform`, `postId`, `creatorId`, `username`, `title`, `url` (original post URL), `publishedAt`, `views`, `likes`, `comments`, `category` (`disclosed` / `signal` / `mention`), `relationship` (`paid` / `affiliate` / `gifted` / `partnership` / `unconfirmed`), `evidence` (source + matched quote), `verifiedProducts`, `presentation`, and `coCreators`.

Each creator includes `platform`, `creatorId`, `username`, `displayName`, `profileUrl`, `followers`, `country`, `kolId`, `contentTopics`, `baseline`, and `matchSummary` (`totalPosts`, `disclosedPosts`, `signalPosts`, `mentionPosts`, `totalViews`, `maxViews`).

To save the full JSON report locally for scripting or export:

```sh
node "{baseDir}/scripts/api.cjs" competitor-research-report \
  --run-id <run-uuid> \
  --output "$HOME/.easykol/competitor-report.json"
```

### 6. Fetch verified contact channels or shortlist to a project (free)

```sh
# Fetch verified public messaging channels (WhatsApp, LINE, contact forms) and membership-gated emails (up to 500 creators)
node "{baseDir}/scripts/api.cjs" competitor-research-contacts \
  --run-id <run-uuid> \
  --creators "TIKTOK:12345,INSTAGRAM:67890" \
  --include-emails

# Add up to 100 verified report creators into an owned EasyKOL project
node "{baseDir}/scripts/api.cjs" competitor-research-shortlist \
  --run-id <run-uuid> \
  --project-id <project-id> \
  --creators "TIKTOK:12345,INSTAGRAM:67890"
```

## Delivering Results to the User

1. Always include the clickable native web report link (`webUrl`, e.g. `https://app.easykol.com/competitorResearch/<id>`) so the user can inspect thumbnails, filters, and Excel exports on EasyKOL.
2. Separate **公开合作 (`disclosed`)**, **合作迹象 (`signal`)**, and **普通提及 (`mention`)** clearly — never present a `mention` or unconfirmed `signal` as a confirmed paid sponsorship.
3. For each featured creator and post, provide the clickable `profileUrl`, original post `url`, metrics (`views`, `likes`, `comments`), and the verbatim `evidence` excerpt.
4. Report any `failures` or `partial` coverage honestly so the user knows which platform sources were incomplete.

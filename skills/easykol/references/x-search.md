# X (Twitter) and Reddit Creator Search API

See [API response status codes](error-codes.md#external-api-response-status-codes) for HTTP and business outcomes.

EasyKOL exposes X (Twitter) and Reddit creator discovery directly through
`/external/v1/x-search/*` (and MCP tools `x_search_pricing`, `search_x_creators`,
`get_x_search_history`, `save_x_creators_to_project`), reusing the same pricing,
free-trial allowance, and idempotent `requestId` contract as the signed-in
[X Smart Search page](https://app.easykol.com/x-smart-search).

## Commands (`node "{baseDir}/scripts/api.cjs"`)

| Command | Cost | Purpose |
|---|---|---|
| `x-search-pricing [--platform twitter\|reddit] [--search-mode smart\|keyword]` | Free (0 AI credits) | Check live AI credit price per search and remaining free trials |
| `x-search --query <text> [--platform twitter\|reddit] [--search-mode smart\|keyword] ...` | Quoted AI credits | Run semantic Smart or Keyword search with `--countries` (`accountCountries`), `--languages`, `--min-followers`, `--max-followers`, `--min-avg-views` / `--min-median-views` (`minViews` + `viewMetric`), `--max-views`, `--only-with-email` (`hasEmail`), `--verified-only`, `--public-only`, `--days`, `--limit`, and idempotent `--request-id` |
| `x-search-result --request-id <uuid> --query <text>` | Free (0 AI credits) | Read back a saved search result by original `requestId` |
| `x-search-reddit-page --search-id <id> --page <n> [--request-id <uuid>]` | 1.0 AI credit (replays free) | Load an additional page (`page >= 2`) from `redditPage.searchId` of a Reddit creator search |
| `x-search-reddit-export --search-id <id> [--request-id <uuid>] [--output <file.csv>]` | 1.0 AI credit (replays free) | Export all matching creators of a saved Reddit creator search as CSV (atomically writes to `--output` when provided) |
| `x-search-history [--request-id <uuid>] [--offset <n>] [--include-total]` | Free (0 AI credits) | List recent X searches or read one saved search detail |
| `x-search-project-status --request-ids <list>` | Free (0 AI credits) | Check which creators from authorized X searches are already saved in projects |
| `x-search-favorite --project-id <id> --request-ids <list> --creator-ids <list> [--attitude LIKE\|DISLIKE\|NORATE]` | Free (0 AI credits) | Save or update X search creators directly into an owned EasyKOL favorites project |

## Cross-platform X (Twitter) coverage

- **Discovery & Favorites**: Use `x-search` to discover X creators, `x-search-favorite`
  to save them into a project, and `favorites-list --project-id <id> --platform TWITTER`
  or `favorites-export` to list, share, and export them alongside YouTube, TikTok, and Instagram.
- **Live profile & tweet lookups (0 credits)**: Use `social-data --endpoint x/user`
  and `social-data --endpoint x/tweets` ([Social Data API](social-data.md)) or `kol --url https://x.com/<handle>`.
- **Email reverse lookup**: `creators-by-email` searches stored YouTube, TikTok,
  Instagram, and X (`TWITTER`) creators.
- Keep average and median **post views** distinct and preserve missing metrics as unknown.

# 8-Platform 0-Credit Social Data API

See [API response status codes](error-codes.md#external-api-response-status-codes) for HTTP and business outcomes.

EasyKOL exposes 26 read-only public social data endpoints across **8 platforms**
(**YouTube, Instagram, TikTok, X/Twitter, Threads, Reddit, Facebook, LinkedIn**)
at **0 AI credits** (no credit deduction and no `budget-start` required). Calls
require a valid EasyKOL API key and bound email, and are governed by per-account
QPS, QPM, and daily caps.

## Check live limits and route availability

Run `social-data-limits` first when checking rate caps or confirming which
endpoints are enabled on the current deployment:

```bash
node "{baseDir}/scripts/api.cjs" social-data-limits
```

This calls `GET /external/v1/data/limits` (0 AI credits) and returns your
account's live QPS/QPM/daily caps and the active endpoint list.

## Query a public profile, post, or feed

Use `social-data --endpoint <path>` with either convenience flags (`--target`,
`--ids`, `--subreddit`, `--sort`, `--code`, `--limit`) or a raw JSON object
(`--body` / `--body-file`):

```bash
# X (Twitter) profile and up to 10 tweet IDs
node "{baseDir}/scripts/api.cjs" social-data --endpoint x/user --target example_handle
node "{baseDir}/scripts/api.cjs" social-data --endpoint x/tweets --ids 1234567890,1234567891

# YouTube channel, recent videos, and native related videos
node "{baseDir}/scripts/api.cjs" social-data --endpoint youtube/channel --target @example
node "{baseDir}/scripts/api.cjs" social-data --endpoint youtube/related --target dQw4w9WgXcQ --limit 10

# Threads, Reddit, Facebook, LinkedIn
node "{baseDir}/scripts/api.cjs" social-data --endpoint threads/user --target example_handle
node "{baseDir}/scripts/api.cjs" social-data --endpoint reddit/posts --subreddit marketing --sort hot --limit 10
node "{baseDir}/scripts/api.cjs" social-data --endpoint facebook/page --target example_page
node "{baseDir}/scripts/api.cjs" social-data --endpoint linkedin/company --target example-co
```

## Supported 26 endpoints

| Platform | `--endpoint` | Convenience flags | Returns |
|---|---|---|---|
| YouTube | `youtube/resolve` | `--target <handle\|url\|id>` | Canonical `channelId` |
| YouTube | `youtube/channel` | `--target <handle\|url\|id>` | Public channel stats, bio, bio links/contacts |
| YouTube | `youtube/channel-videos` | `--target <handle\|url\|id>` | Up to 12 most recent public videos |
| YouTube | `youtube/video` | `--target <videoId\|url>` | Single video public metrics & publish time |
| YouTube | `youtube/related` | `--target <videoId\|url> [--limit 1-20]` | Up to 20 platform-native related videos & authors |
| Instagram | `instagram/user` | `--target <username\|url>` | Public profile stats, bio, bio links/contacts |
| Instagram | `instagram/posts` | `--target <username\|url>` | Up to 12 most recent public posts |
| Instagram | `instagram/post` | `--target <shortcode\|url>` | Single post or Reel engagement metrics |
| TikTok | `tiktok/resolve` | `--target <numericUserId>` | Current username for a numeric user ID |
| TikTok | `tiktok/user` | `--target <handle\|url>` | Public profile stats, bio, bio links/contacts |
| TikTok | `tiktok/videos` | `--target <handle\|url>` | Up to 12 most recent public videos |
| TikTok | `tiktok/video` | `--target <url\|videoId>` | Single video or photo post metrics |
| X (Twitter) | `x/user` | `--target <handle\|url>` | Public profile stats, bio, bio links/contacts |
| X (Twitter) | `x/tweets` | `--ids <id1,id2,...>` (1–10) | Public views, likes, replies, reposts, text |
| Threads | `threads/user` | `--target <handle\|url>` | Public profile stats, bio, bio links/contacts |
| Threads | `threads/posts` | `--target <handle\|url>` | Up to 12 most recent public posts |
| Threads | `threads/post` | `--target <url>` or `--target <user> --code <code>` | Single post details & engagement metrics |
| Reddit | `reddit/user` | `--target <username\|url>` | Public user karma, bio, bio links/contacts |
| Reddit | `reddit/posts` | `--target <user>` or `--subreddit <name>` `[--sort new\|hot\|top] [--limit 1-12]` | Up to 12 recent public posts |
| Reddit | `reddit/post` | `--target <url>` | Single post title, body, score, comment count (no comment tree) |
| Facebook | `facebook/page` | `--target <page\|url>` | Public Page stats, category, bio, bio links/contacts |
| Facebook | `facebook/videos` | `--target <page\|url> [--limit 1-12]` | Up to 12 recent public Page videos & Reels |
| Facebook | `facebook/post` | `--target <url\|videoId>` | Single public post, video, or Reel metrics |
| LinkedIn | `linkedin/company` | `--target <companySlug\|url>` | Public company overview, followers, employee count, up to 12 recent posts |
| LinkedIn | `linkedin/profile` | `--target <username\|url>` | Public profile headline, bio, follower/connection counts, career summary |
| LinkedIn | `linkedin/post` | `--target <url>` | Single public post text, date, reactions, author basics |

## Scope and reporting boundaries

- **Public basic data only**: These endpoints return live public profile stats,
  bio contacts/links, and bounded recent-work lists (up to 12 works, up to 10 X
  tweet IDs, up to 20 YouTube related videos). They do not access private
  accounts, comment trees, audience demographics, fake-follower scores, or
  saved EasyKOL project lists.
- **When to use paid EasyKOL workflows instead**:
  - Use `search-v2`, `similar`, or `competitor-research-*` for AI creator
    discovery, hard filters, deduplicated rounds, and competitor sponsorship
    reverse-search.
  - Use `creator-recent-posts` (up to 60 stored items with `--content-type
    videos|shorts|reels`) or `tiktok-cart` when you need deeper stored post
    history or TikTok product-anchor checks.
  - Use `audience`, `fake-followers`, or [Lite Audience](lite-audience.md) for
    audience demographics and fake-follower audits.
  - Use `kol` / `emails` / `creators-by-email` when you need EasyKOL inventory
    enrichment, AI profile summaries (`oneLinePitch`, `aiTags`), bulk contact
    Excel exports, or reverse email lookup.
- **Preserve unknowns**: Missing or `null` fields mean unavailable, not zero.
  Respect `429` rate limits rather than fanning out concurrent retries.
- **Deployment check**: If a deployment returns HTTP 404 on `/external/v1/data/*`,
  report that this route is not enabled on that server instead of falling back
  to scraping.

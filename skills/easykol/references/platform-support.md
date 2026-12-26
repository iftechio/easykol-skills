# Platform Support

Discovery commands with a `--platform` flag use `YOUTUBE`, `TIKTOK` or
`INSTAGRAM` (one per call). The `kol` command derives the platform from the
profile URL.

## Command Availability by Platform

| Workflow | YouTube | TikTok | Instagram | X (Twitter) |
|----------|:-------:|:------:|:---------:|:-----------:|
| `search-v2` / `parse-v2` (incl. `--excluded-regions`, `--faceless`, persona flags) | ✓ | ✓ | ✓ | — |
| `x-search` / `x-search-favorite` / `x-search-history` | — | — | — | ✓ (also Reddit) |
| `competitor-research-*` (按竞品) | ✓ | ✓ | ✓ | — |
| `social-data` / `social-data-limits` (0-credit live public data) | ✓ (5 routes) | ✓ (4 routes) | ✓ (3 routes) | ✓ (`x/user`, `x/tweets`) |
| `kol` profile lookup | ✓ | ✓ | ✓ | Basic profile |
| `similar` | ✓ | ✓ | ✓ | — |
| `creator-recent-posts` (optional `--content-type videos\|shorts\|reels`) | ✓ (`videos`/`shorts`) | ✓ | ✓ (`reels`) | — |
| `creators-by-email` | ✓ | ✓ | ✓ | ✓ |
| `emails` (bulk extraction) | ✓ | ✓ | ✓ | — |
| `audience` and `fake-followers` | ✓ | ✓ | ✓ | — |
| `lite-audience-*` ([Lite Audience batch screening](lite-audience.md)) | ✓ | ✓ | ✓ | — |
| `video-comments-*` (comment scraping, AI pain-points & Excel export) | ✓ | ✓ | ✓ | — |
| `tiktok-comment-country*` (commenter country distribution) | — | ✓ | — | — |
| `tiktok-shop-hot-*` (trending TikTok Shop videos & products) | — | ✓ | — | — |
| `exclude-list-*` (account/team creator blocklist) | ✓ | ✓ | ✓ | — |
| API favorites list, sharing and custom-column Excel export | ✓ | ✓ | ✓ | ✓ |
| `tiktok-cart` | — | ✓ | — | — |
| `video` | ✓ | ✓ | ✓ (posts/reels) | — |

A dash marks a platform outside the documented workflow. In addition to the four
platforms above, the [0-credit Social Data API](social-data.md) also covers
**Threads**, **Reddit**, **Facebook**, and **LinkedIn**, and the
[video URL table](#video-supported-url-types) also covers Facebook and Threads.

### 8-Platform 0-Credit Social Data API (`social-data`)

| Platform | Available `--endpoint` paths | Notes |
|---|---|---|
| YouTube | `youtube/resolve`, `youtube/channel`, `youtube/channel-videos`, `youtube/video`, `youtube/related` | Public stats, bio contacts, up to 12 recent videos, up to 20 related videos |
| Instagram | `instagram/user`, `instagram/posts`, `instagram/post` | Public stats, bio contacts, up to 12 recent posts |
| TikTok | `tiktok/resolve`, `tiktok/user`, `tiktok/videos`, `tiktok/video` | Public stats, bio contacts, up to 12 recent videos |
| X (Twitter) | `x/user`, `x/tweets` | Public profile stats/bio; up to 10 tweet IDs per call |
| Threads | `threads/user`, `threads/posts`, `threads/post` | Public profile, up to 12 recent posts, single post |
| Reddit | `reddit/user`, `reddit/posts`, `reddit/post` | User profile, user/subreddit posts (up to 12), single post (no comment tree) |
| Facebook | `facebook/page`, `facebook/videos`, `facebook/post` | Public Page, up to 12 videos/Reels, single post/video |
| LinkedIn | `linkedin/company`, `linkedin/profile`, `linkedin/post` | Public company page (with up to 12 posts), public profile, single post |

See [8-platform 0-credit Social Data API](social-data.md) for flags, limits, and scope.

## Field Notes by Command

### `search` / `kol` result fields

| Field | YouTube | TikTok | Instagram |
|-------|---------|--------|-----------|
| `followerCount` | ✅ | ✅ | ✅ |
| `averagePlayCount` | ✅ (views) | ✅ (views) | `null` |
| `averageLikeCount` | `null` | `null` | ✅ (likes) |
| `region` | `null` (not available) | ✅ | ✅ |
| `language` | ✅ | ✅ | ✅ |
| `email` | may be empty string | may be empty string | may be empty string |

> The table describes these legacy command responses. V2 search returns the
> saved YouTube country when available. Treat missing country and creator language
> separately.

For X, provide a complete `https://x.com/…` or `https://twitter.com/…` profile
URL to `kol`. Use the basic profile fields that are returned and leave missing
metrics unknown. Use `x-search` ([X and Reddit creator search API](x-search.md))
or X Smart Search on the website for X post-view filters and result evidence.

### `audience` result fields

| Field | YouTube | TikTok | Instagram |
|-------|---------|--------|-----------|
| Portrait (age/gender) | ✅ | ✅ | ✅ |
| Region breakdown | ✅ | ✅ | ✅ |
| Fake-follower rate | ✅ | ✅ | Limited |

> `suspectedFakeRate` may be less reliable for Instagram due to smaller sample sizes.

### Important verification limits

- Search filters describe the **creator/account**, not the creator's audience. The
  `gender` filter means creator gender; it does not mean female audience share.
- Audience analysis is returned per profile and is not a search filter. The age buckets
  (`under18`, `18–25`, `25–45`, `above45`) cannot prove an exact `25–40` threshold.
- There is no TikTok Shop fulfilment-rate field or filter in the API helper/API.
- `hasContactInfo` means EasyKOL has a contact record. It is not a guarantee that the
  email is public, current, deliverable, or non-empty in every returned row.
- V2 creates quoted batches. Use `task --limit` for stored result pages. The
  legacy V1 `search` command returns a single page of at most 50. Treat any
  `estimatedTotal` as an estimate.

### `video` supported URL types

| Platform | Supported |
|----------|-----------|
| YouTube (`youtube.com/watch?v=...`) | ✅ |
| TikTok (`tiktok.com/@.../video/...`) | ✅ |
| Instagram (`instagram.com/p/...`, `/reel/...`) | ✅ |
| Facebook (`facebook.com/.../videos/...`) | ✅ |
| Threads | ✅ |

## Host Environments

Claude Code, Cursor, Codex — supported via bundled `api.cjs` **or** the hosted
Remote MCP Server (`https://app.easykol.com/mcp`, OAuth 2.1 or API Key).
ChatGPT and other MCP-enabled web/desktop clients can connect directly via the
[hosted Remote MCP Server](mcp-server.md) without shell access.

# Platform Support

Discovery commands with a `--platform` flag use `YOUTUBE`, `TIKTOK` or
`INSTAGRAM` (one per call). The `kol` command derives the platform from the
profile URL.

## Command Availability by Platform

| Workflow | YouTube | TikTok | Instagram | X (Twitter) |
|----------|:-------:|:------:|:---------:|:-----------:|
| `search-v2` / `parse-v2` | ✓ | ✓ | ✓ | — |
| Legacy `search`, `parse`, `more-words` | ✓ | ✓ | ✓ | — |
| [X Smart Search and project favorites on the website](search-workflow.md#x-twitter-creator-search) | — | — | — | ✓ |
| `kol` profile lookup | ✓ | ✓ | ✓ | Basic profile |
| `similar` | ✓ | ✓ | ✓ | — |
| `creator-recent-posts` | ✓ | ✓ | ✓ | — |
| `creators-by-email` and `emails` | ✓ | ✓ | ✓ | — |
| `audience` and `fake-followers` | ✓ | ✓ | ✓ | — |
| [Lite Audience screening](lite-audience.md) on the website | ✓ | ✓ | ✓ | — |
| API favorites list, sharing and Excel export | ✓ | ✓ | ✓ | — |
| `tiktok-cart` | — | ✓ | — | — |
| `video` | ✓ | ✓ | ✓ (posts/reels) | — |

A dash marks a platform outside the documented workflow. The [video URL
table](#video-supported-url-types) also covers Facebook and Threads.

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
metrics unknown. Use X Smart Search for X post-view filters and result evidence.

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

Claude Code, Cursor, Codex — supported (all have API helper execution).
**ChatGPT — not supported** (no shell access).

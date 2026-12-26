# Creator profiles, audience, contacts and video

See [API response status codes](error-codes.md#external-api-response-status-codes) for HTTP and business outcomes.

Help the user decide whether a creator is worth pursuing. For an assessment of
their work, follow the [creator match review](creator-match-review.md).

### Profile

Run `node "{baseDir}/scripts/api.cjs" kol --url <profile-url>` to fetch the creator's current profile:
nickname, follower count, avg performance, region, language, and email (if on file).
Where populated, `oneLinePitch` and `aiTags` describe the stored profile. Attribute
them to EasyKOL's profile summary when using them.

This is the first thing to run when the user pastes a creator URL or asks "what can
you tell me about this creator?"

For a known X (Twitter) creator, pass the full profile URL to `kol` for basic
profile lookup, or use the **0-credit** [Social Data API](social-data.md)
(`social-data --endpoint x/user --target <handle>` and `social-data --endpoint
x/tweets --ids <id1,id2>`) for live public profile stats, bio links/contacts,
and up to 10 tweet IDs. Public basic profiles and recent works on **Threads,
Reddit, Facebook, and LinkedIn** (as well as YouTube, Instagram, and TikTok)
are also available at 0 AI credits via `social-data`. Report the fields
returned and preserve missing fields as unknown. Use `x-search`
([X and Reddit creator search API](x-search.md)) for X discovery and post-view
filters.

When present, `medianPlayCount` and `medianLikeCount` summarize up to 10 recent
non-pinned posts. Use the corresponding sample counts and retain missing values.

For the full backend HTTP and `statusCode` error list of `GET /external/v1/kol`,
see [`GET /external/v1/kol` error codes](error-codes.md#get-externalv1kol-error-codes).

### Audience Analysis

Use the user's requested sample tier, or default to 2× without asking them to
choose. Set `--data-multiplier 1|2|6` to select a tier:

- **1× · 1 AI credit** — small sample for trying the feature.
- **2× · 2 AI credits (default)** — recommended for routine analysis.
- **6× · 6 AI credits** — larger sample for evaluating higher-priced creators.

These prices apply when the deployed audience endpoint supports sample tiers.
For 1× and 6×, the helper checks deployment support through a free `quota` read
before submitting an analysis. An older deployment may offer only the default
2×. A completed report from the past 30 days at the same or a higher tier can be
reused for free. Follow [the deployment error guidance](error-codes.md)
if the server cannot verify the selected tier.

Run `node "{baseDir}/scripts/api.cjs" audience --url <profile-url>` to fetch:

- **Portrait**: age distribution (under18 / 18–25 / 25–45 / above45) and gender split
- **Region**: top audience countries with T1/T2/T3 development level
- **Fake followers**: suspected fake rate, fake count, total sample size

A cache hit returns immediately. A new analysis runs asynchronously and can
outlast the default 120-second wait. Tell the user if it takes time.

For a new report that may outlast the current session, use
`audience --url <profile-url> --submit-only` and keep the returned `taskId`.
Use `audience-result --task-id <id>` to read its status and results for free.
If regular polling stops, recover the task ID from stderr and query the same task.
If submission ended before an ID was returned, report the uncertain outcome
without submitting again automatically.

Interpret results for the user: highlight whether the audience is concentrated in T1
markets, whether the gender split fits the campaign brief, and flag if `suspectedFakeRate`
is high (>20% warrants caution, >40% is a red flag).

Do not use audience analysis to claim an exact age range that the result does not
contain. The standard buckets include `18–25` and `25–45`; they cannot establish
`25–40 ≥ 60%`. Audience analysis is a per-creator verification step, not a search
filter, unless the API explicitly supports that filter.

---

### Recent Posts by Profile URL

Use `creator-recent-posts --url <profile-url>` to read the stored recent works for
one YouTube, TikTok, or Instagram creator. The default is 20 items, with up to 60
via `--limit`, optional `--content-type videos|shorts|reels`, `--compact` (truncates
long captions/titles to 140 chars to save context tokens), and `--min-outlier <n>`
(filters to viral outlier posts whose views are at least `n × medianViewBaseline`,
e.g. `--min-outlier 2.5`). Each returned item includes `outlierMultiple` relative
to `medianViewBaseline`. A
successful query costs 0.1 AI credits, including an empty result for a profile
found in inventory. Failed queries do not charge. Report the actual charge from
`billing.chargedPoints`. Show the available publication dates and the profile
snapshot update time separately. Keep missing metrics unknown and identify
YouTube Shorts separately from videos. An empty sample or a profile missing in
inventory does not establish inactivity. When a quick live sample of up to 12
public posts is enough (or when querying Threads, Reddit, Facebook, or LinkedIn
company posts), consider the 0-credit [Social Data API](social-data.md). Use
[creator lookup](creator-lookup.md) for URL formats and response details.

### Video Comment Mining & TikTok Commenter Geography

- Run `video-comments-precheck --platform <TIKTOK|YOUTUBE|INSTAGRAM> --url <video-url>`
  for free to check shared snapshot availability and estimated cost.
- Run `video-comments-submit --platform <...> --url <video-url> [--idempotency-key <key>]`
  (1.0 AI credit comment fetch, free when reusing a fresh shared snapshot + 1.0 AI
  credit structured insight) and poll `video-comments-get --task-id <id>` or export XLSX
  via `video-comments-export --task-id <id> --output <path>` (0 credits)
  to read overall sentiment, buyer pain points, explicit/latent needs, and
  representative comments.
- For TikTok videos, read `tiktok-comment-country --video-id <numeric-id>` for free
  or unlock regional commenter percentages via `tiktok-comment-country-unlock --video-id <id> --batches <1..5>`
  (1.0 AI credit per 100 commenters).

## Contact lookup

For an email-to-creator request, use `creators-by-email` with one complete email
and an appropriate result cap. Explain that each returned creator costs 0.1 AI
credits and an empty result is free. With the default cap of 20 creators, the
maximum charge is 2 points. After the query, report the actual charge from
`billing.chargedPoints`. The lookup uses
stored exact matches and may return several accounts. After a timeout or
uncertain response, do not automatically submit the paid lookup again.
See [creator lookup](creator-lookup.md) for output boundaries.

**Important distinction**: `node "{baseDir}/scripts/api.cjs" kol` already returns the creator's visible email
from the platform profile. Do NOT run `node "{baseDir}/scripts/api.cjs" emails` just because the user asks about
a creator's email or contact info for a single creator — `kol` covers that.

Use `node "{baseDir}/scripts/api.cjs" emails` when the user explicitly wants to **bulk-extract** contact emails
for a list of creator URLs, or wants an exported Excel file of contacts. This is async
(~60s). It does not prove that every address is public, valid, or available; report
missing results and coverage after completion.

```
node "{baseDir}/scripts/api.cjs" emails --tt-urls <url1,url2,...>
node "{baseDir}/scripts/api.cjs" emails --yt-urls <url1,url2,...>
node "{baseDir}/scripts/api.cjs" emails --ins-urls <url1,url2,...>
```

Flags can be combined for mixed-platform batches. The charge is 0.1 AI credits
per 5 URLs, rounded up.

The command returns a `downloadUrl` for an Excel file (or pass `--submit-only` /
resume a timed-out batch for free via `emails-result --task-id <id>`). Tell the
user the file is ready and share the URL.

---

## Video metrics

Use the returned video data and relevant evidence in the user's own AI to
assess creator fit. A metric read does not establish what appears in the
picture or audio.

Run `node "{baseDir}/scripts/api.cjs" video --url <video-url>` to fetch video metadata: title, view count,
like count, comment count, share count, Instagram Repost count when supplied,
publish date, author name, and author follower count. `shareCount` is the share
metric (the Instagram paper-plane action); `repostCount` is Instagram's distinct
double-arrow Repost metric. For Instagram, both fields are sourced from the v3
post-detail response; v5 values are not used. For either field, `null` means the
v3 endpoint did not provide that metric (it is not a measured zero). Do not
combine or substitute these fields.

Supported: YouTube videos, TikTok posts, Instagram reels/posts, Facebook videos
and Threads posts. Five successful video data queries accrue 0.1 AI credits.
A new website video refresh has separate billing.

Useful when the user shares a video link and wants quick stats, or wants to check a
creator's recent content before outreach.

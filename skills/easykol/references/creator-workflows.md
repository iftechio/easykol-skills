# Project favorites, fake-follower reports and TikTok product anchors

See [API response status codes](error-codes.md#external-api-response-status-codes) for HTTP and business outcomes.

Use the current user's EasyKOL API identity. Talking about a creator or receiving search results does not authorize changes to a project. Run the following commands through `node "{baseDir}/scripts/api.cjs"`.

These operations need a backend release with external favorites, fake-follower
and TikTok product-anchor support. The helper schema shows available commands
in the installed Skill. If the service returns a route-not-found error or
rejects an option, follow [deployment error guidance](error-codes.md). Check
returned filter or evidence fields before describing a match as verified.

## Project favorites and Excel

Use the signed-in account's personal API key. Project and status reads are free.
Run all supported project reads, writes, shares, and exports through `api.cjs`
instead of scraping the web app. Whenever a command returns a clickable web or
share URL, include it in your reply so the user can open it in one hop for
visual inspection.
The API favorites lists, shares and Excel exports cover YouTube, TikTok,
Instagram, and X (`TWITTER`). You can also save X discovery results directly via
`x-search-favorite` ([X search API](x-search.md)).

- `favorites-projects` and `favorites-project --project-id <id>` default to `--scope own`. Keep the same scope when paging with `--cursor`.
- Active team administrators can use `favorites-projects --scope workspace` and `favorites-project --scope workspace --project-id <id>` for summaries of active projects shared with their team. The response must confirm `scope=workspace`. Descriptions are withheld. A shared summary grants no access to private tasks, creator lists or writes. If access is denied, report that outcome without retrying under a different scope.
- `favorites-project-status --project-id <id>` returns an owned project, `favoriteCount` and up to ten `recentSearches` with ID, status and timestamps. Use `task --task-id <id> --project-id <id>` to inspect a supported search. A new `search-v2 --project-id <id>` attaches the task to that owned project. Beta `--visual` may rate new creators LIKE or DISLIKE. Confirm that intent before using visual screening in an owned project.
- Find the exact project with `favorites-projects` or use a known ID with `favorites-project --project-id <id>`. `favorites-create --title <name>` creates an EasyKOL project. `favorites-rename --project-id <id> --title <name>` edits its name.
- `favorites-list --project-id <id>` reads saved creators. Pass `nextCursor` unchanged as `--cursor` on the next page with the same project and platform. Creator lists and mutations require ownership.
- Use `favorites-add` or `favorites-remove` with `--project-id <id> --kol-ids <id,id>`. Use the stable EasyKOL creator IDs returned by the API. Each request accepts up to 100 IDs. Report per-creator status. Existing NO and Superlike ratings are preserved when adding. Removing clears the favorite status for the selected creator in that project.
- A project can include searches or other work. Confirm the exact project and the user's intent to delete the project before using `favorites-delete --project-id <id> --confirm-delete`. EasyKOL protects the default project.
- `favorites-share --project-id <id> --scope workspace` creates a read-only snapshot for active members of the owner's enterprise. Alternatively, pass `--project-title "Coffee"` in place of the ID for an exact unique title. On duplicate names ask for the ID. Send the returned `shareUrl` to the requester. Team members can sign in on the web or use `favorites-shared --share-key <key>` with their EasyKOL identity. Pass `nextOffset` as `--offset` for additional pages. Use `--scope public` only when the user requests public access and return the browser URL. Public pages contain creator names, handles and platforms. `--scope off` revokes the share. The default expiry is 7 days. Set or refresh the scope to capture the current favorites again.
- `favorites-export-columns` lists all valid column keys and default EN/ZH headers. `favorites-export --project-id <id> --days 7 --lang en [--columns '<json>']` starts the personal favorites Excel export for that project. Pass optional `--columns` (e.g. `[{"key":"platformAccount","label":"Handle"},{"key":"kolEmail"}]`) to pick/order columns and keep custom labels verbatim; omit `--columns` for the full default workbook. Ask for the period if unclear (1, 7 or 30 days). Keep the returned `taskId` and use `favorites-export-result --project-id <id> --task-id <id>` to get its status and download URL. While the export is pending, keep checking that same task. Share downloads only with the intended recipient. Export and status reads cost 0 AI credits. For the website search result export, project pending review, NO or Superlike categories, or enterprise collection details, use the corresponding website workflow.

## Standalone fake-follower report

Run `fake-followers --url <profile-url>` only when asked for this report. A new report costs 2 AI credits at the existing EasyKOL fake-audience rate. Eligible reports within the current cache window are reused for free. Report the actual submission charge from `billing.chargedPoints`. Use `fake-followers-result --task-id <id>` to read or resume the report for free. If task submission times out, avoid assuming the paid call failed and never start a second report merely to check status.

Explain the evidence according to `sampleSource`. TikTok samples followers, Instagram samples post likers, and YouTube reports indicators from commenters. Counts of recently joined YouTube accounts and accounts without a listed country may overlap. Avoid describing these counts as the percentage of fake subscribers. Missing metrics are unknown.

## TikTok work-level product anchors

- Use `search-v2 --platform TIKTOK --has-video-cart` or `similar --url <tiktok-profile> --has-video-cart` when the user wants creators with stored TikTok product anchors. Search V2 quotes the advanced-filter price and settles through its normal per-batch billing. Similar uses its normal billing and filters its existing shortlist, so result counts may be lower. Before starting a paid similar search with this flag, the helper checks deployment support via a free quota read. Require `hasVideoCart: true` on returned creators before reporting a verified anchor.
- Use `tiktok-cart --url <tiktok-profile>` to check the most recent stored posts, up to 60. A successful check costs 0.1 AI credits. Failed requests cost zero. Report `billing.chargedPoints` and the scan size at `cartEvidence.scannedCount`. `cartEvidence.hasVideoCart: true` means the sample contains explicit product-anchor evidence. `null` means the stored sample cannot establish whether a cart exists. These checks use stored posts. Treat product availability and current cart state as unknown.
- `--has-tk-shop` is the separate account storefront filter. A store, an ad flag, or a product name in a caption does not establish that the post contains a product anchor.

## Account / team exclusion blocklists, video comment mining, campaign short links, brand monitoring & TikTok Shop catalogs

- **Exclusion blocklists (`0 AI credits` for local/inventory URLs; `0.1 AI credit` per live-crawled shortlink row)**:
  - `exclude-list-stats` reads current exclusion counts by platform.
  - `exclude-list-preview --links <url1,url2,...>` checks free local/inventory matches vs optional crawler shortlinks.
  - `exclude-list-add --links <url1,url2,...>` adds up to 1,000 creators to your account/team blocklist so future searches automatically skip them (`exclude-list-task --task-id <id>` polls task progress).
  - `exclude-list-clear --confirm-clear` clears the blocklist only after explicit user confirmation.
- **Video comment pain-point mining & TikTok commenter geography**:
  - `video-comments-precheck --platform <TIKTOK|YOUTUBE|INSTAGRAM> --url <video-url>` checks platform support, cached snapshots, and live cost (`0 AI credits`).
  - `video-comments-submit --platform <TIKTOK|YOUTUBE|INSTAGRAM> --url <video-url> [--idempotency-key <key>] [--analysis-count <n>]` scrapes comments and runs AI sentiment/pain-point/purchase-intent analysis (`1.0` fetch + `1.0` AI insight = `2.0 AI credits`, fetch waived on snapshot reuse; failed tasks refund to `0`).
  - `video-comments-get --task-id <id>`, `video-comments-latest --platform <TIKTOK|YOUTUBE|INSTAGRAM> --url <video-url>`, and `video-comments-export --task-id <id> --output <file.xlsx>` poll results or download the comments workbook (`0 AI credits`).
  - `tiktok-comment-country --video-id <numeric-id>` reads cached TikTok commenter geography for free; `tiktok-comment-country-unlock --video-id <numeric-id> [--batches 1..5]` unlocks 100 commenters per batch (`1.0 AI credit` / batch).
  - Note on work-evidence receipts: when saving `creator-recent-posts` output for verbatim quote verification via `scripts/verify-post-citations.cjs`, omit `--compact` so full caption text is preserved.
- **Campaign UTM short links (`0 AI credits`)**:
  - `short-links-list`, `short-link-create --name <label> --target-url <url> [--kol-id <id>] [--utm-source ...]`, `short-link-update --id <id> [--name ...] [--target-url ...] [--kol-id <id> | --clear-kol]`, `short-link-stats --id <id>` (UV/PV, 7-day UV, today UV, 30-day trend), and `short-link-delete --id <id> --confirm-delete`.
- **Brand monitoring reads & exports (`0 AI credits`)**:
  - `brand-monitors-list` lists owned monitoring projects; `brand-monitor-report --project-id <uuid> --from <YYYY-MM-DD> --to <YYYY-MM-DD>` reads daily mention metrics, topics, and events for up to 31 days; `brand-monitor-export --project-id <uuid> --from <YYYY-MM-DD> --to <YYYY-MM-DD> [--format xlsx|csv] --output <path>` exports raw mentions.
- **TikTok Shop trending catalogs (`0 AI credits`)**:
  - `tiktok-shop-hot-videos [--limit 20]` and `tiktok-shop-hot-products [--limit 20]` return trending TikTok Shop commerce videos and 28-day GMV/sales product benchmarks.

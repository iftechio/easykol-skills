# Crawler hub

See [API response status codes](error-codes.md#external-api-response-status-codes) for HTTP and business outcomes.

Choose a native crawler when the user wants creators from a specific source,
such as everyone found using a particular TikTok sound or posts under an
Instagram hashtag. Do **not** use `source-discovery --method instagram_tagged`
when the user asks for the website's **按竞品** competitor brand report (which
reverse-searches TikTok, Instagram, and YouTube works with original posts and
disclosure classification); use [competitor research](competitor-research.md)
(`competitor-research-*`) instead. The ordinary search modes `tag` and `keyword` find related
creators in batches. They cannot confirm that a creator appeared in a named
platform feed. Use background full discovery when the user asks for the
website's “关键词／标签达人全量抓取”. A full run can still end at a platform
or configured page limit. Report the recorded stop reason when available.

Use the signed-in account's own project ID. Use `favorites-projects` to resolve
an existing project when needed. Run all operations through the installed
`scripts/api.cjs`. The quote, list, status and result commands are free.

## Select the source

| Platform | Ordinary source methods (`--method`) | Background sources (`--lane`) |
| --- | --- | --- |
| Instagram | `instagram_keyword`, `instagram_hashtag`, `instagram_following`, `instagram_followers`, `instagram_tagged`, `instagram_recommended_list` | `instagram-keyword`, `instagram-hashtag` |
| TikTok | `tiktok_keyword`, `tiktok_hashtag`, `tiktok_bgm`, `tiktok_following`, `tiktok_followers` | `tiktok-keyword`, `tiktok-hashtag` |
| YouTube | `youtube_keyword` | `youtube-keyword` |

Pass `--term` as the search text, native hashtag, TikTok music URL or account
handle as appropriate. Following means accounts the named creator follows.
Followers means accounts following that creator. For Instagram recommended
lists, use an Instagram profile URL. With several seeds, use `--seeds` for
Instagram recommended lists or TikTok following. Use comma-separated values.

The Instagram Explore Feed card opens [the EasyKOL browser extension guide](https://fcncu101lzhf.feishu.cn/wiki/BSTJwUYLDifDhokxRm0cmV95ndY).
Once the user has profile URLs from the extension, `instagram_recommended_list`
can collect the supplied list. It requires those URLs as input. The website's
**More** menu opens the [additional platforms guide](https://orbavgj2zs.feishu.cn/wiki/GqNawTtn5iIe0bkyyPucGtUpnBh?from=from_copylink)
for X, Threads, Twitch and LinkedIn. Direct users there for those platforms.

## Ordinary sources

For example, quote one Instagram hashtag with this command:

```sh
node "{baseDir}/scripts/api.cjs" source-discovery-quote --method instagram_hashtag --project-id PROJECT_ID --term ceramics --count 100
```

Use the actual returned price in task points. Create the task with
`source-discovery-submit` and the same arguments plus `--idempotency-key` (a
stable 8–128 character key). Continue within the user's existing authorized
scope and budget. The helper's `schema source-discovery-submit` lists options.
Specify platform options with `--options-json`, such as `'{"contentType":"reel"}'`
for Instagram keyword search. The quote validates the chosen options and count.

Save the task ID. Run `source-discovery-status --task-id ID` to follow progress,
then `source-discovery-results --task-id ID --page 1 --page-size 20` when
completed. Stop polling when status is `TERMINATED` or `FAILED`. Increment
the result page while the response indicates more results.
Report delivered creators separately from requested posts or profiles scanned.

## Expand a TikTok or Instagram hashtag

Start with an ordinary `tiktok_hashtag` or `instagram_hashtag` task. Save its
task ID as the **root task ID** for later rounds. Keep the first-round results
if the user wants only creators under that exact hashtag. To expand into tags
that appear alongside it, read the stored suggestions and the remaining work:

```sh
node "{baseDir}/scripts/api.cjs" hashtag-discovery-tags --root-task-id ROOT_TASK_ID
```

Select tags that fit the brief and use the returned platform count step. For
example, to quote 300 TikTok posts under a suggested `printmaking` tag:

```sh
node "{baseDir}/scripts/api.cjs" hashtag-discovery-quote --root-task-id ROOT_TASK_ID --mode select --items-json '[{"tag":"printmaking","maxVideoCount":300}]'
```

The first selection uses the same count for each tag. Submit the selection
with `hashtag-discovery-submit` and a stable `--batch-id`. Set `--max-points`
to the authorized limit. Save the batch ID and reuse it if the submission
response is lost.
For an additional round, read the tag statuses again and use `--mode continue`
with the desired per-tag counts and a fresh batch ID. Use the price returned
for that selection. Identify any tags skipped because they are already running
or exhausted. A superseded root can still be read for its prior results.

Use `hashtag-discovery-batch --root-task-id ROOT_TASK_ID --batch-id BATCH_ID`
to read the child task IDs. For each completed child, run
`hashtag-discovery-results --root-task-id ROOT_TASK_ID --task-id CHILD_TASK_ID`
and follow the result pages. Use the root ID for both arguments to read a
first-round result, including an existing website task. When one creator appears under several tags, keep
the root, child task and tag for each match on the same creator row. If a child
fails, check its automatic retries first. When another paid attempt is authorized,
use `hashtag-discovery-retry` for that child and its original batch.

## Background collection

```sh
node "{baseDir}/scripts/api.cjs" full-discovery-quote --lane tiktok-keyword --project-id PROJECT_ID --term ceramics
```

Pass the user's selected filters with `--filters-json` and supported platform
options with `--options-json`. For example, `'{"hasEmail":true}'` selects the
with-email rate. Look up the live `pointsPerUnit` and `creatorsPerUnit`. The
website settles on delivered creators and rounds up to the next 0.1 point. The
total is unknown at submission. A user who only approved a fixed spending cap
has not approved an uncapped run.

With authorization for that pricing, use `full-discovery-submit` with the
quoted arguments, a stable UUID for `--idempotency-key`, and `--confirm-spend`.
Keep the returned task ID. Leaving the chat does not cancel a submitted task.

- `full-discovery-list --project-id PROJECT_ID` lists the account's background
  tasks. Pass the returned `nextCursor` unchanged as `--cursor`.
- `full-discovery-status --task-id ID` reports the task state, available work and
  delivery counts, and settled points when available.
- `full-discovery-results --task-id ID --offset 0 --limit 50` reads the saved task
  results. Check `resultsReady` and follow `nextOffset` until it is null.
- If insufficient balance left the task at `RESULT_READY`, show the frozen
  `pendingSettlement.creators` and `pendingSettlement.points`. Once that amount
  is authorized and funds are available, use `full-discovery-settle --task-id ID
  --confirm-spend --max-points N` on the original task. A status read never pays
  the balance. After an uncertain response read the same task again.

The task ID and source explain where the creator was found. When a full result
includes `matchedPostId`, retain it with that creator as the ID of the work that
matched. If it is null, record that the result contains no matching work ID.
Use the [work evidence checks](creator-match-review.md) to verify what a creator
did. Label any later lookup of recent posts with its own source and time.

For either family, recover a lost submission response using the exact same
arguments and idempotency key. A new key starts a separate task. If the
deployment lacks the endpoint, report the unavailable crawler and preserve
the user's source and budget.

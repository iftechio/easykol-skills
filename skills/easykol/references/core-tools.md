# Core creator tools

The plugin selects `https://app.easykol.com/mcp/core` (`/mcp?profile=core` remains a compatible alias). Existing clients using `/mcp` keep the full catalog. Check that `tools/list` contains `account` and `discover_creators`. If unavailable, stop before any paid fallback. Account credentials for the API, OAuth consent for MCP, owner approval for spending and permission to send email are separate.

For an installed skill, replace `easykol` in these examples with `node "{baseDir}/scripts/api.cjs"`. Run `schema creator-tools` locally for flags. The CLI uses the same eight MCP tools with the configured API key and email. It never inherits a classic active budget. Supply sensitive JSON via `--input-stdin`.

## Inspect a capability

```sh
easykol creator-tools --tool account --input-json '{"action":"capabilities"}'
easykol creator-tools --tool account --input-json '{"action":"describe","tool":"inspect_content","operation":"posts"}'
```

The notation `tool.action` means call the named tool and set `action` in its arguments. A description returning `fields` takes those fields at the top level. A description returning `params` takes one nested object. Put the approved `budgetId` at the top level. The MCP success envelope uses `structuredContent.data`. The CLI returns `data` directly in its success envelope.

| Tool | Starting actions |
|---|---|
| `account` | `balance`, `capabilities`, `describe`, `quote`, `request_budget`, `budget`, `close` |
| `discover_creators` | Free `explore`, approved `search`, free `page`, separate `similar` and `similar_result` |
| `get_social_data` | `limits` then `query` with `params.endpoint` and `params.payload` |
| `inspect_creators` | `profiles` for up to ten links or labelled handles, `by_email`, `emails` and `email_result` |
| `inspect_content` | `posts`, `video`, `comments_quote`, `comments`, `analyze`, `tracked` and `trends` |
| `analyze_audience` | `preview`, `batch`, `start`, `fake_followers` and report reads |
| `manage_project` | `list`, `history`, `create`, `creators`, `add`, `share`, `columns`, `export` and `export_status` |
| `outreach` | `senders`, `drafts`, `save_draft`, `threads`, `thread`, `sent` and separately approved `send` |

## Explore and quote without spending

```sh
easykol creator-explore --platform YOUTUBE --queries 'coffee machine review,home barista' --filters-json '{"regions":["US"],"minFollowers":20000,"maxFollowers":200000,"minMedianViews":5000}'
easykol creator-tools --tool account --input-json '{"action":"quote","platform":"YOUTUBE","searchMode":"keyword","filters":{"regions":["US"],"minFollowers":20000,"maxFollowers":200000,"minMedianViews":5000}}'
```

- Choose one platform and one to eight distinct directions. `keyword` uses historical phrases. `tag` requires canonical tags. Check both index and verified counts. `exact` covers the matching inventory observed at the time. `truncated` counts are lower bounds. `unknown` has no defensible count. Only exact zero means no verified hits. The same rule applies to pairwise overlap. Read `contactStatus` with `withContact` and `activityStatus` with `recentlyActive` (last 30 days). They cover the verified sample and can be unknown even for an exact direction. Keep `asOf` and `sampleLimit`. Overlap uses zero-based query indexes. The samples omit creator IDs and addresses.
- Hard filters are `regions`, `excludedRegions`, `languages`, `minFollowers`, `maxFollowers`, `minMedianViews`, `maxMedianViews`, `lastPublishedDays`, `hasContactInfo:true` and TikTok-only `hasVideoCart:true`. Country and language refer to creators. Do not infer audience geography, verified emails or sales. Unsupported requirements must be resolved with the user before spending.
- For ambiguous discovery, compare managed modes `fast`, `standard` and `beta` if approved. Each paid search reserves one batch at the actual quote. The free probe is a separate inventory observation. It cannot guarantee a final count, charge or latency.

Use `--queries-json` for directions containing commas. An older server without batch exploration returns `degraded: true` with `status: "unknown"` and `count: null` per direction. Retain the hard filters. Use `parse-v2` for a free preview only. A failed request or a missing feature never authorizes a search.

## Freeze the plan

Check the balance. Ask for a credit ceiling only if missing. Show the exact brief, filters, directions, allowed modes, target and quote. Include an owned `projectId` inside `discovery` to resume across sessions. This fictional example assumes a user-set limit of 4 credits.

```sh
easykol creator-plan --input-stdin <<'JSON'
{"brief":"Find 10 US YouTube coffee reviewers with 20k–200k followers and median views of at least 5k.","maxPoints":4,"discovery":{"platform":"YOUTUBE","queries":["coffee machine review","home barista"],"modes":["keyword"],"filters":{"regions":["US"],"minFollowers":20000,"maxFollowers":200000,"minMedianViews":5000},"targetCount":10}}
JSON
```

If only buying separate data, supply `allow` instead of `discovery`. Scopes are `profiles`, `content`, `audience` and `similar`. Each permits its category of operations within the shared ceiling. Include only the categories the user authorized. Similar results need independent review. They do not count as verified discovery results.

Share the returned `approvalUrl` with the owner. Never open an approval flow to approve on their behalf. Check `creator-budget --budget-id "$BUDGET_ID"`. Pending requests expire after 15 minutes. Stop on `PENDING`, `CLOSED` or an expired plan. There is no top-up for a locked plan. New spending or changed conditions require a new owner decision.

## Submit, resume and deliver

Only after `ACTIVE`, use the returned ID and an approved zero-based index. Use the task ID returned by search.

```sh
easykol creator-search --budget-id "$BUDGET_ID" --query-index 0 --mode keyword
easykol creator-page --task-id "$TASK_ID" --wait-ms 15000 --limit 10
```

- Repeating the same budget, index and mode recovers its task. Changing the index or mode may spend again. Use `page` for bounded waiting. If still pending, report the task ID after a reasonable wait. A failed task or incomplete settlement is not a successful delivery.
- Read `nextOffset` until null. Keep the global totals once. Only `passed` counts toward `deliveredCount`. Show `failed` and `missing` evidence separately. Deduplicate across directions and verify content fit before claiming the brief is met. Preserve any shortfall.
- Retrieve prior tasks with `manage_project.history` and `params.projectId`. Read a task again to see its saved verification date and evidence. Project additions and exports need the user's instruction.
- Check `account.budget` for settled spend, pending reservations and remaining credits. After completion use `creator-budget --budget-id "$BUDGET_ID" --close`. On an exhausted ceiling stop spending and deliver existing work.
- Use `manage_project.share` with `params` containing exactly one of `projectTitle` (unique exact title) or `projectId` and an explicit `scope`. Return `shareUrl` for team members with `workspace`. Choose `public` only on explicit instruction. Use `off` to revoke.
- Review partial errors in `inspect_creators.profiles`. Never retry an entire paid batch after an ambiguous response. For email, verify the final recipient and message with the user before `outreach.send`. Never retry an uncertain send.

## Inspect a mixed list

For profiles, request `allow: ["profiles"]`. Include `"content"` only with permission for a separate video lookup. Use one owner-approved budget for both. Each successful video and profile lookup is billed separately.

```sh
easykol inspect-creators --budget-id "$BUDGET_ID" --targets 'Instagram @littlekitty,YouTube @prettychannel,https://youtu.be/abcdefghijk'
easykol favorites-share --project-title 'Coffee' --scope workspace
```

In MCP, call `inspect_creators` with `action: "profiles"`, `budgetId` and `params.urls`. Supply `params.platform` (CLI `--platform`) for bare handles. On `budgetStopped`, preserve successful items and report the skipped count. A resolved `profileUrl` lets the user resume without buying video details again. Never infer an account from a display name.

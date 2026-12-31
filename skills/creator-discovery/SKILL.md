---
name: creator-discovery
description: Find and shortlist influencers for a product or campaign, including 找达人, KOL 搜索 and 小黄车筛选. Use to turn a brief into search directions, compare inventory and deliver verified candidates. Works with supplied data or the EasyKOL core tools.
---
# Find creators

Start with the original request. If given a spreadsheet, use those rows and mark its coverage. Without live data or a list, deliver a search plan and state which checks remain open. Never invent profiles or market sizes.

## Translate the brief

1. Capture the product use case, buyer, market, channel, deliverable, target size and deadline. Separate hard requirements from preferences. Record units and whether geography refers to the creator or the audience. Distinguish a profile contact from a verified business email.
2. Split directions by buyer intent. For a home espresso machine try `espresso machine review` (comparison), `home barista` (routine), and `small kitchen appliances` (adjacent buyer). Adapt terms to local usage. Use exact catalog tags only when known. A broad routine term needs a demonstration before it counts as relevant.
3. Preserve every hard requirement. If the tool cannot represent one, show it as unresolved and pause paid search. Ask for a verifiable definition or a changed brief. Never quietly move a requirement into preferences. `hasContactInfo` covers any contact channel. `hasVideoCart` shows an item attached to a video. If a brief requires email or Shop enrollment, keep the requirement open and agree on a separate check before seeking approval. You may still run free `discover_creators.explore` first to report inventory and contact coverage while waiting for clarification.

## Explore before spending

With EasyKOL core, call `discover_creators` once per platform and direct mode. Here is a three-direction probe.

```json
{"action":"explore","platform":"YOUTUBE","queries":["espresso machine review","home barista","small kitchen appliances"],"filters":{"regions":["US"],"minFollowers":20000,"maxFollowers":200000,"minMedianViews":5000}}
```

Compare verified counts, contacts, recent activity and overlap. Only `exact` zero establishes an empty result in that inventory. A `truncated` count is a lower bound, even when zero. `unknown` needs a later read or another source. On an older server, `degraded: true` leaves inventory unknown. Keep the filters and tell the user that free parsing can preview terms only. Pair overlaps cannot establish a three-way union. Keep examples separate from population rates.

Choose `keyword` for a known phrase and `tag` for a known category. Consider `fast`, `standard` or `beta` only when the user allows managed search and the tradeoff suits the brief. Quote first. Direct search still creates a task and can cost credits.

## Get approval and deliver

- Call `account` with `action=request_budget` using its fields from `tools/list` (use `account.describe` only if any field is unclear). Include the original brief, user-set ceiling, platform, directions, allowed modes, structured filters, target count and an owned project ID if provided. Do not add unrelated scopes.
- Give the owner the approval link. Only the owner may approve. Wait for `account.budget` to show `ACTIVE`. Use `discover_creators.search` with that `budgetId`, the zero-based `queryIndex` and `searchMode`. A timeout calls for recovery of the same selection. Never switch budget types or restart a task to bypass a limit.
- Use `discover_creators.page` with `taskId`, `waitMs` up to 20000 and `nextOffset` as the new `offset`. Stop at a terminal state. Keep failures, unknowns and pending settlements visible. Use project history when resuming.
- Deduplicate by platform and creator ID across tasks. Check recent work for actual buyer fit. Count only `passed` people who also meet the remaining brief. Report distinct reviewed, qualified, rejected and unresolved counts, shortfall, costs and links. A task's `deliveredCount` is its verified total across pages. Do not add that number once per page.
- Show a compact shortlist with profile, one relevant work or evidence gap, decisive metric and date, fit, and next step. Never save or contact people without authorization.

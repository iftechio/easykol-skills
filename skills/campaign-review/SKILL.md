---
name: campaign-review
description: Review an influencer campaign after launch (投放复盘, 达人效果追踪, 归因). Reconcile creator deliverables, spend, content performance and attributed outcomes to plan the next test.
---
# Review creator campaigns

Begin with the original objective and decision threshold. Capture the date range, reporting time zone, currency, attribution rule, return window and which costs are in scope. Use user exports and saved placements. State what has not matured yet.

## Reconcile before calculating

1. Join contract lines, creator IDs, platform post IDs, tracking links or codes and transactions. Keep one row per placement. A revised URL or repeated snapshot is the same placement when the platform ID matches. Keep historical snapshots timestamped.
2. Check publication date, agreed format, live link, product demonstration, promised disclosure and tracking link. Separate missing, delayed, private and deleted work. Classify delivery independently from results.
3. Choose equal observation ages such as day 7 versus day 7. Split organic and boosted impressions. Deduplicate orders across links and codes using the agreed attribution rule. Record disputed or unattributed sales separately. Never sum unique reach across overlapping audiences without a deduplication method.
4. Reconcile creator fees, product and shipping, production, media, commissions, refunds and currency. Allocate shared costs once. If the attribution window is open, label provisional results.

## Diagnose performance

| Question | Evidence |
|---|---|
| Did the work reach buyers? | Comparable impressions, views, completion and measured audience fit |
| Did it prompt action? | Tracked clicks / impressions, saves and purchase-intent comments |
| Did clicks convert? | Deduplicated net orders / tracked clicks on the same attribution basis |
| Was the buy economical? | Total included spend / net acquisitions, attributed net revenue / included spend and contribution after costs |

Report raw numerators, denominators and coverage. Aggregate as a ratio of totals. Show a median per placement separately. Unknown or zero denominators yield unavailable rates. Attribute sales only within the chosen model. Incremental impact needs a credible comparison group.

With EasyKOL core, use `manage_project.history` for previous discovery decisions and `inspect_content.tracked` and `trends` for measured placements. Retrieve schemas via `account.describe`. Obtain owner approval before any paid analysis. Do not edit tracking links, contact creators or start a new campaign during review.

Deliver a fulfillment ledger, funnel and cost table, two evidence-backed explanations with alternative causes, and one next experiment. Name the single variable to change, success metric, window and stop rule. If data are sparse, prioritize measurement repairs over scaling.

# Classic workflows

Use these commands for the full catalog and its existing tasks. For new
YouTube, Instagram and TikTok discovery, begin with the [core tools](core-tools.md).
Never switch to a classic command to bypass an approval or a missing condition.

## Full catalog and existing tasks

| User goal | Start here |
|---|---|
| Continue a classic search, use advanced filters or export old results. | [Creator discovery and search results](search-workflow.md) |
| Search X (Twitter) or Reddit creators, check history, and save X results into projects via API. | [X (Twitter) and Reddit creator search API](x-search.md) |
| Connect via hosted Remote MCP Server (`https://app.easykol.com/mcp`, OAuth 2.1 or API Key) with zero local install. | [Hosted Remote MCP Server](mcp-server.md) |
| Reverse-search competitor brand or product collaborations across TikTok, Instagram and YouTube (按竞品), with original posts and disclosure classification. | [Competitor research](competitor-research.md) |
| Query live public profiles, bio contacts, and up to 12 recent works at **0 AI credits** across **8 platforms** (YouTube, Instagram, TikTok, X, Threads, Reddit, Facebook, LinkedIn). | [8-platform 0-credit Social Data API](social-data.md) |
| Collect creators from platform keywords, hashtags, sounds, followers or following, or start a background full crawl. | [Crawler workflows](crawlers.md) |
| Profile a creator, check up to 60 stored recent posts (with viral `outlierMultiple`, `--compact`, and `--min-outlier`), find an email from a profile or find profiles from an email, or review a video. | [Creator profiles, contacts and video](creator-evaluation.md) |
| Run an end-to-end campaign playbook (2-pass discovery, viral outlier vetting, 0.1-credit batch audience triage, CPV/CPM fee benchmarking, UTM short links, and post-publish comment QC). | [Influencer campaign SOP & pricing playbook](campaign-playbook.md) |
| Check whether a creator's actual work meets a campaign brief. | [Creator match review](creator-match-review.md) |
| Run **Lite Audience** batch screening for up to 100 mixed TikTok, Instagram or YouTube profiles via API (`lite-audience-*`) or website (`0.1` AI credit/uncached creator). | [Lite Audience batch triage](lite-audience.md) |
| Get a full audience report with demographic and suspected fake-follower estimates, or mine video comment sentiment/pain-points (`video-comments-*`) & TikTok commenter geography (`tiktok-comment-country*`). | [Full audience analysis](creator-evaluation.md#audience-analysis) |
| Manage favorites, shared lists, custom exports, exclusion blocklists (`exclude-list-*`), UTM campaign short links (`short-link*`), brand monitoring reads (`brand-monitor*`), or TikTok Shop hot catalogs (`tiktok-shop-hot-*`). | [Creator workflows](creator-workflows.md) |
| Check an outreach email for risks, generate a personalized draft, analyze a reply, or prepare a counteroffer. | [Pre-send checks](email.md#check-an-email-before-sending), [personalized drafts](email.md#write-personalized-outreach), and [reply analysis and negotiation](email.md#analyze-a-reply-and-prepare-a-counteroffer) |
| Manage templates, follow-ups, inbox threads/messages/sync, saved drafts, attachments, conversation stages, or send single/bulk authorized email through the API. | [Outreach workflow](outreach-workflow.md) and [email API commands](email.md) |
| Bind a mailbox, import recipients, schedule or send a batch, or monitor send plans and synced replies. | [Email web workflow](email-web.md) |
| Read saved placement metrics or automate a Feishu Bitable. | [Tracked placements](tracked-videos.md) or [Feishu workflow](feishu-workflow.md) |

Check [platform support](platform-support.md) before choosing the API
helper or website for a specific operation.

## Budgets for separate classic commands

These commands apply only to the full catalog. Never mix them with core calls.

Before starting a paid classic command, run `quota` (free) to see the current balance,
then ask for a concrete credit ceiling if the user has not stated one. Only
after the user states a concrete number, lock that server-enforced ceiling with
`budget-start --points <N>`. Never invent a budget number on the user's behalf.

Read [pricing and settlement rules](quota-heuristics.md). The backend
tracks every paid call against the active `budgetId` and hard-stops with exit 8
(`EXTERNAL_BUDGET_EXCEEDED`) before any call that would exceed the user's stated
limit. When the budget is reached, stop immediately, deliver the results already
collected, report spent vs. budget, and ask whether the user wants to add more
credits (`budget-topup --points <N>`). When the task finishes, run `budget-close`
so the next task always asks the user again.

Treat the user's stated budget as a hard ceiling. Follow the
[spending scenarios](quota-heuristics.md#instructions-for-common-spending-decisions).
If the user questions spending or speed, pause new paid work and recover
existing results before proposing any additional charge.

After settlement, report actual charges and the remaining balance when
available. Read existing results and saved work before starting new paid work.
If submission times out or a refund is pending, report that state and recover
the original task or batch. Avoid automatically submitting another paid task.

## Classic search, assessment and handoff

1. **Search.** Capture the platforms, creator location, factual content fit and
   hard filters. For Fast and Standard, use the free preview and get the user's
   keyword and tag selection before submitting a paid search, unless the user
   already supplied the final lists or explicitly delegated selection. See the
   [search workflow](search-workflow.md). Quote the selected search
   before submission and keep the task ID. Read saved pages with `task` and use `search-next`
   only to create a new batch when needed. Check [filter keys](search-filters.md#content-filter-keys)
   before setting categories, tone, formats or scenes. When requested, attach
   `search-v2` to an owned project with `--project-id`. Beta `--visual` can rate new creators
   LIKE or DISLIKE in the project. Use it only with permission for those changes. Keep the ID for task
   reads, including website searches. See [project status and team summaries](creator-workflows.md#project-favorites-and-excel).
2. **Assess from the search results first.** Beta, Standard and Fast already
   use AI to judge relevance. Beta and Standard refresh creator data during
   search. Fast can return stored data first while refreshing in the background.
   Use the latest available task data and its `metricsUpdatedAt`. A row marked
   `screening=unverified` does not trigger a paid lookup on its own. Follow the
   [evidence review](creator-match-review.md) before querying any
   extra data. Skip blanket re-screening and per-creator paid lookups. Use
   profile fields for account context and cite recent work for content claims.
   Keep creator location distinct from audience geography.
   For TikTok, Instagram and YouTube audience fit, Lite screening provides triage and sampling
   evidence. Use a full report for deeper demographic or fake-follower
   review. Mark missing evidence and preserve null metrics.
3. **Deliver clickable creator profiles.** For each creator surfaced from a
   query, link the creator's platform profile in chat or on that creator's row
   in the delivered list. Prefer the returned `profileUrl`. Keep the direct
   profile link alongside work evidence. For EasyKOL searches, also deliver the
   [native search history link](search-workflow.md#native-search-history-links)
   for each result batch so the user can open the standard results page.
4. **Contact.** Use a profile's existing email for a single creator, or quote
   bulk email extraction for a list. Prepare recipient lists for `email-batch-send`
   (or import into the web batch form when requested). Let the user's AI draft
   individualized outreach from verifiable details in the data, then review the
   copy before sending.
5. **Review and send.** Drafts and reports are read or preparation tasks. For a
   real send or schedule, verify authorization for the sender, recipients,
   CC/BCC, content, timing and follow-ups. Use `email-batch-send` (or the web
   batch queue) for groups. Check persisted records (`email-batch-receipt`,
   `email-plans-list`) after an ambiguous submission before any resend.
6. **Monitor.** Use sent records and `email-plans-list` / `email-batch-stat` /
   `email-batch-status-stats` for queue, delivery attempts and reply flags, and
   use `email-inbox-*` (or the web inbox) for synced replies. Distinguish
   recorded opens from human reading and record the last sync when reporting
   reply coverage.

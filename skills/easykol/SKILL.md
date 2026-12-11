---
name: easykol
description: >-
  Answer EasyKOL product, onboarding, workflow, pricing, and free-vs-paid plan
  questions without an API key, or run live YouTube, TikTok and Instagram
  creator discovery, vetting, Lite Audience screening, list exports and
  authorized outreach workflows. The user's own AI analyzes data and prepares
  outreach copy. Also supports Feishu Bitable metric backfill.
metadata: {"openclaw":{"requires":{"bins":["node"]},"homepage":"https://app.easykol.com/settings/api-docs"}}
---
# EasyKOL

Use the bundled helper for API work and the signed-in EasyKOL website for web
workflows. EasyKOL supplies discovery results, creator, audience and video
data, list exports and outreach tools. Use your own AI to analyze the results
directly or after export, and to prepare outreach copy when requested.

## Choose the workflow

| User goal | Start here |
|---|---|
| Learn what EasyKOL does, onboard, compare Web/Extension/Skill, check free vs. paid plans, or estimate AI credit costs (no API key needed). | [EasyKOL product guide & plans](references/product-guide.md) |
| Find creators by brief, keyword, tag or a similar account. Continue a search or export results. | [Creator discovery and search results](references/search-workflow.md) |
| Collect creators from platform keywords, hashtags, sounds, followers or following, or start a background full crawl. | [Crawler workflows](references/crawlers.md) |
| Profile a creator, check recent posts, find contact email, or review a video. | [Creator profiles, contacts and video](references/creator-evaluation.md) |
| Check whether a creator's actual work meets a campaign brief. | [Creator match review](references/creator-match-review.md) |
| Run independent **Lite Audience** screening for TikTok, Instagram or YouTube (轻度／超轻度受众分析). | [Lite Audience web workflow](references/lite-audience.md) |
| Get a full audience report with demographic and suspected fake-follower estimates. | [Full audience analysis](references/creator-evaluation.md#audience-analysis) |
| Manage favorites, shared lists, standalone fake-follower reports or TikTok Shop product anchors. | [Creator workflows](references/creator-workflows.md) |
| Manage templates, connected mailboxes and follow-ups. Prepare your own copy or use your AI to interpret replies. | [Outreach workflow](references/outreach-workflow.md) and [email API commands](references/email.md) |
| Import recipients, send batches, monitor sent mail and inbox, or bind a mailbox. | [Recipient import](references/email-web.md#import-a-recipient-list) and [email web workflow](references/email-web.md) |
| Read saved placement metrics or automate a Feishu Bitable. | [Tracked placements](references/tracked-videos.md) or [Feishu workflow](references/feishu-workflow.md) |

## Set up access (Two-Mode Usage Model)

This Skill supports two distinct modes—check which mode the user needs before requesting credentials:

1. **Mode 1 — Key-less Product Guide & Onboarding Q&A (Free for ALL users, 0 credits):**
   - Triggered when the user asks what EasyKOL does, how to get started, free vs. paid plan differences and pricing, how AI credits work, which surface (Web / Browser Extension / Skill & API) fits their workflow, or what commands/flags exist (`node "{baseDir}/scripts/api.cjs" schema --all`).
   - **CRITICAL RULE:** Do **NOT** require an API Key, do **NOT** run `quota`, and do **NOT** block on `auth --key-stdin` for Mode 1 questions. Answer directly from [the product guide](references/product-guide.md), [pricing rules](references/quota-heuristics.md), the other `references/*.md` guides, and `schema --all`.
   - For a key-less backend trial utility, free accounts can also run **10 free email quality checks** via `email-check-authorize` + `email-check --free-trial` (see [email checks](references/email.md#check-an-email-before-sending)).

2. **Mode 2 — Live Data Execution & Automation (Requires API Key: Paid Personal / Team / Trial):**
   - Triggered only when the user asks to execute live creator search, profile/video/audience lookups, email extraction, crawler tasks, favorites, or outreach sending.
   - Use Node.js 18.3+ and `node "{baseDir}/scripts/api.cjs" <command>` (`{baseDir}` is the installed Skill directory). Run `doctor` to check setup, then `quota` to verify account and balance. For exact parameters, run `schema <command>`; `schema --all` lists the full command tree. Use [API response status codes](references/error-codes.md#external-api-response-status-codes) for HTTP and business outcomes.
   - **API Key Eligibility:** Generating a personal API Key at `https://app.easykol.com/settings/api-docs` (or `/settings/quotaQuery`) requires a **Paid Personal, Paid Team/Enterprise, or Trial** account. **Free Personal accounts cannot generate an API Key.**
   - Reuse `~/.easykol/config.json` or `EASYKOL_CONFIG_DIR` when it belongs to the intended account. If credentials are missing, pipe the user's key into `auth --key-stdin --email <email>`. Keep secrets out of command arguments, source files and user-facing output.
   - **Free-Account Fallback:** If the user says they are on a Free account or cannot obtain an API Key, **stop asking for `auth --key-stdin`**. Explain that the Skill is already ready for free product/onboarding Q&A, summarize what they can use immediately (Mode 1 Q&A, Web free trial with 3.0 starter credits, and 10 free `email-check --free-trial` checks), and share upgrade options (Personal ¥300/mo or $50/mo; Paid Team ¥2,200/yr or ¥22,000/yr) when they are ready for live Agent execution.

For web workflows (Lite Audience, Batch Send, Inbox, Mailbox OAuth), verify the signed-in account and use the documented page. Feishu automation has its own browser setup. Use the appropriate route before requesting credentials.

## Quote paid work before submitting

Read [pricing and settlement rules](references/quota-heuristics.md). Tell the
user which step can charge, the current quote or maximum estimate, and how
many creators or calls it covers. Check the balance when relevant. Reuse
approval within its scope and ask before exceeding the approved scope or spend.

Treat a budget as a ceiling. Before any paid loop or new batch, account for
settled charges, open reservations and the entire next stage's maximum quote.
Follow the [spending scenarios](references/quota-heuristics.md#instructions-for-common-spending-decisions).
If the user questions spending or speed, pause new paid work and recover
existing results before proposing any additional charge.

After settlement, report actual charges and the remaining balance when
available. Read existing results and saved work before starting new paid work.
If submission times out or a refund is pending, report that state and recover
the original task or batch. Avoid automatically submitting another paid task.

## Search, assess and hand off

1. **Search.** Capture the platforms, creator location, factual content fit and
   hard filters. For Fast and Standard, use the free preview and get the user's
   keyword and tag selection before submitting a paid search, unless the user
   already supplied the final lists or explicitly delegated selection. See the
   [search workflow](references/search-workflow.md). Quote the selected search
   before submission and keep the task ID. Read saved pages with `task` and use `search-next`
   only to create a new batch when needed. Keep the project ID for owned
   website tasks.
2. **Assess from the search results first.** Beta, Standard and Fast already
   use AI to judge relevance. Beta and Standard refresh creator data during
   search. Fast can return stored data first while refreshing in the background.
   Use the latest available task data and its `metricsUpdatedAt`. A row marked
   `screening=unverified` does not trigger a paid lookup on its own. Follow the
   [evidence review](references/creator-match-review.md) before querying any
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
   [native search history link](references/search-workflow.md#native-search-history-links)
   for each result batch so the user can open the standard results page.
4. **Contact.** Use a profile's existing email for a single creator, or quote
   bulk email extraction for a list. Import an existing recipient list in the
   web batch form. Let the user's AI draft individualized outreach from
   verifiable details in the data, then review the copy before sending.
5. **Review and send.** Drafts and reports are read or preparation tasks. For a
   real send or schedule, verify authorization for the sender, recipients,
   CC/BCC, content, timing and follow-ups. Use the web batch queue for groups.
   Check persisted records after an ambiguous submission before any resend.
6. **Monitor.** Use sent records for queue, delivery attempts and reply flags,
   and use the inbox for synced replies. Distinguish recorded opens from
   human reading and record the last sync when reporting reply coverage.

## Recover a task

Use the original task or batch ID and its matching status or result operation.
For common errors, run `exit-codes` and consult
[API error handling](references/error-codes.md) and
[asynchronous tasks](references/async-tasks.md). For reads, apply the documented
bounded retry. On insufficient credit, stop paid work and report the balance
and any top-up action. Keep raw payloads and credentials out of the answer.

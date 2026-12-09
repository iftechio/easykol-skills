---
name: easykol
description: >-
  Use when the user wants to discover, evaluate, or research creators / KOLs /
  influencers on YouTube, TikTok, or Instagram. Covers creator discovery
  (natural-language search, lookalikes, native hashtag, keyword, music, following
  and follower crawlers, and background full discovery), creator profiling, TikTok Lite Audience screening, audience analysis
  (age/gender/region/fake-follower rate), recent posts by profile URL, exact creator
  lookup by email, bulk email extraction, video metrics and AI content analysis
  of TikTok and Instagram videos, free reads of existing tracked placements and
  historical metrics, Feishu Bitable automation for creator metrics, and account
  setup. For EasyKOL outreach, covers pre-send email checks, personalized writing,
  reply analysis, counteroffer drafts, templates, sending, follow-ups and reporting.
  Creator address discovery uses the contact lookup workflow.
metadata: {"openclaw":{"requires":{"bins":["node"]},"homepage":"https://app.easykol.com/settings/api-docs"}}
---
# EasyKOL

Use the bundled helper for API work and the signed-in EasyKOL website for web
workflows. This Skill covers creator discovery, evidence-based evaluation,
audience analysis, contact lookup, video and placement metrics, and outreach.

## Choose the workflow

| User goal | Start here |
|---|---|
| Find creators by brief, keyword, tag or a similar account. Continue a search or export results. | [Creator discovery and search results](references/search-workflow.md) |
| Collect creators from platform keywords, hashtags, sounds, followers or following, or start a background full crawl. | [Crawler workflows](references/crawlers.md) |
| Profile a creator, check recent posts, find contact email, or review a video. | [Creator profiles, contacts and video](references/creator-evaluation.md) |
| Check whether a creator's actual work meets a campaign brief. | [Creator match review](references/creator-match-review.md) |
| Run independent **TikTok Lite Audience** screening (轻度／超轻度受众分析). | [TikTok Lite Audience web workflow](references/lite-audience.md) |
| Get a full audience report with demographic and suspected fake-follower estimates. | [Full audience analysis](references/creator-evaluation.md#audience-analysis) |
| Manage favorites, shared lists, standalone fake-follower reports or TikTok Shop product anchors. | [Creator workflows](references/creator-workflows.md) |
| Draft personalized outreach, check a draft, manage templates or follow-up sequences, or analyze a reply. | [Outreach workflow](references/outreach-workflow.md) and [email API commands](references/email.md) |
| Send personalized batches, monitor sent mail and inbox, or bind a mailbox. | [Email web workflow](references/email-web.md) |
| Read saved placement metrics or automate a Feishu Bitable. | [Tracked placements](references/tracked-videos.md) or [Feishu workflow](references/feishu-workflow.md) |

## Set up access

For API work, use Node.js 18.3+ and `node "{baseDir}/scripts/api.cjs" <command>`.
`{baseDir}` is the installed Skill directory. Run `doctor` to check the setup,
then `quota` to verify the account and balance. For exact parameters, run
`schema <command>`; `schema --all` lists the full command tree.

Reuse `~/.easykol/config.json` or `EASYKOL_CONFIG_DIR` when it belongs to the
intended account. If credentials are missing, pipe the user's key into
`auth --key-stdin --email <email>`. Keep secrets out of command arguments,
source files and user-facing output. Update this Skill from its installation
source to update the bundled helper and references together.

For web workflows, verify the signed-in account and use the documented page.
Feishu automation and check-only email approval have their own browser setup.
Use the appropriate route before requesting credentials.

## Quote paid work before submitting

Read [pricing and settlement rules](references/quota-heuristics.md). Tell the
user which step can charge, the current quote or maximum estimate, and how
many creators or calls it covers. Check the balance when relevant. Reuse
approval within its scope and ask before exceeding the approved scope or spend.

After settlement, report actual charges and the remaining balance when
available. Read existing results and saved work before starting new paid work.
If submission times out or a refund is pending, report that state and recover
the original task or batch. Avoid automatically submitting another paid task.

## Search, assess and hand off

1. **Search.** Capture the platforms, creator location, factual content fit and
   hard filters. Preview the search and its quote, submit the requested batch,
   then keep the task ID. Read saved pages with `task` and use `search-next`
   only to create a new batch when needed. Keep the project ID for owned
   website tasks.
2. **Assess.** Use profile fields for account context and cite recent work for
   content claims. Keep creator location distinct from audience geography.
   For TikTok audience fit, Lite screening provides triage and sampling
   evidence. Use a full report for deeper demographic or fake-follower
   review. Mark missing evidence and preserve null metrics.
3. **Contact.** Use a profile's existing email for a single creator, or quote
   bulk email extraction for a list. Draft individualized outreach using
   verifiable details from the creator's work.
4. **Review and send.** Drafts and reports are read or preparation tasks. For a
   real send or schedule, verify authorization for the sender, recipients,
   CC/BCC, content, timing and follow-ups. Use the web batch queue for groups.
   Check persisted records after an ambiguous submission before any resend.
5. **Monitor.** Use sent records for queue, delivery attempts and reply flags,
   and use the inbox for synced replies. Distinguish recorded opens from
   human reading and record the last sync when reporting reply coverage.

## Recover a task

Use the original task or batch ID and its matching status or result operation.
For common errors, run `exit-codes` and consult
[API error handling](references/error-codes.md) and
[asynchronous tasks](references/async-tasks.md). For reads, apply the documented
bounded retry. On insufficient credit, stop paid work and report the balance
and any top-up action. Keep raw payloads and credentials out of the answer.

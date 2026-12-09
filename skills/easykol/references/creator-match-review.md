# Reviewing creator matches

Use this review when the brief asks what a creator actually makes, uses or shows,
or the user asks which EasyKOL data supported a selection.

## Decide what the work establishes

Turn each requested direction into an observable action. Preserve alternatives:
a creator needs to match one allowed direction and the applicable hard filters.
For a combined requirement, check that the evidence links the actions to the same
creator and project. Two posts can establish that link when they identify the
same work. A shared topic, tool, hashtag or a collection of unrelated posts cannot.
Check who actually did the work, including attribution to collaborators.

Recommend a creator when a cited work supports the required action and the hard
conditions can be verified. An explicit first-person caption can support an
author's account of their process. To claim something is visible or audible,
cite a source that actually checked the picture or sound. Keep a promising
creator pending with the precise missing fact. Exclude on a demonstrated
conflict with the brief; a missing record or an empty sample leaves a gap.
For a broad lead list, preserve the requested breadth and label the evidence
available for each lead. Use the brief's time window and metrics; a post's likes
and the account's average likes answer different questions.

## Trace each decision to the returned data

When reading results, retain the responses used for the decision in the current
task's private files, with the read time and task ID or requested profile/work URL.
Keep a reference from each material claim to its response file, creator/work ID,
field and original value or short exact excerpt. Record the agent's interpretation
separately. Save only the relevant responses within the user's data permissions.
Keep credentials, unrelated personal data and raw response files out of shared lists.

| Source | Fields in successful bundled helper output | What to show the reader |
| --- | --- | --- |
| Search task | `data.taskId`, creator row in `data.data[]` keyed by `kolId`; `reason`, `screening`, optional `evidence`; metric fields such as `averageLikeCount` | Attribute a saved match reason to the search. For a hard cutoff, show the returned account metric and cutoff. `metricsUpdatedAt` dates the stored account record. |
| Ordinary crawler | `data.taskId`, `data.method`, `data.data[].kolId` and the source term or seed from the submitted request | Identify how the account was found. For example, a creator in a TikTok sound search appeared under that sound. Verify the requested action in a specific work. |
| Background full crawler | `data.taskId`, `data.items[].kolId`, `data.items[].matchedPostId` on a result page, plus `lane` and `term` on the status read | Link each creator to the available matching work ID. If the field is null, record the missing evidence before any further lookup. |
| Creator profile | `data.url`, `description`, `oneLinePitch`, `aiTags` (all on `data`) | Distinguish the creator's bio from EasyKOL's stored summary and tags. These can explain discovery or identify a work to check. |
| Recent posts | `data.profileUrl`; `data.items[]` keyed by `id`, with `text`, `url`, `type`, `publishedAt` | Quote the title or caption, give the work link or ID and its publication date when present. Label translated excerpts. `data.profileUpdatedAt` dates the profile record. |
| Existing video report | Submitted work URL and `data.taskId`; completed `data.result.response` and `data.result.processedAt` | Attribute an observation to the video report. Show a timecode only if supplied. Keep the submitted URL with the report because the result read may only identify the task. |

Use existing task pages and saved evidence first. Deduplicate creators and posts
before paid lookups. When a missing fact could change the decision, use an
authorized lookup to collect the needed evidence. Use the user's own AI to
review the picture or sound when that tool can access the work. A caption, a
still image and a video provide different evidence.

For excerpts from recent-post responses, save the helper's standard output on
the original read. Verify your selected quotations locally before delivery:

```sh
node "{baseDir}/scripts/verify-post-citations.cjs" < selected-quotes.json
```

Each entry in the input array supplies `receipt` (a path to the saved response),
`profileUrl` (the exact returned account URL), `postId` (the returned item ID),
and `quote` (an exact excerpt in its original language). The check confirms the
excerpt occurs in that creator's specified post and returns its field, URL and
publication date. Review what the excerpt means in context. Repair a failed
citation using the original receipt or mark the claim pending.

## Deliver a list someone can check

For each assessed creator put the decision beside its source: the work link or
ID, the returned field with a readable label (for example, “post caption”), its
short original excerpt or numeric value, and the requirement it answers. Name
any missing condition. When the user asks what the AI received, include the
exact field path and work or task ID. Label a suggested collaboration as a proposal.
Keep the evidence beside the judgment in the requested chat, table or locally
prepared export. The built-in search Excel contains a match reason but lacks
the complete work evidence. When returning that file, include the row-linked
review in the accompanying delivery if the user requested an assessed list.

For a historical “why was this creator selected?” question, distinguish the
original saved recommendation, any original tool response used, and evidence
read today. If the decision-to-source record is missing, identify the historical
input as unknown. A new read can support a fresh assessment; date and label it
accordingly.

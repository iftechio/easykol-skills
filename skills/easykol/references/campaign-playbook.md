# Influencer Campaign Discovery, Vetting, Pricing & QC Playbook

Use this end-to-end SOP when running a multi-stage creator campaign (discovery →
viral & audience vetting → pricing benchmark → outreach & short-link tracking →
post-publish content & comment QC).

## 1. Two-Pass Discovery & Blocklist Hygiene

1. **Blocklist check (`0 AI credits`)**:
   - Inspect existing exclusions with `exclude-list-stats`.
   - When the user provides past partners, competitors' staff, or rejected handles,
     upload them via `exclude-list-add --links <url1,url2,...>` (local/inventory
     matching is **0 AI credits**; future searches automatically skip them).
2. **Pass 1 — Zero-credit planning & round deduplication**:
   - Run `parse-v2` (for YouTube, TikTok, Instagram) or `x-search-pricing` (for
     X/Twitter and Reddit) or `competitor-research-plan` (for competitor
     sponsorship reverse-search) at **0 AI credits**.
   - Lock the user-approved spending ceiling with `budget-start --points <N>`.
   - Submit the first `search-v2` (with `--excluded-regions` when excluding
     non-target countries) and pass `--round-id <saved searchRoundId>` on every
     subsequent query for that brief so iterative refinements never re-deliver
     duplicate creators.
   - Supplement high-performing seeds via `similar --url <seed-url>` or
     `competitor-research-submit` to capture proven brand-friendly creators.

## 2. Low-Cost Viral Outlier & Batch Audience Triage (`0` to `0.1` Credit/Creator)

Avoid spending 2.0 credits per creator on full audience reports before fast triage:

1. **0-credit live spot check**:
   - Use `social-data` across 8 platforms (YouTube, Instagram, TikTok, X,
     Threads, Reddit, Facebook, LinkedIn) to check live bio links and up to 12
     recent public posts at **0 AI credits**.
2. **Viral outlier post check (`0.1 AI credit/creator`)**:
   - Run `creator-recent-posts --url <profile-url> --compact` (or
     `--min-outlier 2.5`) to inspect up to 60 posts with `medianViewBaseline`
     and per-post `outlierMultiple` (`viewCount / medianViewBaseline`) while
     keeping captions truncated to 140 characters to save context tokens.
   - Creators with multiple recent posts at `outlierMultiple >= 2.5` demonstrate
     repeatable algorithmic breakout hooks rather than a single stale viral hit.
3. **Batch Lite Audience vetting (`0.1 AI credit/uncached creator`)**:
   - Preview up to 100 mixed YouTube, TikTok, and Instagram profiles for free
     with `lite-audience-preview --links <...> --target-market <tier1_western|latam|sea|global>`.
   - Submit `lite-audience-submit` and poll `lite-audience-get --batch-id <id>`
     to classify candidates into `CLEAN_PASS`, `NEEDS_REVIEW`, and `HIGH_RISK`.
   - Escalate only shortlisted `NEEDS_REVIEW` or high-fee creators to full
     `audience` (`1x` / `2x` / `6x`) or `fake-followers` reports.

## 3. Sponsorship Pricing Benchmark (CPV / CPM Formula)

Anchor creator fee negotiations to **recent median views** (`medianPlayCount` or
`medianViewBaseline`), never lifetime follower count or skewed mean views:

- **Baseline fair offer**:
  `FairOfferUSD = (RecentMedianViews / 1000) * BaseCPM * NicheFactor * DeliverableFactor`
- **Typical overseas BaseCPM reference ranges**:
  - TikTok dedicated / integrated short video: `$8 – $18` CPM
  - Instagram Reels: `$12 – $25` CPM
  - YouTube Shorts: `$6 – $14` CPM
  - YouTube long-form 60–90s integration: `$20 – $45` CPM (`$45 – $80+` for B2B SaaS / AI / Finance)
- **Adjustment factors**:
  - `NicheFactor`: `1.0` consumer lifestyle/gaming, `1.3–1.8` beauty/hardware/tech, `1.8–2.5` B2B/fintech/developer tools.
  - `DeliverableFactor`: `1.0` single organic integration, `1.25–1.5` +30d paid whitelisting/spark code + link-in-bio.
- Use `email-conversation-analyze --id <emailRecordId>` and
  `email-conversation-negotiate --id <emailRecordId> --body-file -` (passing
  `maxAmount` and `currency` in the JSON body) on inbound creator quote replies
  to generate data-backed counteroffers within budget.

## 4. Outreach, Attribution Short Links & Post-Publish Comment QC

1. **Attribution short links (`0 AI credits`)**:
   - Generate per-creator UTM tracking links via `short-link-create --name <label> --target-url <url> --kol-id <kolId> --utm-source <platform> --utm-medium influencer --utm-campaign <slug>`.
   - Monitor click-through UV/PV and 7-day / 30-day conversion momentum via `short-link-stats --id <id>`.
2. **Compliant outreach & CRM stage sync**:
   - Run `email-check` and `email-draft`, send authorized single or spaced bulk
     batches (`email-send` / `email-batch-send`), and keep info-card follow-up
     stages synced via `email-conversation-stage-set`.
3. **Post-publish video & comment intelligence**:
   - Run `video-analysis` (0.5 credit) to verify spoken hook, visual product
     placement, and brief compliance.
   - Run `video-comments-submit` (1.0 fetch, waived on snapshot reuse + 1.0 insight) to extract buyer
     objections, explicit/latent product needs, and sentiment from audience comments.
   - On TikTok placements, check or unlock commenter geography via
     `tiktok-comment-country` / `tiktok-comment-country-unlock` (1.0 credit per
     100 commenters) and track ongoing brand mentions via `brand-monitors-list`
     & `brand-monitor-report` or trending commerce benchmarks via
     `tiktok-shop-hot-videos` & `tiktok-shop-hot-products`.

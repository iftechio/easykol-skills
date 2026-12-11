# EasyKOL Product Guide & Onboarding Manual (产品功能与使用指南)

This guide enables AI agents (Codex, Claude Code, Cursor, ChatGPT, OpenClaw) to answer questions about **EasyKOL's features, workflows, pricing, AI credits, and onboarding** directly—with **zero API Key required** and **zero credit cost**.

> **Important Mode Boundary**:
> - **Mode 1 — Key-less Product Guide & Onboarding Q&A (Free for ALL users)**: Answering what EasyKOL does, comparing Web / Extension / Skill workflows, explaining plans & AI credit costs, and inspecting CLI schemas (`schema --all`) require **no API Key** and **0 credits**. Never ask for an API Key or run `quota` for these questions.
> - **Mode 2 — Live Data Execution**: Running live creator search, profile/video/audience lookups, email extraction, crawlers, or outreach sending requires an API Key from a **Paid Personal, Team/Enterprise, or Trial** account (`https://app.easykol.com/settings/api-docs` or `/settings/quotaQuery`). Free Personal accounts cannot generate an API Key, though they can still use **10 free email quality checks** via `email-check --free-trial` (`email-check-authorize`).

---

## 1. Product Overview & Three Surfaces (三大产品形态)

EasyKOL is an influencer & KOL marketing intelligence and outreach platform covering **YouTube, TikTok, Instagram** (plus video metrics for **Facebook** and **Threads**, and social/creator search on **X/Twitter**).

### Surface 1: EasyKOL Web (`https://app.easykol.com`)
The full visual workspace for teams and individual marketers:

- **Creator Discovery (达人发现)**:
  - **V2 AI Smart Search (AI 智能搜索)**: `fast` (quick stored recall + background refresh), `standard` (strict criteria + realtime refresh), `beta` (product-fit & optional visual screening), `tag` (exact canonical tags), and `keyword` (exact keywords).
  - **Similar Creator Search (相似达人搜索)**: Find lookalike channels from any reference creator URL.
  - **Native Crawler Hub (原生爬虫合辑 / 全量抓取)**: Collect creators directly from platform `keyword`, `hashtag`, `bgm`/sound, `following`, `followers`, `tagged`, and `recommended_list`, plus iterative hashtag expansion and background full discovery.
  - **Immersive Single-Creator Screening Mode (沉浸式单人快筛模式)**: Rapidly review creator profiles, recent content, and metrics one by one with keyboard/quick actions to shortlist or exclude.
  - **Competitor Analysis (竞品分析)**: Discover creators who have already collaborated with or mentioned competitor brands.
  - **Brand Monitoring (品牌监控)**: Track brand mentions and creator placements across platforms.
  - **TikTok Shop Commerce Data (TikTok 电商数据)**: Explore trending TikTok Shop stores, hot products, and shoppable videos.
  - **X / Twitter & Social Search**: Search and evaluate creators across X/Twitter alongside YouTube, TikTok, and Instagram.
- **Creator Vetting & Analytics (达人评估与受众分析)**:
  - **Creator Profiles & Recent Medians**: Follower counts, engagement, stored contact emails, and recent post medians (including separate YouTube Shorts vs. long-form and Instagram Reels medians).
  - **Full Audience Demographics (`1×` / `2×` / `6×` tiers)**: Age brackets, gender split, top countries (T1/T2/T3), and suspected fake-follower rate (30-day free cache reuse at same or higher tier).
  - **Lite Audience Batch Screening (轻度/超轻度受众分析)**: Screen up to 100 TikTok, Instagram, or YouTube profiles per batch for target-market share and audience risk (`0.1` AI credit per successful uncached creator; preview, cache hits, failures, and exports are free).
  - **Fake Follower Detection (假粉检测)**: Standalone sample audit of follower/commenter authenticity.
  - **AI Video Picture & Audio Analysis (AI 视频画面与音频拆解)**: Analyze hook, pacing, spoken script, and visuals of TikTok or Instagram videos up to 20 minutes.
  - **TikTok Product-Anchor Check (TikTok 挂车检测)**: Verify whether a TikTok creator's recent posts include explicit video shopping carts.
  - **Video Comments & Country Unlock (视频评论与国家分布解锁)**: Inspect video-level comment insights and audience country breakdowns.
- **Contact & Outreach CRM (联系方式与建联管理)**:
  - **Email Unlock & Bulk Extraction**: Single-creator email lookup and bulk mixed-platform email extraction with Excel export.
  - **Project Favorites & Custom Follow-Up Stages (项目收藏夹与自定义跟进状态)**: Organize creators into projects, track outreach stages, and share read-only snapshots.
  - **Deduplication & Exclude List (自动去重与排除名单)**: Avoid contacting the same creator twice across team members or campaigns.
  - **Email Templates & Automated Follow-Up Sequences**: Multi-stage follow-up schedules (`{{nickname}}` variables).
  - **Gmail / Work Mail OAuth & Bulk Send**: Connect mailboxes and run queued personalized bulk sends with open/reply tracking.
  - **Pre-Send Email Quality Check (`email-check`)**: Detect spam/deliverability/copy risks before sending.
  - **AI Icebreakers & Reply Assist**: Draft personalized openings from creator work and analyze/negotiate replies.
- **Post-Campaign Tracking & Integrations (投放追踪与集成)**:
  - **Tracked Video Metrics & Trends**: Monitor campaign placement views, likes, comments, favorites, and shares over time (reading saved tracked data is **0 credits**).
  - **Short-Link Tracking (短链追踪)**: Free campaign link click tracking.
  - **Feishu Bitable Auto-Backfill (飞书多维表格自动回填)**: Automatically populate follower counts and median views when a creator URL is pasted or updated in Feishu Bitable.

### Surface 2: EasyKOL Browser Extension (浏览器插件)
Designed for browsing creators natively on social platforms:
- **Creator InfoCard Overlay**: Displays metrics directly on YouTube, TikTok, Instagram, and X creator pages.
- **Quick Contact & CRM Actions**: View or manually add creator emails, save creators directly into EasyKOL projects, and update follow-up stages without leaving the tab.
- **In-Page Analysis & Shortcuts**: Run single-post audience & fake-follower checks, or jump straight to Web similar-creator search and saved lists.

### Surface 3: EasyKOL Skill & External API (`easykol-skills` / `@easykol/cli`)
Designed for AI coding agents (**Codex**, **Claude Code**, **Cursor**, **OpenClaw**):
- **79 CLI Commands** via `skills/easykol/scripts/api.cjs` (Node.js 18.3+, zero npm dependencies).
- **Same Credit Pool, No Markup**: Uses your standard EasyKOL membership AI credits—identical rates to the Web app, with **quote-before-spend**, **0-result refunds**, and a **2-hour local session budget guard** (default 50 raw quota = 5 task points).
- **Your Own AI Does the Thinking**: EasyKOL supplies structured creator/video/audience/email data; your own Codex/Claude/ChatGPT handles reasoning, shortlisting, translation, and outreach copywriting at zero EasyKOL AI credit cost.
- **Explicit Boundaries**:
  - Does **not** log into social platforms to post content, send DMs, or comment/like.
  - Does **not** make final campaign budget or partnership decisions.
  - Live API commands require a host with local shell and **Node.js 18.3+** (chat-only browser UIs without shell access cannot run `api.cjs`).

---

## 2. Which Workflow Fits Your Scenario? (场景选型指南)

| Scenario | Recommended Surface / Workflow | Why |
|---|---|---|
| Exploring EasyKOL features, pricing, or onboarding | **Skill Mode 1 (Key-less Product Q&A)** | Free for everyone, no API Key, 0 credits |
| Rapid visual browsing & 1-by-1 creator screening | **Web (Immersive Mode)** + **Browser Extension** | Fast visual card review directly on creator videos/profiles |
| Finding creators who worked with competitor brands | **Web (Competitor Analysis)** | Dedicated brand/competitor collaboration index |
| Automated multi-round sourcing, filtering & Excel export | **Skill Mode 2 (`search-v2` + `search-export`)** | Cross-round deduplication, budget guard, direct XLSX output |
| Screening 20–100 creators for target market fit cheaply | **Web (`Lite Audience`)** | 0.1 AI credit per uncached creator vs. 1–6 credits for full report |
| Deep demographic & fake-follower audit on shortlisted KOLs | **Skill (`audience` / `fake-followers`)** or **Web** | 1×/2×/6× sampling with 30-day free cache reuse |
| Checking email copy risks before outreach (even on Free plan) | **Skill (`email-check --free-trial`)** | First 10 checks per account free without an API Key |
| Managing bulk outreach, OAuth mailboxes & inbox replies | **Web (`app.easykol.com/email/batchSend`)** + **Skill** | Bulk queue & OAuth run in Web; templates/records/drafts via Skill |
| Auto-filling creator metrics into a team spreadsheet | **Feishu Bitable Workflow** | Native Feishu automation triggered on URL edits |

---

## 3. Free vs. Paid Plan Matrix (免费版 vs 付费版对比)

### Domestic Plans (国内版 — RMB)

| Plan | Price | AI Credits | Email Unlocks | Skill & API Key Access | Team Collaboration |
|---|---|---|---|---|---|
| **免费个人版 (Free Personal)** | **¥0** | New signup starter trial: **3.0 credits** (valid 30 days) | Limited | **Product Q&A + 10 free `email-check --free-trial` only** (**No API Key** for live data commands) | No |
| **付费个人版 (Personal BASIC)** | **¥300 / 月** | **50 AI credits / 月** (top-up: ¥200 / +50 credits) | Unlimited | **Full API Key & all 79 Skill commands** | No |
| **付费团队版 — 小团队 (1–3 人)** | **¥2,200 / 年** | **800 AI credits / 年** | Unlimited | **Full API Key & all 79 Skill commands** | Unlimited seats, shared credits & creator pool, auto-dedupe & blocklist |
| **付费团队版 — 大团队/企业 (5+ 人，团队首选)** | **¥22,000 / 年** | **10,000 AI credits / 年** | Unlimited | **Full API Key & all 79 Skill commands** | Unlimited seats, shared credits/CRM/dedupe, dedicated WeChat support group |

*(Note: A **免费团队 (Free Team)** option exists for trialing team workspace structure, with 0 shared AI credits and no paid team quota.)*

### International Plans (海外版 — USD)

| Plan | Price | AI Credits | Skill & API Key Access | Team Collaboration |
|---|---|---|---|---|
| **Free Personal** | **$0** | New signup starter trial: **3.0 credits** (valid 30 days) | **Product Q&A + 10 free `email-check --free-trial` only** (**No API Key**) | No |
| **Plus (Personal)** | **$50 / mo** | **50 AI credits / mo** | **Full API Key & all 79 Skill commands** | No |
| **Pro (Personal)** | **$100 / mo** | **150 AI credits / mo** | **Full API Key & all 79 Skill commands** | No |
| **Team (Small)** | **$500 / yr** | **1,000 AI credits / yr** | **Full API Key & all 79 Skill commands** | Unlimited seats, shared credits & dedupe |
| **Team (Enterprise)** | **$5,000 / yr** | **11,000 AI credits / yr** | **Full API Key & all 79 Skill commands** | Unlimited seats, shared credits/CRM, dedicated support |

---

## 4. How AI Credits Work & Budget Sizing (AI 积分机制与用量估算)

- **Unified Balance**: Web, Browser Extension, and Skill/API share the exact same AI credit balance (`1 AI credit = 10 raw quota units`).
- **Always Free (0 credits)** *(once you have an API Key; `schema`/`doctor`/`product-guide` need no key)*:
  - `quota`, `parse-v2` (search prep & quote), `task` (reading saved search pages), `search-export` (XLSX export), `favorites-*` (projects, sharing, exports), `tracked-videos`, `tracked-video-trends`, crawler quotes/status/results, `audience-result`, `fake-followers-result`, and 30-day cached audience/fake-follower reports.
- **Common Paid Rates**:
  - `kol` (profile + email + medians): **0.1 AI credit** per 5 successful calls (`0.02`/call).
  - `video` (video/post metrics): **0.1 AI credit** per 5 successful calls (`0.02`/call).
  - `creator-recent-posts` / `tiktok-cart`: **0.1 AI credit** per successful query (failed = 0).
  - `emails` (bulk extraction): **0.1 AI credit** per 5 URLs (rounded up).
  - `lite-audience` (web batch): **0.1 AI credit** per successful uncached creator (10 creators = 1 credit; cache/failures = 0).
  - `video-analysis` (TikTok/IG AI video breakdown): **0.5 AI credit** per new task.
  - `similar` (lookalike search): **1.0 AI credit** per call.
  - `audience` (full demographics): **1 / 2 / 6 AI credits** for `1×` / `2×` / `6×` tiers (default `2×`; 30-day cache reuse is free).
  - `fake-followers` (standalone sample audit): **2.0 AI credits** (eligible cache reuse is free).
  - `search-v2` / `search-next` / crawlers: **Live server batch quote** (typically 1–2 task points per batch; **0-result batches refund automatically**).
  - `email-check`: First **10** checks per account free, then **0.01** task points each. `email-draft`: **0.05** task points each.

### Typical Budget Sizing
- **50 AI credits / month (Personal BASIC / Plus)**: Fits **1 individual** sourcing and vetting **~100–300 creators/month** (e.g., ~10–15 search batches + Lite Audience triage + ~10–15 full audience audits + profile/email lookups).
- **800–1,000 AI credits / year (Small Team)**: Fits a **1–3 person team** running ongoing monthly campaigns with shared creator pools and automatic team deduplication.
- **10,000–11,000 AI credits / year (Large Team / Enterprise)**: Fits **5+ person teams** running high-volume, multi-market, multi-campaign creator sourcing and outreach year-round.

---

## 5. Quick Onboarding FAQ & Support (新手常见问题与联系支持)

1. **How do I start finding creators in 5 minutes?**
   - **On Free Plan**: Sign in at `https://app.easykol.com`, install the Browser Extension, and use your 3.0 starter AI credits on Web Search / Immersive Mode. In Codex/Claude Code, install this Skill to ask workflow/pricing questions for free or run `email-check --free-trial`.
   - **On Paid / Team / Trial Plan**: Generate your API Key at `https://app.easykol.com/settings/api-docs` (or `/settings/quotaQuery`), configure it via `auth --key-stdin --email <email>`, and describe your campaign brief in natural language.
2. **Why can't I find or generate an API Key on a Free account?**
   - Personal API Key generation requires a **Paid Personal, Paid Team/Enterprise, or Trial** plan. Free Personal accounts can still use this Skill for **product/workflow Q&A** and **10 free `email-check --free-trial` checks** without an API Key.
3. **How do I avoid wasting AI credits?**
   - Always preview with `parse-v2` (free) before running `search-v2`, read all free pages with `task` before calling `search-next`, shortlist from search results before buying `audience` or `kol` enrichment, and use `Lite Audience` (`0.1` credit) to triage before running full `2×`/`6×` audits (`2`/`6` credits).
4. **How do I contact EasyKOL support or upgrade?**
   - **Upgrade / Credits**: `https://app.easykol.com/settings/quotaQuery` (or `https://app.easykol.com/skills/dashboard#quota`).
   - **Chinese Support (微信客服)**: `630443747`
   - **International Support (Email)**: `lijianmin@iftech.io`

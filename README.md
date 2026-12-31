# EasyKOL Skills

[![Agent Skills](https://img.shields.io/badge/Agent_Skills-agentskills.io-black)](https://agentskills.io/)
[![Node.js](https://img.shields.io/badge/Node.js-18.3%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Platforms](https://img.shields.io/badge/Platforms-YouTube_%7C_TikTok_%7C_Instagram-ff6b35)](#platform-support)

**English** | [简体中文](README.zh-CN.md)

The official [Agent Skill](https://agentskills.io/) for **[EasyKOL](https://app.easykol.com/settings/api-docs)** — full-workflow creator & KOL intelligence for influencer discovery, competitor research, vetting, audience audits, video analytics, outreach, and Feishu Bitable automation across **YouTube, TikTok, Instagram, and X (Twitter)**, plus **0-credit public social data across 8 platforms** (**YouTube, TikTok, Instagram, X, Threads, Reddit, Facebook, LinkedIn**). Use your own AI to analyze the returned or exported data and prepare outreach copy.

Designed for agentic coding environments (**Claude Code**, **OpenAI Codex**, **Cursor**, and any Agent Skills-compatible client). Describe what you need in natural language — your agent reads `SKILL.md`, inspects live schemas through the bundled zero-dependency script, enforces quotes and safety guards, and delivers evidence-backed answers in plain language.

[What You Can Do](#what-you-can-do) · [How It Works](#how-it-works) · [Example Prompts](#example-prompts) · [Installation](#installation) · [Runtime and Credentials](#runtime-and-credentials) · [Platform Support](#platform-support) · [Credits and Safeguards](#credits-and-safeguards) · [Skill Architecture](#skill-architecture) · [Development](#development)

---

## Start with a marketing question

Choose [discovery](skills/creator-discovery/SKILL.md), [vetting](skills/creator-vetting/SKILL.md), [competitor research](skills/competitor-research/SKILL.md), [pricing](skills/pricing-analysis/SKILL.md), [outreach](skills/outreach/SKILL.md) or [campaign review](skills/campaign-review/SKILL.md). Each method works with your own brief, links or exports. Load [EasyKOL](skills/easykol/SKILL.md) for account data and execution.

The plugin selects [eight core tools](skills/easykol/references/core-tools.md) at `/mcp/core` (`/mcp?profile=core` remains a compatible alias). Check for `account` and `discover_creators` on your server. The full catalog remains at `/mcp`. The CLI and bundled script use the same core actions.

**Upgrading from 0.9.x** — The plugin now loads eight tools. For legacy searches, X/Reddit, competitor reports, bulk email or blocklists, [connect the full catalog](skills/easykol/references/mcp-server.md) as `easykol-classic` at `https://app.easykol.com/mcp` in your client. Keep that connection off until needed. Reconnect through OAuth if prompted and check `tools/list` for `search_creators`. Resume existing tasks by ID. Never switch profiles to exceed an approved budget.

1. Compare up to eight historical keyword or tag directions in a single free `explore`. Keep unknown counts separate from confirmed zero and lower bounds.
2. Show the original brief, filters, allowed modes and total limit to the account owner for approval. A direct search still runs a paid task. Managed search is optional.
3. Read verified pages by task ID. Report how many distinct creators passed, how many lack evidence and which marketing questions need review. Use an owned project to revisit the work.

If the server lacks this profile, stop before any paid action. Core approvals apply to the specified plan. Existing API integrations keep their own budgets.

## How It Works

For new creator discovery, compare directions for free, confirm the brief and ceiling with the owner, then verify paid results. Use the [full catalog](skills/easykol/references/classic-workflows.md) for its additional operations and earlier tasks. The following overview spans both interfaces.

```text
  Describe your campaign brief in natural language
                       │
                       ▼
  ┌─────────────────────────────────────────────────────────────────────┐
  │  1. DISCOVER        AI Search V2 (5 modes) · Competitor Research ·  │
  │                     Lookalikes · Native Crawler Hub · Hashtags ·    │
  │                     Background Full Discovery · Round Dedup         │
  └────────────────────┬────────────────────────────────────────────────┘
                       ▼
  ┌─────────────────────────────────────────────────────────────────────┐
  │  2. VET & ANALYZE   Creator Profiles · Recent Posts · Work-Evidence │
  │                     Review · Audience Demographics (1×/2×/6×) ·     │
  │                     Fake-Follower Audits · TikTok Cart Checks ·     │
  │                     Video Metrics & Lite Audience Screening         │
  └────────────────────┬────────────────────────────────────────────────┘
                       ▼
  ┌─────────────────────────────────────────────────────────────────────┐
  │  3. ORGANIZE        Favorites Projects · Shareable Snapshots ·      │
  │     & EXTRACT       Excel Exports · Bulk Email Extraction ·         │
  │                     Reverse Email Lookup · Feishu Bitable Backfill  │
  └────────────────────┬────────────────────────────────────────────────┘
                       ▼
  ┌─────────────────────────────────────────────────────────────────────┐
  │  4. OUTREACH        Email Templates · Automated Follow-Up Sequences │
  │     & TRACK         Connected Senders · Personalized Bulk Sends ·   │
  │                     Open/Reply Stats · Free Tracked Video Trends    │
  └─────────────────────────────────────────────────────────────────────┘
```

### Why an Agent Skill?

- **Agent-First Execution**: Talk in plain language. Your agent runs API operations via the bundled script (or operates signed-in browser workflows when needed) and summarizes results cleanly — never dumping raw JSON or exposing secrets.
- **Progressive Disclosure**: A concise [`SKILL.md`](skills/easykol/SKILL.md) (plus [`agents/openai.yaml`](skills/easykol/agents/openai.yaml)) routes requests to focused reference guides in [`skills/easykol/references/`](skills/easykol/references/), keeping agent context lean while preserving exact rules for billing, pagination, API/browser cooperation, and safety.
- **Self-Describing Runtime**: The bundled `api.cjs` exposes `schema --compact [--filter <term>]`, `schema --all`, `schema <cmd>`, `exit-codes`, and `doctor` (with self-healing flag hints on errors), so agents always verify exact parameters instead of guessing flags.
- **Zero-Dependency Portability**: Ships a self-contained Node.js script (`scripts/api.cjs`). No global CLI install, no npm login, and no external `node_modules` required.

---

## What You Can Do

### 1. Multi-Mode Creator Discovery & Deduplicated Search Rounds

Turn any campaign brief into a vetted creator shortlist across YouTube, TikTok, and Instagram using V2 intelligent search ([search modes](skills/easykol/references/search-modes.md), [filters](skills/easykol/references/search-filters.md), [continuation rules](skills/easykol/references/pro-pagination.md)):

| Mode | Best For | Pipeline Behavior | Default Batch Target |
|------|----------|-------------------|---------------------:|
| `fast` *(default)* | Quick shortlists and initial exploration | Stored-data recall + text relevance + background refresh | 40 |
| `standard` | Production sourcing with strict criteria | Profile relevance + realtime refresh & hard-filter recheck | 30 |
| `beta` | Product-fit & visual screening briefs | Product & consumer-audience fit + optional visual screening | 30 |
| `tag` | Exact canonical tag recall | Explicit tags without AI rewriting (`historical` or `realtime`) | 40 / 30 |
| `keyword` | Exact keyword recall | Explicit keywords without AI rewriting (`historical` or `realtime`) | 40 / 30 |

- **Precision Filtering**: Filter by platform, creator region & language (including `--excluded-regions`), follower range, average or median views/likes, recent publishing window, content taxonomy (`main-category` / `sub-category`), tone, format/scene tags, face-on-camera / faceless (`--faceless`), voice-over / persona attributes (`--voice-over`, `--is-couple`, `--has-kids`, `--has-pets`, `--is-vertical`, `--is-lifestyle-mix`), contact availability, TikTok Shop presence, TikTok post-level product anchors (`--has-video-cart`), Amazon Partner status, and topic exclusions.
- **X (Twitter) & Reddit Creator Search API**: Run semantic Smart or Keyword searches on X and Reddit (`x-search-pricing`, `x-search`, `x-search-result`, `x-search-reddit-page`, `x-search-reddit-export`, `x-search-history`, `x-search-project-status`, `x-search-favorite`, [guide](skills/easykol/references/x-search.md)) and save X creators directly into EasyKOL projects (`favorites-list --platform TWITTER`).
- **Hosted Remote MCP Server (OAuth 2.1)**: Connect Claude, Cursor, Codex, VS Code, or any Streamable HTTP MCP client directly to **`https://app.easykol.com/mcp/core`** (8 core tools with server-frozen budgets & inventory exploration; optional full 103-tool catalog remains at **`https://app.easykol.com/mcp`** with 4 zero-credit MCP `resources`, JSON-RPC 2.0 batch support, RFC 9728/8414/7591/7009 discovery + PKCE `S256` OAuth 2.1 or API Key, [guide](skills/easykol/references/mcp-server.md)) with zero local installation. Also ships `.mcp.json`, `.cursor-plugin/`, `.codex-plugin/`, and `.claude-plugin/` manifests.
- **Viral Outlier Posts, Batch Lite Audience & Campaign Ops**: Spot viral breakout posts (`creator-recent-posts --compact --min-outlier 2.5` with `outlierMultiple` vs `medianViewBaseline`), batch-vet up to 100 mixed YT/TT/IG creators at 0.1 credit/creator (`lite-audience-*`), mine video comment pain-points & TikTok commenter countries (`video-comments-*`, `tiktok-comment-country*`), manage team exclusion blocklists (`exclude-list-*`), track UTM campaign short links (`short-link*`), read brand monitoring reports (`brand-monitor*`), and inspect trending TikTok Shop products/videos (`tiktok-shop-hot-*`).
- **Cross-Search Deduplication & Auto-Fill**: One `searchRoundId` tracks a campaign brief across multiple keywords, tags, angles, or modes. Specify `--target` and `--max-batches` to read free stored pages first and continue batch-by-batch without returning duplicate accounts.
- **Lookalike Discovery**: Pass any reference creator URL to `similar` to find channels with comparable content and audience positioning.
- **Competitor Research**: Reverse-search a competitor brand, product, official website/App Store link, or brief across TikTok, Instagram, and YouTube (`competitor-research-*`, [guide](skills/easykol/references/competitor-research.md)) — returns original matched posts, disclosure categories (`disclosed`, `signal`, `mention`), commercial evidence quotes, creator summaries, contact channels, project shortlisting, and the native web report link (`webUrl`).

### 2. Native Crawler Hub & Background Full Discovery

When you want creators pulled directly from a specific platform source rather than general search ([crawler guide](skills/easykol/references/crawlers.md)):

- **Native Platform Sources**: Collect creators from Instagram (`keyword`, `hashtag`, `following`, `followers`, `tagged`, `recommended_list`), TikTok (`keyword`, `hashtag`, `bgm`/sound, `following`, `followers`), and YouTube (`keyword`).
- **Iterative Hashtag Expansion**: Discover co-occurring hashtags around a seed TikTok or Instagram hashtag and collect creators under selected tags round by round.
- **Background Full Discovery**: Launch high-coverage background keyword or hashtag crawls (`full-discovery-*`) with live quotes, saved task IDs, progress polling, and paged results.

### 3. Creator Vetting, Audience Audits & Work-Evidence Review

Evaluate whether a creator actually fits your brand before spending outreach effort ([creator lookup](skills/easykol/references/creator-lookup.md), [match review](skills/easykol/references/creator-match-review.md), [workflows](skills/easykol/references/creator-workflows.md)):

- **Profile & Recent Posts**: Pull current follower counts, average/median performance, stored contact info, and up to 60 stored recent posts (with optional `--content-type videos|shorts|reels` filtering).
- **8-Platform 0-Credit Social Data API**: Query live public profiles, bio links/contacts, and bounded recent works across **YouTube, Instagram, TikTok, X (`x/user`, `x/tweets`), Threads, Reddit, Facebook, and LinkedIn** at **0 AI credits** (`social-data-limits` / `social-data`, [guide](skills/easykol/references/social-data.md)).
- **Evidence-Grounded Match Reviews**: Verify what creators actually make, show, or use by citing returned post evidence — separating demonstrated fit from missing/unverified requirements.
- **Lite Audience Batch Screening (`0.1` credit/creator)**: Screen up to 100 mixed TikTok, Instagram, and YouTube profiles via `lite-audience-*` ([Lite Audience guide](skills/easykol/references/lite-audience.md)) for target-market share and audience risk, with free Excel export.
- **Audience Demographics & Fake-Follower Audits**: Inspect age brackets (`under18`, `18–25`, `25–45`, `above45`), gender split, top audience countries with T1/T2/T3 tiers, and suspected fake-follower rate. Supports **1× / 2× / 6×** sample tiers, 30-day free cache reuse at the same or higher tier, standalone fake-follower reports, and async resumption by task ID.
- **TikTok Product-Anchor Checks**: Verify whether a TikTok creator's stored recent posts contain explicit video shopping carts (`tiktok-cart`).

### 4. Contact Discovery & Bulk Email Extraction

- **Single-Creator Contact**: Retrieved directly alongside profile metrics via `kol`.
- **Reverse Lookup by Email**: Find stored YouTube, TikTok, Instagram, or X (`TWITTER`) creator accounts linked to an exact contact email (`creators-by-email`).
- **Bulk Email Extraction**: Submit mixed-platform lists of YouTube, TikTok, and Instagram profile URLs (`emails`) to asynchronously extract contacts and receive a downloadable Excel report.

### 5. Video Metrics & Tracked Placements

- **Cross-Platform Post & Video Metrics**: Fetch title, views, likes, comments, shares (and Instagram's distinct Repost metric), publish date, and author stats for **YouTube, TikTok, Instagram, Facebook, and Threads** (`video`).
- **Free Tracked Placement Reads**: Query your already-tracked campaign videos by placement tag, platform, creator name, or date range and inspect historical performance trends at **0 credits** ([tracked videos guide](skills/easykol/references/tracked-videos.md)).

### 6. Favorites, Sharing, Excel Export & Feishu Bitable Automation

- **Favorites & Read-Only Snapshots**: Create/rename EasyKOL projects, add or remove creators by stable ID (including `TWITTER`), share workspace or public read-only snapshots, inspect custom export fields (`favorites-export-columns`), and export Excel files from search tasks (`search-export`, with optional `--include-emails`) or favorite lists (`favorites-export`, with optional `--columns` / `--columns-file`).
- **Feishu Bitable Auto-Backfill**: Let your agent configure a native Feishu Bitable automation (via the official `lark-cli` and scoped browser device approval) so pasting or updating a creator URL in a table automatically backfills follower count, median views, and metrics into that row ([Feishu workflow guide](skills/easykol/references/feishu-workflow.md)).

### 7. Email Outreach & Connected Mailboxes

Manage end-to-end creator outreach with strict authorization boundaries ([API email guide](skills/easykol/references/email.md), [web mailbox guide](skills/easykol/references/email-web.md)):

- **Full Mailbox & Outreach API**: Read synced inbox messages, stats, and threads (`email-inbox-*`), trigger mailbox sync, manage saved drafts (`email-draft-*`), upload R2 attachments (`email-attachment-*`), submit idempotent bulk batches (`email-batch-*`), manage auto/follow-up send plans (`email-plans-*`), and update outreach conversation stages/tags (`email-stages-*`, `email-conversation-stage-set`).
- **Import recipients** from a spreadsheet or email list into the web Batch Send table. See [supported columns and import steps](skills/easykol/references/email-web.md#import-a-recipient-list).
- **Analyze and write with your own AI**. Use the creator data, sending records and synced replies from EasyKOL to prepare outreach or review responses in your own AI tool.
- **Templates & Follow-Up Sequences**: Read, create, and update outreach templates (`{{nickname}}`) and multi-stage automated follow-up schedules via `/external/v1/email`.
- **Senders, Bulk Delivery & Inbox**: Manage connected mailboxes, send single emails, inspect delivery records, and operate EasyKOL web workflows for personalized bulk sending, send-plan tracking, open/reply analytics, inbox handling, and OAuth authorization.
- **Draft vs. Send Separation**: Drafting, reviewing, or previewing copy never modifies live templates or sends mail. Real sends and schedule changes require verified user authorization, and uncertain sends are never auto-retried.

---

## Example Prompts

Once installed, talk to your agent naturally — no commands to memorize:

```text
Find 40 US YouTube cycling and bike-fit creators with 20k–500k subscribers and at least 10k average views.
```

```text
Run a beta search on Instagram for skincare creators who fit a sensitive-skin serum launch, then export the results to Excel with emails included.
```

```text
Collect creators posting under #ceramics on Instagram and suggest related hashtags for a second round.
```

```text
Check this TikTok creator's profile, recent posts, whether they have video shopping carts, and run a 2x audience analysis: https://www.tiktok.com/@example
```

```text
Break down the hook, pacing, and script of this Instagram Reel and translate the spoken copy into Chinese: https://www.instagram.com/reel/example/
```

```text
Show my tracked campaign videos tagged "Q4 Launch" and summarize their view trends over time.
```

```text
Set up a Feishu Bitable automation on this table so pasting a creator URL automatically fills follower count and median views.
```

```text
Draft a 3-step outreach sequence for our creator shortlist and show me a preview before saving anything to EasyKOL.
```

---

## Platform Support

| Capability | YouTube | TikTok | Instagram | X (Twitter) | Threads / Reddit / Facebook / LinkedIn |
|------------|:-------:|:------:|:---------:|:-----------:|:--------------------------------------:|
| V2 Intelligent Search (`fast` / `standard` / `beta` / `tag` / `keyword`) | ✅ | ✅ | ✅ | — | — |
| X & Reddit Creator Search (`x-search*`) | — | — | — | ✅ | Reddit |
| Competitor Research (`competitor-research-*`) | ✅ | ✅ | ✅ | — | — |
| 0-Credit Live Public Social Data (`social-data`) | ✅ (5) | ✅ (4) | ✅ (3) | ✅ (`x/user`, `x/tweets`) | ✅ (3 each) |
| Lookalike Discovery (`similar`) | ✅ | ✅ | ✅ | — | — |
| Native Crawler Hub (`keyword` / `hashtag` / `bgm` / network) | Keyword | Keyword, Hashtag, BGM, Following, Followers | Keyword, Hashtag, Following, Followers, Tagged, Recommended | — | — |
| Hashtag Expansion & Background Full Discovery | Full Keyword | ✅ | ✅ | — | — |
| Creator Profile & Recent Posts (`kol` / `creator-recent-posts`) | ✅ | ✅ | ✅ | Basic `kol` | — |
| [Lite Audience screening (`lite-audience-*`)](skills/easykol/references/lite-audience.md) | ✅ | ✅ | ✅ | — | — |
| Audience Demographics, Fake-Follower Audit & Comment Mining | ✅ | ✅ | ✅ *(limited fake-rate sample)* | — | — |
| TikTok Shop Hot Lists & Post-Level Video Cart Checks | — | ✅ | — | — | — |
| Bulk Email Extraction & Reverse Email Lookup | ✅ | ✅ | ✅ | Reverse lookup (`creators-by-email`) | — |
| Video / Post Metrics (`video`) | ✅ | ✅ | ✅ | — | Facebook / Threads |
| Tracked Placement Reads & Trends (`tracked-videos*`) | ✅ | ✅ | ✅ | — | — |
| Favorites, Excel Export, Feishu Backfill & Email Outreach | ✅ | ✅ | ✅ | ✅ Favorites API & Web | — |

See [`skills/easykol/references/platform-support.md`](skills/easykol/references/platform-support.md) for field-level notes and verification boundaries.

---

## Installation

**Install the Skill and Remote MCP together (Node.js 20+, recommended)**

```sh
npx -y easykol-agent@latest setup
```

Add `--clients codex,claude,cursor` to pick targets, `--dry-run` to preview, `status --json` to inspect local files and OAuth discovery, `prepare --json` to update managed bundles without downgrading or overwriting edits, or `uninstall` to remove managed entries only.

You can also install directly from GitHub using [`npx skills`](https://skills.sh/) or the Claude Code plugin marketplace.

### Option 1: `npx skills` CLI

The `--skill easykol` commands below install the tool entry point only. Install any of the six marketing skills independently. This Codex example accepts `creator-discovery`, `creator-vetting`, `competitor-research`, `pricing-analysis`, `outreach` or `campaign-review`. The plugin bundles all seven skills.

```bash
npx skills add https://github.com/iftechio/easykol-skills --skill creator-discovery --agent codex
```

#### Claude Code

```bash
npx skills add https://github.com/iftechio/easykol-skills --skill easykol --agent claude-code
```

#### OpenAI Codex

```bash
npx skills add https://github.com/iftechio/easykol-skills --skill easykol --agent codex
```

#### Cursor

```bash
npx skills add https://github.com/iftechio/easykol-skills --skill easykol --agent cursor
```

#### Universal / Interactive

```bash
npx skills add https://github.com/iftechio/easykol-skills --skill easykol
```

### Option 2: Claude Code Plugin Marketplace

```bash
claude plugin marketplace add https://github.com/iftechio/easykol-skills
claude plugin install easykol@easykol
```

### Updating

Re-run the install command from the same GitHub source to update `SKILL.md`, all `references/`, and the bundled `scripts/api.cjs` together.

> **Host Requirement:** Works in agentic environments with local shell and Node.js 18.3+ access (Claude Code, Codex, Cursor, etc.). Browser-only chat environments without Node.js cannot execute the bundled API script.

---

## Runtime and Credentials

Install the Skill only. It ships [`skills/easykol/scripts/api.cjs`](skills/easykol/scripts/api.cjs), a self-contained, zero-dependency API transport requiring only **Node.js 18.3+**. No global `easykol` command, npm package installation, npm publication, or npm login is needed.

### Setup

1. **Get your EasyKOL API Key** from [app.easykol.com/settings/quotaQuery](https://app.easykol.com/settings/quotaQuery).
2. **Ask your agent to configure credentials** (or run the bundled script yourself). Existing `~/.easykol/config.json` (or `EASYKOL_CONFIG_DIR`) credentials and saved search journals are automatically reused:

   ```bash
   # Pass your key via stdin so it never appears in shell history or prompts
   printf '%s' "$EASYKOL_API_KEY" | node "<skill-dir>/scripts/api.cjs" auth --key-stdin --email you@example.com
   ```

3. **Verify connectivity and balance**: Ask your agent to run `doctor` and `quota` via the bundled script.

> **Security:** Never put a real API key in a command-line argument, shared prompt, log, or source file. API requests authenticate with `ek-api-key` and `ek-api-email`.

- **Feishu Bitable automation** supports a dedicated browser device-approval flow (`scripts/feishu-workflow.cjs`) so first-time setup does not require manually pasting a general API key.
- **Browser mailbox setup & optional web UI workflows** (such as OAuth/SMTP mailbox connection binding or spreadsheet table paste) operate through your signed-in EasyKOL browser session and do not require API key setup when used alone.

The separate [`cli/`](cli/) package remains available for optional manual CLI usage; the Skill does not install or depend on it. An npm release may lag this repository — always use the bundled script for the full capabilities documented in this Skill.

---

## Credits and Safeguards

EasyKOL Skills bills against your standard EasyKOL membership credits — the same balance as the web app.

### Cost Overview

| Category | Cost | Operations |
|----------|------|------------|
| **Always Free** | **0 credits** | `doctor`, `auth`, `quota`, `budget-*`, `schema`, `exit-codes`, `social-data*` (8-platform public data), `parse-v2` (search prep & quote), `task` (stored pages), `search-export`, `favorites-*` (projects, sharing, Excel export), `tracked-videos*`, crawler/competitor/comment/lite-audience quotes/status/results/exports, `similar-result`, `emails-result`, `audience-result`, `fake-followers-result`, `short-link*`, `brand-monitor*`, `tiktok-shop-hot-*`, mailbox inbox/drafts/batches/stages, eligible 30-day cached reports |
| **Search & Crawlers** | **Live server quote** | `search-v2`, `search-next`, `source-discovery-submit`, `hashtag-discovery-submit`, `full-discovery-submit` (zero-result search batches refund at settlement) |
| **Creator & Video Lookups** | **0.1 AI credits** | `kol` (per 5 calls), `video` (per 5 calls), `emails` (per 5 URLs, rounded up), `creator-recent-posts` (per query), `tiktok-cart` (per query), `creators-by-email` (per returned creator; 0 matches free) |
| **Audience & Lookalikes** | **1 – 6 AI credits** | `similar` (**1**), `fake-followers` (**2**), `audience` (**1 / 2 / 6** for 1× / 2× / 6× tiers; default 2×) |
| **Lite Audience** | **Live quote** | When billing is enabled, a successful new result costs **0.1 AI credits**. Ten cost **1 credit**. Preview, cache hits, failures and existing results and exports are free. |

See [`skills/easykol/references/quota-heuristics.md`](skills/easykol/references/quota-heuristics.md) for complete billing rules.

### Built-in Safety & Cost Controls

- **Quote-Before-Spend & Session Budget Guard**: Paid searches run a free preparation & quote step first. A rolling 2-hour session guard defaults to **50 raw quota (5 task points)** — exceeding it returns exit code `8` so the agent pauses and asks for explicit approval before continuing.
- **Idempotent Recovery**: Stable idempotency keys and local request journals (`~/.easykol/search-tasks/`) let the agent safely recover timed-out searches and async reports without double-charging.
- **Work-Evidence Honesty**: Unsupported filters, missing metrics, and unverified attributes stay clearly marked as unverified instead of being guessed or silently dropped.
- **Strict Action Boundaries**: Live email sends, automatic follow-up schedule changes, and project deletions require verified user authorization; uncertain email sends are never retried automatically.

---

## What This Skill Does Not Do

- Post content, send DMs, or interact directly with social media platforms
- Make final campaign-budget, pricing, or partnership decisions on your behalf
- Run API operations in chat-only environments that lack local Node.js execution

---

## Skill Architecture

Follows the open [Agent Skills specification](https://agentskills.io/specification):

```text
easykol-skills/
├── .claude-plugin/marketplace.json      # Claude Code plugin marketplace manifest
├── plugins/easykol/                     # Plugin wrapper (plugin.json + skill symlink)
├── skills/creator-discovery/
├── skills/creator-vetting/
├── skills/competitor-research/
├── skills/pricing-analysis/
├── skills/outreach/
├── skills/campaign-review/
├── skills/easykol/
│   ├── SKILL.md                         # Core agent instructions & intent routing table
│   ├── scripts/
│   │   ├── api.cjs                      # Bundled, dependency-free API transport (Node 18.3+)
│   │   ├── feishu-workflow.cjs          # Feishu Bitable backfill setup helper
│   │   ├── feishu-easykol-auth.cjs      # Scoped EasyKOL device authorization for Feishu
│   │   └── verify-post-citations.cjs    # Creator work-evidence citation checker
│   └── references/                      # Progressive-disclosure domain guides
│       ├── core-tools.md
│       ├── classic-workflows.md
│       ├── search-modes.md              # V2 search modes, search rounds & recovery
│       ├── search-filters.md            # Platform-specific search & export flags
│       ├── pro-pagination.md            # Stored-page reads & serial batch continuation
│       ├── crawlers.md                  # Native crawler hub, hashtag expansion & full discovery
│       ├── creator-lookup.md            # Recent posts & exact email-to-creator lookup
│       ├── creator-match-review.md      # Evidence-grounded creator evaluation rubric
│       ├── creator-workflows.md         # Favorites, sharing, fake-followers & TikTok carts
│       ├── video-analysis.md            # AI video content analysis for TikTok & Instagram
│       ├── tracked-videos.md            # Free reads of tracked placements & metric trends
│       ├── email.md                     # Email API: templates, follow-ups, senders & records
│       ├── email-web.md                 # Web mailbox: bulk sends, stats, inbox & OAuth
│       ├── feishu-workflow.md           # Feishu Bitable auto-backfill setup & conflict checks
│       ├── platform-support.md          # Platform matrix & verification boundaries
│       ├── quota-heuristics.md          # Detailed credit rates & session budget rules
│       ├── async-tasks.md               # Async polling & timeout recovery patterns
│       └── error-codes.md               # Exit codes (0–8) & error envelope handling
├── cli/                                 # Shared TypeScript source & optional standalone CLI
├── docs/api.md                          # External REST API endpoint reference
└── evals/                               # Skill evaluation cases
```

---

## Development

The bundled script (`skills/easykol/scripts/api.cjs`) is compiled from shared TypeScript source in [`cli/src/`](cli/src/). Its standalone Skill entry intentionally omits npm self-install and upgrade commands.

After modifying source code under `cli/src/`:

```bash
cd cli
npm ci
npm run build:skill
npm run typecheck
npm run test:skill
```

Commit the regenerated `skills/easykol/scripts/api.cjs` alongside source changes (CI verifies that the committed bundle matches source). End users installing only the Skill do not need any of these development dependencies.

For manual CLI usage and REST endpoint details, see [`cli/README.md`](cli/README.md) and [`docs/api.md`](docs/api.md). See the [HTTP and business status codes](skills/easykol/references/error-codes.md#external-api-response-status-codes) for response handling.

---

## License

[MIT](LICENSE)

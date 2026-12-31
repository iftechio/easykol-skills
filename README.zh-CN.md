# EasyKOL Skills

[![Agent Skills](https://img.shields.io/badge/Agent_Skills-agentskills.io-black)](https://agentskills.io/)
[![Node.js](https://img.shields.io/badge/Node.js-18.3%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Platforms](https://img.shields.io/badge/Platforms-YouTube_%7C_TikTok_%7C_Instagram-ff6b35)](#平台支持矩阵)

[English](README.md) | **简体中文**

**[EasyKOL](https://app.easykol.com/settings/api-docs)** 官方 [Agent Skill](https://agentskills.io/) —— 面向海外达人营销全链路的 AI 技能包，覆盖 **YouTube、TikTok、Instagram、X (Twitter)** 达人发现、按竞品反查、账号背调、受众与假粉数据、视频指标、名单导入导出、批量建联邮件以及飞书多维表格自动回填，并内置 **8 平台 0 积分免费社媒基础数据 API**（**YouTube、TikTok、Instagram、X、Threads、Reddit、Facebook、LinkedIn**）。

专为 Agent 编程与协作环境打造（支持 **Claude Code**、**OpenAI Codex**、**Cursor** 及所有兼容 Agent Skills 规范的客户端）。你只需用自然语言描述业务需求，Agent 会自动阅读 `SKILL.md`、通过内置零依赖脚本查询实时接口与报价、严格执行预算与安全护栏，把可核验的数据交给你自己的 AI 分析，或先导出再分析。

[核心能力](#核心能力) · [工作原理](#工作原理) · [常用指令示例](#常用指令示例) · [快速安装](#快速安装) · [运行环境与凭据配置](#运行环境与凭据配置) · [平台支持矩阵](#平台支持矩阵) · [计费与安全护栏](#计费与安全护栏) · [技能架构](#技能架构) · [二次开发](#二次开发)

---

## 从营销问题开始

按需选择[达人发现](skills/creator-discovery/SKILL.md)、[筛选与背调](skills/creator-vetting/SKILL.md)、[竞品研究](skills/competitor-research/SKILL.md)、[报价分析](skills/pricing-analysis/SKILL.md)、[建联](skills/outreach/SKILL.md)或[投放复盘](skills/campaign-review/SKILL.md)。这六种方法都能直接分析你提供的需求、链接或表格。需要查数据、操作项目时，再用 [EasyKOL](skills/easykol/SKILL.md)。

插件默认通过 `/mcp/core`（兼容 `/mcp?profile=core`）提供[八个核心工具](skills/easykol/references/core-tools.md)。先检查服务端是否列出 `account` 和 `discover_creators`。完整工具目录保留在 `/mcp`。CLI 和内置脚本也使用同一套核心操作。

**从 0.9.x 升级**后，插件默认只加载八个工具。需要继续旧搜索、检索 X 或 Reddit、查看竞品报告、群发邮件或管理黑名单时，在客户端按[完整目录接入说明](skills/easykol/references/mcp-server.md)将 `https://app.easykol.com/mcp` 单独配置为 `easykol-classic`，按需启用。若提示登录，重新完成 OAuth 授权。确认 `tools/list` 有 `search_creators` 后按原任务 ID 继续。不可切换入口绕过已批准的预算。

1. 一次免费探测最多八个关键词或标签方向，分别看确切命中、下限和未知。
2. 把原始需求、硬条件、可选模式和总预算交由账号本人确认。直查也会创建付费任务，托管搜索按需选用。
3. 根据任务 ID 读取核验分页，分别报告去重后的合格人数、证据不足人数及待复核的营销判断。绑定自己的项目后可以跨会话继续查看。

若服务端尚未支持核心工具，暂停付费操作。核心预算只约束对应方案，旧版接口仍有独立的预算流程。

## 工作原理

新找人任务先免费比较方向，由账号本人核对条件、批准预算，再付费搜索并核验结果。扩展操作和已有任务参见[完整工具说明](skills/easykol/references/classic-workflows.md)。下图汇总了两套入口的能力。

```text
  用自然语言描述你的找人 / 背调 / 建联需求
                       │
                       ▼
  ┌─────────────────────────────────────────────────────────────────────┐
  │  1. 多渠道发现      AI 智能搜索 V2（5 种模式）· 按竞品反查达人 ·     │
  │                     相似达人推荐 · 爬虫合辑 · 标签裂变 · 后台全量抓取│
  └────────────────────┬────────────────────────────────────────────────┘
                       ▼
  ┌─────────────────────────────────────────────────────────────────────┐
  │  2. 画像与受众      达人档案 · 近期作品 · 作品证据核验 ·             │
  │                     受众画像（1×/2×/6×）· 假粉检测 · TikTok 挂车核验 ·│
  │                     视频指标查询 · 超轻度受众初筛                   │
  └────────────────────┬────────────────────────────────────────────────┘
                       ▼
  ┌─────────────────────────────────────────────────────────────────────┐
  │  3. 沉淀与提效      项目收藏管理 · 只读快照分享 · Excel 导出 ·       │
  │                     批量提取邮箱 · 邮箱反查达人 · 飞书多维表格回填   │
  └────────────────────┬────────────────────────────────────────────────┘
                       ▼
  ┌─────────────────────────────────────────────────────────────────────┐
  │  4. 建联与复盘      邮件模板 · 自动跟进序列 · 发件邮箱管理 ·         │
  │                     个性化群发与追踪 · 已跟踪投放视频免费读趋势     │
  └─────────────────────────────────────────────────────────────────────┘
```

### 为什么做成专业 Agent Skill？

- **Agent-First 交互**：用户只需用自然语言提需求，Agent 自动调用内置脚本（或在需要时操作已登录的网页端工作流），用直白结果汇报，绝不倾倒原始 JSON 或泄露凭据。
- **渐进式披露（Progressive Disclosure）**：精简的 [`SKILL.md`](skills/easykol/SKILL.md) 负责路由与核心规范，按需加载 [`skills/easykol/references/`](skills/easykol/references/) 下的专题文档，既节省上下文窗口，又保证计费、分页和安全边界准确无误。
- **接口自描述**：内置脚本 `api.cjs` 提供 `schema --compact [--filter <词>]`、`schema --all`、`schema <cmd>`、`exit-codes` 和 `doctor`（参数写错时自动返回合法参数提示），Agent 始终查询真实参数定义，不靠猜参数。
- **零外部依赖**：仅需 Node.js 18.3+，无需全局安装 CLI、无需登录 npm，也不依赖额外的 `node_modules`。

---

## 核心能力

### 1. 多模式智能找达人 & 同一需求跨轮去重

将自然语言 Brief 转化为精准达人名单，覆盖 YouTube、TikTok、Instagram（详见 [搜索模式](skills/easykol/references/search-modes.md)、[筛选条件](skills/easykol/references/search-filters.md)、[续批规则](skills/easykol/references/pro-pagination.md)）：

| 模式 | 适用场景 | 执行机制 | 单批目标数 |
|------|----------|----------|-----------:|
| `fast` *（默认）* | 快速出首批名单、初步探词 | 库存召回 + 文本相关性 + 交付后后台刷新 | 40 |
| `standard` | 正式项目找人、严格硬条件过滤 | 达人画像相关性 + 实时刷新与硬条件复核 | 30 |
| `beta` | 带货匹配、产品适配与视觉筛选 | 产品/目标受众适配 + 可选视觉筛选 | 30 |
| `tag` | 指定标准标签召回 | 按明确标签检索，不改写（支持 `historical` / `realtime`） | 40 / 30 |
| `keyword` | 指定精确关键词召回 | 按明确关键词检索，不改写（支持 `historical` / `realtime`） | 40 / 30 |

- **精细化筛选**：支持平台、地区（含排除地区 `--excluded-regions`）、语言、粉丝区间、均播/中位数播放或点赞、近期活跃天数、内容分类（一级/二级类目）、内容风格与场景标签、出镜/不出镜（`--faceless`）、配音与人设属性（`--voice-over`、`--is-couple`、`--has-kids`、`--has-pets`、`--is-vertical`、`--is-lifestyle-mix`）、有联系方式、TikTok Shop 橱窗、TikTok 视频挂车锚点（`--has-video-cart`）、Instagram 亚马逊联盟标识及排除词。
- **X (Twitter) 与 Reddit 搜达人 API**：通过 `x-search-pricing`、`x-search`、`x-search-result`、`x-search-reddit-page`、`x-search-reddit-export`、`x-search-history`、`x-search-project-status`、`x-search-favorite` 直接检索 X / Reddit 达人、翻页导出并收藏到项目（详见 [X 搜达人 API 文档](skills/easykol/references/x-search.md)），支持 `favorites-list --platform TWITTER`。
- **Hosted Remote MCP Server（OAuth 2.1）**：支持在 Claude、Cursor、Codex、VS Code 等客户端零安装直连默认精简入口 **`https://app.easykol.com/mcp/core`**（8 个核心工具，含免费库存探测与服务端预算审批；完整 103 工具目录保留在 **`https://app.easykol.com/mcp`**，含 4 个 0 积分 MCP `resources`、JSON-RPC 2.0 批量请求、RFC 9728/8414/7591/7009 自动发现 + PKCE `S256` 一键授权或 API Key，并内置 `.mcp.json`、`.cursor-plugin/`、`.codex-plugin/` 与 `.claude-plugin/` 多端清单，详见 [Remote MCP 接入文档](skills/easykol/references/mcp-server.md)）。
- **爆款异常值识别、批量轻度受众与全链路运营 API**：`creator-recent-posts` 支持返回 `medianViewBaseline` 与单帖爆款倍数 `outlierMultiple`（支持 `--compact` 省 Token 与 `--min-outlier 2.5` 只看爆款），支持 0.1 积分/人的 100 人跨平台批量超轻度受众初筛（`lite-audience-*`）、视频评论痛点挖掘与 TikTok 评论者国家分布（`video-comments-*`、`tiktok-comment-country*`）、账号/团队去重黑名单（`exclude-list-*`）、UTM 转化追踪短链（`short-link*`）、品牌舆情报告读取（`brand-monitor*`）及 TikTok Shop 热销商品/带货视频榜（`tiktok-shop-hot-*`）。
- **同一需求跨轮去重与自动补人**：自动维护 `searchRoundId`，同一需求换关键词、标签、模式或补充方向时自动排除已交付账号；配合 `--target` 与 `--max-batches` 先免费读完已有分页，人数不足时按预算逐批补足，绝不放宽硬条件。
- **相似达人推荐（Lookalike）**：提供任意对标达人主页链接，通过 `similar` 异步挖掘同类型相似创作者。
- **按竞品反查合作达人（Competitor Research）**：输入竞品品牌、产品词、官网/应用商店链接或 Brief，反查 TikTok、Instagram、YouTube 上的相关作品（`competitor-research-*`，详见 [按竞品文档](skills/easykol/references/competitor-research.md)），直接返回原帖链接、公开合作/合作迹象/普通提及分类、商业证据原文、达人汇总、联系方式核查、一键加入项目以及网页报告直达链接（`webUrl`），与网页版同价（10 / 20 / 30 AI 积分）。

### 2. 爬虫合辑与后台全量抓取

当你希望直接从平台原生页面数据源采集达人，而非仅做常规搜索时（详见 [爬虫合辑文档](skills/easykol/references/crawlers.md)）：

- **原生数据源采集**：
  - **Instagram**：关键词、话题标签（Hashtag）、关注列表、粉丝列表、被标记帖子（Tagged）、推荐列表
  - **TikTok**：关键词、话题标签、BGM 音乐、关注列表、粉丝列表
  - **YouTube**：关键词
- **话题标签裂变（Hashtag Expansion）**：基于种子 TikTok / Instagram Hashtag 自动发现高频共现标签，按轮次选择扩展标签继续采集达人。
- **后台全量抓取**：支持关键词/标签后台全量抓取（`full-discovery-*`），先看实时报价再提交，提供任务列表、进度查询与分页结果读取。

### 3. 达人背调、受众假粉分析与作品证据核验

在建联和付费投放前，用真实作品和受众数据做判断（详见 [库存查询](skills/easykol/references/creator-lookup.md)、[匹配核验规范](skills/easykol/references/creator-match-review.md)、[达人工作流](skills/easykol/references/creator-workflows.md)）：

- **档案与近期作品**：一键获取粉丝数、均播/中位数表现、公开联系方式，以及最多 60 条近期库存作品（支持 `--content-type videos|shorts|reels` 按类型筛选，自动区分 YouTube Shorts 与长视频）。
- **8 平台 0 积分社媒基础数据 API**：通过 `social-data-limits` / `social-data` 实时查询 **YouTube、Instagram、TikTok、X（`x/user`、`x/tweets`）、Threads、Reddit、Facebook、LinkedIn** 公开主页、Bio 联系方式与近期公开作品，**全程 0 AI 积分**（详见 [8 平台免费社媒数据文档](skills/easykol/references/social-data.md)）。
- **作品证据驱动的推荐审查**：要求 Agent 基于 EasyKOL 返回的真实作品与数据给出判断，明确区分“已证实匹配”“证据不足待核”和“未验证条件”，杜绝空口编造。
- **受众画像与假粉检测**：查看受众年龄分布（18 岁以下 / 18–25 / 25–45 / 45+）、性别比例、核心受众国家（含 T1/T2/T3 分级）与疑似假粉率；支持 **1× / 2× / 6×** 三档采样规模、30 天同档或更高档报告免费复用、独立假粉报告以及异步任务断点查询。
- **超轻度受众批量初筛（`0.1` 积分/人）**：通过 `lite-audience-*`（详见 [超轻度受众分析文档](skills/easykol/references/lite-audience.md)）批量初筛最多 100 位 **TikTok、Instagram、YouTube** 混合平台达人的受众地区、目标市场占比和风险，支持免费导出 Excel。
- **TikTok 视频挂车核验**：针对单个 TikTok 达人核查近期库存作品是否存在明确商品锚点（`tiktok-cart`）。

### 4. 联系方式获取与批量提邮箱

- **单达人邮箱**：查询达人档案（`kol`）时自动带出主页可见邮箱，无需重复发起批量提邮。
- **邮箱反查达人**：输入完整邮箱（`creators-by-email`），精准匹配库存中关联的 YouTube / TikTok / Instagram / X (`TWITTER`) 达人账号。
- **跨平台批量提取邮箱**：传入一批 YouTube、TikTok、Instagram 主页链接（`emails`），异步提取并生成可下载的 Excel 联系方式表格。

### 5. 视频指标查询与已跟踪投放读取

- **跨平台视频数据**：输入单条视频/帖子链接（`video`），快速读取标题、播放量、点赞、评论、分享数（Instagram 单独区分 Share 与 Repost）、发布时间及作者粉丝数，支持 **YouTube、TikTok、Instagram、Facebook、Threads**。
- **免费查询已跟踪投放视频**：按投放标签、平台、达人或发布时间读取账户下已跟踪的投放视频列表与历史趋势快照，**全程 0 积分消耗**（详见 [已跟踪视频文档](skills/easykol/references/tracked-videos.md)）。

### 6. 项目收藏、快照分享、Excel 导出与飞书多维表格自动回填

- **收藏夹与自定义列导出**：创建/重命名 EasyKOL 项目，批量添加/移除收藏达人（含 `TWITTER`），生成企业内或公开的只读分享快照，通过 `favorites-export-columns` 查询全部可选字段，并在 `favorites-export` 中传入 `--columns` / `--columns-file` 自定义导出列顺序和表头（搜索导出支持 `--include-emails`）。
- **飞书多维表格自动回填**：通过官方 `lark-cli` 与 EasyKOL 浏览器安全授权，帮你在飞书多维表格中配置自动化流程 —— 只要粘贴或修改达人主页链接，表格自动回填粉丝数、播放量中位数等指标到当前行，且自动检测已有冲突流程（详见 [飞书自动化指南](skills/easykol/references/feishu-workflow.md)）。

### 7. 达人邮件建联与邮箱工作流

打通 API 与网页端，同时守住实发安全红线（详见 [邮件 API 文档](skills/easykol/references/email.md)、[网页端邮箱工作流](skills/easykol/references/email-web.md)）：

- 打开「邮件群发 → 批量发送」，把每行一个邮箱贴到收件人表格的邮箱列，或从 Excel 复制「昵称、邮箱、达人主页链接」三列，省略表头。检查邮箱、重复项和人数后再进入发送流程。详见 [名单导入步骤](skills/easykol/references/email-web.md#import-a-recipient-list)。
- EasyKOL 提供达人数据、发信和已同步的回信。使用自己的 AI 起草邀约、总结回信或准备回复。
- **完整邮箱管理 API**：支持同步收件箱、查询消息/统计/会话线程（`email-inbox-*`）、草稿箱 CRUD 乐观锁（`email-draft-*`）、附件上传与管理（`email-attachment-*`）、幂等批量群发与回执（`email-batch-*`）、自动发信/跟进计划查询与取消（`email-plans-*`）以及建联阶段/标签管理（`email-stages-*`、`email-conversation-stage-set`）。
- **模板与自动跟进**：通过 `/external/v1/email` 查询、创建和更新建联模板（支持 `{{nickname}}` 变量）及多阶段自动跟进序列，管理已连接发件箱、单封发送与发件记录。
- **个性化群发与收件箱**：结合已登录的 EasyKOL 网页端完成个性化批量发信、查看发送计划进度、查询打开率/回复率统计、处理收件箱回复及完成邮箱 OAuth 授权。
- **草稿与实发严格隔离**：“写一版看看”“后面要群发”只产出本地草稿，不改动线上模板或触发发送；真实发信、修改已排期跟进均需核验用户明确授权，发送状态不明确时绝不自动重发。

---

## 常用指令示例

安装完成后，直接用自然语言告诉你的 Agent 即可：

```text
帮我找 40 个美国地区的 YouTube 骑行/车架拟合测评达人，粉丝 2 万到 50 万，均播 1 万以上。
```

```text
用 beta 模式在 Instagram 上找适合敏感肌精华推广的护肤博主，完成后导出带邮箱的 Excel。
```

```text
采集 Instagram 上 #ceramics 标签下的达人，并找出相关共现标签准备第二轮扩词。
```

```text
帮我看看这个 TikTok 达人的基础数据、近期作品、有没有挂车记录，再跑一个 2x 受众分析：https://www.tiktok.com/@example
```

```text
拆解这条 Instagram Reel 的开头钩子、剪辑节奏和脚本结构，把口播和字幕翻译成中文：https://www.instagram.com/reel/example/
```

```text
查一下我账户里标签为「Q4 投放」的已跟踪视频，总结最近一段时间的播放趋势。
```

```text
帮我给这个飞书多维表格配置 EasyKOL 自动回填，粘贴达人主页链接后自动写入粉丝数和播放量中位数。
```

```text
根据这批达人名单起草一套 3 封邮件的建联话术和跟进节奏，先发我预览，确认后再保存到 EasyKOL。
```

---

## 平台支持矩阵

| 功能模块 | YouTube | TikTok | Instagram | X (Twitter) | Threads / Reddit / Facebook / LinkedIn |
|----------|:-------:|:------:|:---------:|:-----------:|:--------------------------------------:|
| 智能搜索 V2（`fast` / `standard` / `beta` / `tag` / `keyword`） | ✅ | ✅ | ✅ | — | — |
| X & Reddit 搜达人 API（`x-search*`） | — | — | — | ✅ | Reddit |
| 按竞品反查合作达人（`competitor-research-*`） | ✅ | ✅ | ✅ | — | — |
| 8 平台 0 积分免费社媒基础数据（`social-data`） | ✅（5 接口） | ✅（4 接口） | ✅（3 接口） | ✅（`x/user`、`x/tweets`） | ✅（各 3 接口） |
| 相似达人推荐（`similar`） | ✅ | ✅ | ✅ | — | — |
| 原生爬虫合辑 | 关键词 | 关键词、标签、BGM、关注、粉丝 | 关键词、标签、关注、粉丝、被标记、推荐列表 | — | — |
| 标签裂变 & 后台全量抓取 | 关键词全量 | ✅ | ✅ | — | — |
| 达人档案 & 近期库存作品（`kol` / `creator-recent-posts`） | ✅ | ✅ | ✅ | 基础 `kol` | — |
| 受众画像、假粉分析 & 视频评论痛点挖掘 | ✅ | ✅ | ✅ *（假粉样本有限）* | — | — |
| [超轻度受众批量初筛（`lite-audience-*`）](skills/easykol/references/lite-audience.md) | ✅ | ✅ | ✅ | — | — |
| TikTok Shop 热榜 & 视频挂车锚点核验 | — | ✅ | — | — | — |
| 批量提邮箱 & 邮箱反查达人 | ✅ | ✅ | ✅ | 邮箱反查（`creators-by-email`） | — |
| 视频 / 帖子数据查询（`video`） | ✅ | ✅ | ✅ | — | Facebook / Threads |
| 已跟踪投放视频 & 历史趋势（`tracked-videos*`） | ✅ | ✅ | ✅ | — | — |
| 项目收藏、Excel 导出、飞书回填、邮件建联 | ✅ | ✅ | ✅ | ✅ 收藏夹 API 与网页端 | — |

各平台字段差异与核验边界详见 [`skills/easykol/references/platform-support.md`](skills/easykol/references/platform-support.md)。

---

## 快速安装

**推荐同时安装 Skill 和远程 MCP**（Node.js 20+）

```sh
npx -y easykol-agent@latest setup
```

可加 `--clients codex,claude,cursor` 选择目标，或加 `--dry-run` 预览。把 `setup` 换成 `status --json` 检查本机文件和授权服务，换成 `prepare --json` 更新由安装器管理的 Skill，跳过手工修改且不降级。`uninstall` 只移除托管项，保留账号登录。

如果只需要 Skill，也可以使用 [`npx skills`](https://skills.sh/) 或 Claude Code 插件市场直接从 GitHub 安装。

### 方式一：`npx skills` CLI

下方 `--skill easykol` 只安装工具入口。六个营销 Skill 可以单独安装。以 Codex 为例，按需把 `creator-discovery` 换成 `creator-vetting`、`competitor-research`、`pricing-analysis`、`outreach` 或 `campaign-review`。插件包包含全部七个 Skill。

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

#### 通用 / 交互式安装

```bash
npx skills add https://github.com/iftechio/easykol-skills --skill easykol
```

### 方式二：Claude Code 插件市场

```bash
claude plugin marketplace add https://github.com/iftechio/easykol-skills
claude plugin install easykol@easykol
```

### 更新技能

从同一 GitHub 源重新执行安装命令即可同步更新 `SKILL.md`、全部参考文档和内置 `scripts/api.cjs`。

> **运行环境要求**：需要支持本地命令执行且安装有 Node.js 18.3+ 的 Agent 环境（如 Claude Code、Codex、Cursor 等）；无法执行 Node.js 的纯网页对话环境暂不支持 API 脚本调用。

---

## 运行环境与凭据配置

仅安装本 Skill 即可使用。技能内置独立脚本 [`skills/easykol/scripts/api.cjs`](skills/easykol/scripts/api.cjs)，只需 **Node.js 18.3+**，无需全局安装 `easykol` CLI，无需 npm 发布或登录 npm。

### 首次配置

1. **获取 EasyKOL API Key**：前往 [app.easykol.com/settings/quotaQuery](https://app.easykol.com/settings/quotaQuery) 生成个人 API Key。
2. **安全写入凭据**：可让 Agent 读取已安装的 `SKILL.md` 协助配置，或手动通过标准输入写入（已有的 `~/.easykol/config.json` 与历史搜索日志会自动复用）：

   ```bash
   # 推荐通过 stdin 传入，避免 API Key 留在命令行历史或对话记录中
   printf '%s' "$EASYKOL_API_KEY" | node "<skill-dir>/scripts/api.cjs" auth --key-stdin --email you@example.com
   ```

3. **检查连通性与额度**：让 Agent 运行内置的 `doctor` 和 `quota` 自检。

> **安全提醒**：切勿将真实 API Key 写在命令行参数、共享提示词、日志或代码仓库中。API 认证使用请求头 `ek-api-key` 与 `ek-api-email`。

- **飞书多维表格自动化**：支持专用浏览器设备授权流程（`scripts/feishu-workflow.cjs`），首次配置无需向对话粘贴通用 API Key。
- **浏览器发件箱绑定与可选网页端工作流**（如邮箱 OAuth/SMTP 授权绑定、网页表格粘贴导入）：直接使用你已登录的 EasyKOL 浏览器会话，单独使用时无需配置 API Key。

仓库内的 [`cli/`](cli/) 目录仍保留为可选的独立命令行工具，Skill 本身不安装也不依赖它。npm 版本可能滞后于本仓库，日常在 Agent 中请始终使用 Skill 自带脚本。

---

## 计费与安全护栏

EasyKOL Skills 直接使用你的 EasyKOL 会员额度，与网页版口径保持一致。

### 积分消耗一览

| 类型 | 计费标准 | 对应操作 |
|------|----------|----------|
| **免费操作** | **0 积分** | `doctor`、`auth`、`quota`、`budget-*`、`schema`、`exit-codes`、`social-data*`（8 平台公开数据）、`parse-v2`（搜索准备与报价）、`task`（读已保存分页）、`search-export`、`favorites-*`（收藏夹/分享/导出）、`tracked-videos*`、爬虫/按竞品/评论/轻度受众的报价/状态/读取/导出、`similar-result`、`emails-result`、`audience-result`、`fake-followers-result`、`short-link*`、`brand-monitor*`、`tiktok-shop-hot-*`、收件箱/草稿/群发/阶段管理、30 天内有效缓存复用 |
| **搜索与爬虫** | **按服务端实时报价** | `search-v2`、`search-next`、`source-discovery-submit`、`hashtag-discovery-submit`、`full-discovery-submit`（0 结果搜索批次在结算时自动退回） |
| **达人与视频查询** | **0.1 AI 积分** | `kol`（每 5 次成功调用）、`video`（每 5 次成功调用）、`emails`（每 5 个 URL，向上取整）、`creator-recent-posts`（每次查询）、`tiktok-cart`（每次查询）、`creators-by-email`（每返回 1 个达人；0 匹配免费） |
| **受众与相似达人** | **1 – 6 AI 积分** | `similar`（**1**）、`fake-followers`（**2**）、`audience`（1× / 2× / 6× 分别对应 **1 / 2 / 6**，默认 2×） |
| **超轻度受众分析** | **按页面实时报价** | 启用扣费后，每位成功的新分析扣 **0.1 AI 积分**，10 位扣 **1 分**。暂停扣费期间免费。预览、缓存命中、失败、查看和导出旧结果免费。 |

完整计费细则见 [`skills/easykol/references/quota-heuristics.md`](skills/easykol/references/quota-heuristics.md)。

### 内置安全与成本保护机制

- **先报价后扣费 + 会话预算闸门**：付费搜索前自动免费获取服务端报价；本地共享 2 小时滚动预算默认上限为 **50 原始配额（5 任务点）**，超额时以退出码 `8` 暂停并等待用户明确批准。
- **幂等键与本地任务日志**：所有付费搜索保存稳定幂等键和本地日志（`~/.easykol/search-tasks/`），轮询超时或中断后可直接恢复原任务，不重复提交、不重复扣费。
- **作品证据诚实核验**：不支持的筛选条件、缺失指标及未验证项会明确标注为“未核验”，不把猜测当作事实。
- **高风险写入确认**：邮件实发、自动跟进排期变更和项目删除均需核对明确授权；不确定的发送结果绝不自动重试。

---

## 本技能的能力边界

- 不代替用户直接登录社媒平台发帖、私信或点赞评论
- 不代替用户做最终预算审批或商务合作拍板
- 无法在没有 Node.js 运行时的纯聊天窗口中直接调用 API 脚本

---

## 技能架构

遵循开放的 [Agent Skills 规范](https://agentskills.io/specification)：

```text
easykol-skills/
├── .claude-plugin/marketplace.json      # Claude Code 插件市场清单
├── plugins/easykol/                     # 插件封装目录（plugin.json + skill 符号链接）
├── skills/creator-discovery/
├── skills/creator-vetting/
├── skills/competitor-research/
├── skills/pricing-analysis/
├── skills/outreach/
├── skills/campaign-review/
├── skills/easykol/
│   ├── SKILL.md                         # 核心 Agent 指令与意图路由表
│   ├── scripts/
│   │   ├── api.cjs                      # 打包后的零依赖 API 传输脚本（Node 18.3+）
│   │   ├── feishu-workflow.cjs          # 飞书多维表格自动回填配置脚本
│   │   ├── feishu-easykol-auth.cjs      # 飞书场景专用 EasyKOL 设备授权脚本
│   │   └── verify-post-citations.cjs    # 达人作品证据引用校验脚本
│   └── references/                      # 按需加载的领域参考文档
│       ├── core-tools.md
│       ├── classic-workflows.md
│       ├── search-modes.md              # V2 搜索模式、搜索轮次去重与断点恢复
│       ├── search-filters.md            # 各平台搜索与导出筛选参数说明
│       ├── pro-pagination.md            # 免费分页读取与串行续批规则
│       ├── crawlers.md                  # 爬虫合辑、标签裂变与后台全量抓取
│       ├── creator-lookup.md            # 近期作品与邮箱反查达人
│       ├── creator-match-review.md      # 基于作品证据的达人匹配审核规范
│       ├── creator-workflows.md         # 收藏夹、分享、假粉报告与 TikTok 挂车
│       ├── video-analysis.md            # TikTok / Instagram AI 视频内容拆解
│       ├── tracked-videos.md            # 已跟踪投放视频与趋势免费查询
│       ├── email.md                     # 邮件 API：模板、自动跟进、发件箱与记录
│       ├── email-web.md                 # 网页端邮箱：群发、统计、收件箱与 OAuth
│       ├── feishu-workflow.md           # 飞书多维表格回填授权、查重与配置
│       ├── platform-support.md          # 平台支持矩阵与字段核验边界
│       ├── quota-heuristics.md          # 各命令积分计费与会话预算规则
│       ├── async-tasks.md               # 异步任务轮询与超时恢复说明
│       └── error-codes.md               # 退出码（0–8）与标准错误结构
├── cli/                                 # 共享 TypeScript 源码与可选独立 CLI 包
├── docs/api.md                          # 外部 REST API 接口文档
└── evals/                               # Skill 评测用例
```

---

## 二次开发

内置脚本 `skills/easykol/scripts/api.cjs` 由 [`cli/src/`](cli/src/) 下的共享 TypeScript 源码构建生成，Skill 专用入口不包含 npm 安装与自升级命令。

修改 `cli/src/` 源码后，请执行以下命令重新构建并验证：

```bash
cd cli
npm ci
npm run build:skill
npm run typecheck
npm run test:skill
```

提交源码改动时请一并提交重新生成的 `skills/easykol/scripts/api.cjs`（CI 会校验构建产物与源码一致）。仅安装 Skill 的最终用户无需安装上述开发依赖。

如需单独使用命令行工具或对接原始 REST API，请参阅 [`cli/README.md`](cli/README.md) 与 [`docs/api.md`](docs/api.md)。HTTP 状态与业务码见 [API 响应状态码](skills/easykol/references/error-codes.md#external-api-response-status-codes)。

---

## License

[MIT](LICENSE)

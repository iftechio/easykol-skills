# @easykol/cli

EasyKOL 的独立命令行客户端。通过 Codex、Cursor 或 Claude Code 使用 Skill 时，可直接使用[自带脚本](../README.md#runtime-and-credentials)。GitHub Skill 和 npm 独立 CLI 分别发布。

## 前置条件

- Node.js 18+
- EasyKOL API Key（登录 [app.easykol.com/settings/quotaQuery](https://app.easykol.com/settings/quotaQuery) 生成）

## 从源码使用当前版本

在本目录运行 `npm ci` 和 `npm run build`，然后使用 `node dist/index.js`。下文的 `easykol` 指本次构建的命令，也可用于已安装且支持相应命令的版本。通过 `easykol --version` 和 `easykol schema --all` 核对版本与功能。npm 版本可能滞后。

## 核心达人工作流

先配置下方认证，再用 `easykol schema creator-tools` 查看本地支持。`creator-tools` 可调用全部八个核心工具，也可直接使用搜索和背调快捷命令。命令使用 `/mcp/core`（兼容 `/mcp?profile=core`），不会读取或修改旧版当前预算。

```sh
easykol creator-tools --tool account --input-json '{"action":"capabilities"}'
easykol creator-explore --platform YOUTUBE --queries 'coffee machine review,home barista' --filters-json '{"regions":["US"],"minFollowers":20000,"maxFollowers":200000,"minMedianViews":5000}'
easykol creator-plan --input-stdin < plan.json
easykol creator-budget --budget-id "$BUDGET_ID"
```

方向含逗号时改用 `--queries-json`。旧后端不支持批量探盘时，`degraded: true` 和 `count: null` 表示库存未知。保留全部条件，可用 `parse-v2` 免费预览。命令不会自动启动搜索。

`plan.json` 结构和完整示例见[核心工具说明](../skills/easykol/references/core-tools.md)。前面这些命令不消耗积分。把计划返回的 `approvalUrl` 交给账号本人，`BUDGET_ID` 取返回的 `budgetId`。只有状态为 `ACTIVE`，并且所选方向和模式已经获批，才可继续。下面第一条命令可能扣费。

```sh
easykol creator-search --budget-id "$BUDGET_ID" --query-index 0 --mode keyword
easykol creator-page --task-id "$TASK_ID" --limit 10 --wait-ms 15000
```

`TASK_ID` 取上一步的 `taskId`。查询进度和翻页均免费，按返回的 `nextOffset` 传 `--offset`。`deliveredCount` 是整项任务的去重合格人数，各页不用累加。任务结束后用 `creator-budget --budget-id "$BUDGET_ID" --close` 关闭预算。工具缺失、审批拒绝或额度不足时保留现有结果并停止新增支出。发信还需单独确认。

## 批量背调和团队分享

```sh
easykol inspect-creators --budget-id "$BUDGET_ID" --targets 'Instagram @littlekitty,YouTube @prettychannel,https://youtu.be/abcdefghijk'
easykol favorites-share --project-title 'Coffee' --scope workspace
```

纯账号加 `--platform INSTAGRAM` 指定平台。查主页须批准 `profiles`，从视频反查作者还须批准 `content`，视频与主页分别计费。出现 `budgetStopped` 时保留已查到的结果和 `profileUrl`，核对余额及 `skippedCount` 后再决定是否继续。

按名称分享仅匹配本人项目的完整标题，重名时改用 `--project-id`。将 `shareUrl` 交给用户，团队成员登录后可阅读。对外公开需另获授权。

## 快速开始

### 1. 配置认证

```bash
# 推荐：从环境变量读取，避免 Key 出现在 shell 历史
printf '%s' "$EASYKOL_API_KEY" | easykol auth --key-stdin --email you@example.com
```

配置保存在 `~/.easykol/config.json`。正式请求只使用 `https://app.easykol.com`。如果旧配置指定过其他地址，请清除 `EASYKOL_API_BASE` 并重新运行认证命令。使用本机测试服务时，请使用独立的 `EASYKOL_CONFIG_DIR` 和测试凭据，在认证时用 `--api-base` 指定带端口的回环地址。环境变量不能改变已有凭据的发送地址。

客户端遇到 HTTP 跳转会停止请求。若涉及发送邮件、扣费或创建任务，先核对原请求的状态，再决定是否重试。

### 2. 检查连接

```bash
easykol doctor
```

### 3. 查看剩余配额

```bash
easykol quota
```

### 4. 搜索创作者

通过 V2 执行搜索，提交前自动请求免费准备和报价：

```bash
easykol search-v2 \
  --mode standard \
  --sentence "美妆护肤类 Instagram 博主，粉丝 10 万以上" \
  --platform INSTAGRAM \
  --regions US \
  --min-subscribers 100000
```

需要预览或调整准备结果时，可先运行 `easykol parse-v2`。执行后保存任务 ID，用 `task --task-id <id>` 免费读取。需要更多结果时，按[续批规则](../skills/easykol/references/pro-pagination.md)继续。

### 同一需求换词和补人

第一次 `search-v2` 自动返回 `searchRoundId`。同一需求换关键词、标签或模式时，给后续的 `search-v2` 传入 `--round-id` 和这个值。新需求单独开始。原条件续搜用 `search-next`，自动沿用原轮次。同一轮按顺序执行，等上一任务完成再提交下一次。

`--target` 指这次还需要的新增账号数。`--max-batches` 是本次获准使用的总批次，包含首批，省略时仅使用初始批次。脚本优先读取免费分页，人数不足时在上限内逐批续搜，不放宽筛选条件。返回的 `fill.tasks` 列出各批任务和结算，`fill.shortfall` 是缺口。中断后用原请求键恢复。若任务失败但 `resultsReady=true`，可免费读取、导出已保存的结果。目标模式会计入这些结果并标记 `fill.stopReason=failed`，不会自动补发付费请求。

## 配额说明

| 操作 | 扣费规则 |
|------|----------|
| `search-v2`、`search-next` | 按服务端批次报价预扣，读取结算确认净扣费。 |
| `parse-v2`、`task` | **免费**，可读准备、历史分页或结算。 |
| `search`（V1） | 返回 N 个博主扣 **N 原始配额**，0 结果不扣。 |
| `parse`（V1） | **免费** |
| `more-words` 扩展关键词 | **免费** |
| `quota` 查询剩余配额 | **免费** |
| `doctor` / `auth` / `schema` | **免费** |

配额不足时命令以退出码 `3` 退出，可前往 [app.easykol.com/settings/quotaQuery](https://app.easykol.com/settings/quotaQuery) 查看或购买配额。

## 命令列表

| 命令 | 配额 | 说明 |
|------|------|------|
| `doctor` | 免费 | 检查 CLI 版本、配置和 API 连通性 |
| `auth` | 免费 | 保存 API Key 和邮箱 |
| `quota` | 免费 | 查看剩余配额 |
| `parse-v2` | 免费 | 准备 V2 搜索并查看报价 |
| `search-v2` / `search-next` | 服务端报价 | 执行或续批 V2 搜索 |
| `task` | 免费 | 查询任务或读取已保存结果 |
| `search-export` | 免费 | 从已保存的搜索结果下载 Excel |
| `favorites-projects` / `favorites-project` | 免费 | 列表或详情默认查本人项目，团队管理员可用 `--scope workspace` 看共享摘要 |
| `favorites-project-status` | 免费 | 查看本人项目的收藏数和最近 10 条搜索任务状态 |
| `parse`（V1） | 免费 | 预览同步搜索的标签和关键词 |
| `more-words` | 免费 | 扩展更多关键词（排除已展示的） |
| `search`（V1） | 返回数量 | 执行旧版同步搜索，N 个结果扣 N 原始配额 |
| `schema [cmd]` | 免费 | 查看命令参数（支持 `--compact` 省 Token 概览、`--filter <词>` 按关键字过滤、`--all` 完整参数树） |
| `exit-codes` | 免费 | 查看所有退出码含义（`0`–`8`） |
| `budget-start` / `budget-status` / `budget-topup` / `budget-close` | 免费 | 锁定、查看、追加和关闭用户授权的任务预算闸门 |
| `social-data-limits` / `social-data` | 免费（0 积分） | 8 平台（YT/IG/TT/X/Threads/Reddit/FB/LinkedIn）26 路由公开基础数据与近期作品查询 |
| `x-search-pricing` / `x-search` / `x-search-result` / `x-search-history` / `x-search-favorite` / `x-search-reddit-page` / `x-search-reddit-export` | 按实时报价 / 读免费 | X (Twitter) 与 Reddit 智能/关键词找达人、翻页、CSV 导出及收藏入项目 |
| `competitor-research-*` | 计划/读取免费；提交 `10/20/30` 积分 | 按竞品反查 TikTok / Instagram / YouTube 合作作品、披露分类与达人联系方式 |
| `kol` / `creator-recent-posts` / `tiktok-cart` / `creators-by-email` / `emails` / `emails-result` | `0.02`–`0.1` 积分（`emails-result` 免费） | 达人档案、最多 60 条近期作品（含 `outlierMultiple` 爆款倍数、`--compact`、`--min-outlier`）、挂车核验、邮箱反查与批量提邮箱 |
| `lite-audience-*` / `audience` / `audience-result` / `fake-followers*` | 轻度 `0.1`/人；完整 `1/2/6`；假粉 `2`（读取/导出免费） | 最多 100 人跨平台超轻度受众初筛及导出、1×/2×/6× 完整受众与假粉检测 |
| `video` / `video-analysis*` / `video-comments-*` / `tiktok-comment-country*` / `tracked-videos*` | 视频 `0.02`；拆解 `0.5`；评论 `2.0`；国家 `1.0`/百人；已跟踪 `0` | 跨平台视频指标、AI 画面口播拆解、评论痛点挖掘与导出、TikTok 评论者国家分布、已跟踪投放趋势 |
| `exclude-list-*` / `short-link*` / `brand-monitor*` / `tiktok-shop-hot-*` | 本地黑名单及短链/舆情/热榜均免费 | 账号/团队排除黑名单、UTM 转化短链、品牌舆情日报与导出、TikTok Shop 热销榜 |
| `email-*` | 模板/收件箱/草稿/群发/阶段免费；风险检测前 10 次免费后 `0.01`；AI 写信 `0.05` | 完整邮件建联、收件箱同步与会话、草稿附件、幂等批量群发、自动跟进及谈判分析 |

## 旧版 V1 筛选参数

V2 和结果导出的字段见[搜索及结果筛选](../skills/easykol/references/search-filters.md)。

`parse` / `more-words` / `search` 均支持以下可选筛选：

| 参数 | 说明 | 示例 |
|------|------|------|
| `--platform` | 平台（必填） | `YOUTUBE` / `TIKTOK` / `INSTAGRAM` |
| `--regions` | 地区（ISO Alpha-2，逗号分隔） | `US,GB,AU` |
| `--languages` | 语言（BCP-47，逗号分隔） | `en,zh` |
| `--min-subscribers` | 最少粉丝数 | `100000` |
| `--max-subscribers` | 最多粉丝数 | `1000000` |
| `--avg-min` | 最低平均播放 / 点赞量 | `10000` |
| `--avg-max` | 最高平均播放 / 点赞量 | `500000` |

`search` 额外支持：

| 参数 | 说明 |
|------|------|
| `--limit` | 返回数量，1–50，默认 20 |
| `--tags` | 指定 canonical 标签（来自 parse 结果，逗号分隔） |
| `--keywords` | 指定关键词（来自 parse / more-words，逗号分隔） |
| `--has-contact` | 只返回有联系方式的创作者 |
| `--gender` | `male` / `female` |

## 输出格式

查看 [API 响应状态码](../skills/easykol/references/error-codes.md#external-api-response-status-codes)及同页的命令退出码说明。

所有命令输出 JSON：

```json
{ "status": "ok", "data": { ... } }
```

出错时：

```json
{ "status": "error", "error": { "code": 2, "message": "Not authenticated..." } }
```

进程退出码：`0` 成功 · `1` 通用错误 · `2` 未认证 · `3` 配额不足 · `4` 无权限/需升级版本 · `5` 网络错误 · `6` 参数错误 · `7` 限流 · `8` 未设任务预算或已达用户批准预算上限

## V1 兼容示例

```bash
# YouTube 科技评测，美国地区，50 万以上订阅
easykol search \
  --sentence "tech product reviewers in the US" \
  --platform YOUTUBE \
  --regions US \
  --min-subscribers 500000 \
  --limit 10

# TikTok 健身博主，英语内容，有联系方式
easykol search \
  --sentence "fitness and workout creators" \
  --platform TIKTOK \
  --languages en \
  --has-contact \
  --limit 20

# 先预览再搜索（可选，调试用）
easykol parse --sentence "skincare influencers" --platform INSTAGRAM --regions US
# 确认标签后执行
easykol search --sentence "skincare influencers" --platform INSTAGRAM \
  --regions US --min-subscribers 10000 --avg-min 0 \
  --tags "护肤/Skincare,美妆博主/Beauty Influencer"
```

## AI Agent 集成

本 CLI 为 Claude Code 等 AI Agent 设计。Agent 可通过以下命令自描述接口，无需硬编码参数：

```bash
easykol schema --compact               # 精简命令目录（省 Token）
easykol schema --compact --filter mail # 按关键字筛选命令
easykol schema --all                   # 完整命令与参数树
easykol schema search-v2               # 单个命令的参数
easykol exit-codes                     # 退出码含义
```

也可在支持 Streamable HTTP MCP 的客户端（Claude、Cursor、Codex、VS Code 等）零安装直连 **`https://app.easykol.com/mcp`**（支持 OAuth 2.1 PKCE 或 API Key，详见 [`skills/easykol/references/mcp-server.md`](../skills/easykol/references/mcp-server.md)）。

## V2 搜索模式

The original `search` and `parse` commands above retain their V1 contract.
Use V2 for fast, standard, beta, explicit-tag or explicit-keyword search:

```bash
easykol search-v2 --mode fast --platform TIKTOK --sentence "US gaming creators" --regions US
easykol search-v2 --mode standard --platform TIKTOK --sentence "US beauty creators" --main-category beauty --sub-category makeup --has-tk-shop --last-published-days 30
easykol search-v2 --mode standard --platform YOUTUBE --sentence "Running reviewers"
easykol search-v2 --mode beta --platform INSTAGRAM --sentence "Sports creators" --product "Running headphones"
easykol parse-v2 --mode fast --platform TIKTOK --sentence "US gaming creators"
easykol favorites-projects --scope workspace
easykol favorites-project-status --project-id PROJECT_ID
easykol parse-v2 --platform YOUTUBE --mode keyword --keywords cycling --avg-min 1000 --use-median-play-count
easykol search-v2 --platform YOUTUBE --mode keyword --keywords cycling --project-id PROJECT_ID --main-category sportsFitness --sub-category cycling
easykol task --task-id TASK_ID --offset 0 --limit 100
easykol search-next --task-id COMPLETED_TASK_ID
easykol search-v2 --mode keyword --platform YOUTUBE --keywords 'road cycling,bike fit' --search-data-mode realtime
easykol task --task-id WEB_TASK_ID --project-id PROJECT_ID --attitude NORATE
easykol search-export --task-id WEB_TASK_ID --project-id PROJECT_ID --attitude LIKE --output ./favorites.xlsx
```

`search-v2 --project-id` 将任务挂到本人项目，预览时不用传项目 ID。团队共享摘要只供查阅。Beta 的 `--visual` 可能将项目内新达人标为收藏或 NO，启用前先确认已获授权。
TikTok 和 YouTube 用 `--avg-min` / `--avg-max` 选播放范围，Instagram 用 `--view-min` / `--view-max`。
加 `--use-median-play-count` 后按播放量中位数筛选，触发高级筛选双倍计费。Instagram 的平均点赞范围不可与播放量范围混用。
[筛选取值表](../skills/easykol/references/search-filters.md#content-filter-keys)列出了分类、调性、形式和场景。结果中的 `reason` 和 `evidence` 用于核对匹配依据，缺失时保留为未知。

V2 requires the deployed external V2 backend; default mode is fast. The CLI
prepares/quotes before paid submission, persists the idempotency key for recovery,
and bills by quoted batches. Stored-page queries are free. See
[the V2 reference](../skills/easykol/references/search-modes.md) for recovery and
settlement rules. Missing V2 never silently submits a paid V1 request.

本地备用预算会在付费前预占报价。连接中断后用原请求键恢复，期间其他搜索无法使用预占额度。通过 `budget-status` 查看已用、预占和剩余额度。旧版项目续搜缺少源名单时会免费重读源页，只把新增达人计入目标。

V2 also exposes creator taxonomy, appearance, recent-activity and stored TikTok
Shop filters. Each option requires a compatible deployment. Run `easykol schema search-v2` for the current flag list. Explicit
`--keywords ''` disables only keyword recall; tag and semantic recall remain active.


### Email module

With a backend supporting `/external/v1/email`, run `easykol schema email-send`
and the `email-template-*`, `email-followup-template-*`, `email-followups-*`,
`email-senders`, `email-sender-*`, `email-record`, `email-records` commands.
JSON writes use `--body-file file.json` or `--body-file -` (stdin).
Actual sending requires `--confirm-send`; changing an automatic follow-up sequence
requires `--confirm-scheduled-changes`, because pending schedules change too.
These flags reflect existing user authorization, not an instruction to ask again.
Never automatically retry an uncertain send. New mailbox binding and OAuth
reauthorization use the web flow. See `skills/easykol/references/email.md`.

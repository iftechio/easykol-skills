# EasyKOL Hosted Remote MCP Server (OAuth 2.1)

EasyKOL hosts a Streamable HTTP MCP Server at **`https://app.easykol.com/mcp`**
so MCP-compatible clients (Claude, ChatGPT, Cursor, Codex, VS Code, Antigravity)
can connect directly with zero local CLI installation.

## First connection

Add the HTTP URL above to Codex, Claude Code or Cursor. For WorkBuddy use
Connectors → Custom connector → Add MCP in the app. Select OAuth and complete
the browser prompt. In Codex run `codex mcp login easykol` for an entry named
`easykol`. Reload the tools, then check `list_workspaces` and `get_quota`. A
reachable discovery URL alone does not mean the client is signed in. Free
accounts should try `social_data_limits` and `query_social_data` before any
member-only workflows.

For an installer-managed copy, run the original install command with
`prepare --json` in place of `setup` to update only managed Skill files.
When updated, reread SKILL.md. On failure keep the existing installation.
Plugin and manual installations keep their original update mechanism.

## Discovery & authentication

The server publishes standard RFC 9728 / RFC 8414 / RFC 7591 / RFC 7009 OAuth 2.1 metadata:

- Protected Resource Metadata: `GET https://app.easykol.com/.well-known/oauth-protected-resource`
- Authorization Server Metadata: `GET https://app.easykol.com/.well-known/oauth-authorization-server`
- Dynamic Client Registration: `POST https://app.easykol.com/oauth/register`
- Authorization, Token & Revocation Endpoints: `/oauth/authorize`, `/oauth/token`, `/oauth/revoke` (PKCE `S256` required; refresh token rotation enabled)

Two authentication modes are supported on the same `/mcp` endpoint:

1. **OAuth 2.1 browser sign-in (default)**: Sign in with an EasyKOL account to
   receive short-lived `Bearer` access tokens (`ekm_...`) with refresh rotation.
   Call `list_workspaces` to inspect the active personal or enterprise workspace.
2. **Developer API Key (`Bearer <apiKey>` or `ek-api-key` + `ek-api-email`)**:
   Configure directly in headless or scripted MCP clients. Keep keys out of
   prompts, source files, and chat output.

## Protocol capabilities, prompts & zero-credit MCP resources

- **Protocol negotiation & JSON-RPC 2.0 batches**: Supports MCP protocol versions
  `2024-11-05`, `2025-03-26`, and `2025-06-18`, JSON-RPC 2.0 batch request arrays,
  `resources/templates/list`, `prompts/list` + `prompts/get`, and per-tool safety
  `annotations` (`title`, `readOnlyHint`, `destructiveHint`, `idempotentHint`,
  `openWorldHint`) for safe IDE auto-approval.
- **Built-in workflow prompts (`prompts/list`, `prompts/get`)**:
  - `discover_and_vet_creators` — two-pass creator discovery, viral outlier check, and 0.1-credit batch audience vetting
  - `competitor_sponsorship_teardown` — competitor brand/domain sponsorship & verified contact teardown
  - `viral_outlier_and_comment_audit` — creator/video viral outlier & buyer pain-point comment audit
  - `outreach_campaign_workflow` — pre-send deliverability check, UTM short links, and user-confirmed send SOP
- **Zero-credit MCP resources (`resources/list`, `resources/read`)**:
  - `easykol://pricing/credits` — complete AI credit rate card & 0-credit tools
  - `easykol://taxonomy/search-filters` — V2 search modes, country/language codes, and 2x advanced persona filters
  - `easykol://social-data/routes` — all 26 live 0-credit Social Data API routes across 8 platforms
  - `easykol://playbook/campaign-sop` — 2-pass discovery funnel, viral outlier vetting, 0.1-credit batch triage, and CPV pricing benchmark

## Tool families exposed on `/mcp` (103 tools)

| Family | Representative MCP tools |
|---|---|
| Workspace, Quota & Budget | `list_workspaces`, `get_quota`, `start_budget`, `get_budget_status`, `topup_budget`, `close_budget` |
| 8-Platform 0-Credit Social Data | `social_data_limits`, `query_social_data` (26 routes across YT/IG/TT/X/Threads/Reddit/FB/LinkedIn) |
| Creator Discovery V2 & Lookalikes | `parse_creator_search`, `search_creators`, `get_search_task`, `continue_search_task`, `find_similar_creators`, `get_similar_result` |
| X (Twitter) & Reddit Search | `x_search_pricing`, `search_x_creators`, `get_x_search_result`, `get_x_search_history`, `x_search_reddit_page`, `x_search_reddit_export`, `save_x_creators_to_project` |
| Competitor Sponsorship Research | `plan_competitor_research`, `submit_competitor_research`, `list_competitor_research_runs`, `get_competitor_research_report`, `get_competitor_research_items`, `get_competitor_research_creators`, `get_competitor_research_contacts`, `shortlist_competitor_creators` |
| Creator Profiles, Viral Outlier Posts, Multimodal Video & Reports | `get_creator_profile`, `get_creator_recent_posts` (`outlierMultiple`, `compact`, `minOutlierMultiple`), `find_creators_by_email`, `bulk_extract_creator_emails`, `get_bulk_email_result`, `get_video_detail`, `analyze_video_content`, `get_video_analysis_report`, `create_audience_analysis`, `get_audience_report`, `create_fake_follower_check`, `get_fake_follower_report`, `list_tracked_videos`, `get_tracked_video_trends` |
| Batch Lite Audience, Comment Mining & TikTok Geo | `preview_lite_audience`, `submit_lite_audience_batch`, `list_lite_audience_batches`, `get_lite_audience_batch`, `precheck_video_comments`, `submit_video_comments_analysis`, `get_video_comments_task`, `get_latest_video_comments`, `get_tiktok_comment_country`, `unlock_tiktok_comment_country` |
| Blocklists, Short Links, Brand Monitoring & TikTok Shop | `get_exclude_list_stats`, `preview_exclude_list`, `add_to_exclude_list`, `get_exclude_list_task`, `clear_exclude_list`, `list_short_links`, `create_short_link`, `update_short_link`, `get_short_link_stats`, `delete_short_link`, `list_brand_monitors`, `get_brand_monitor_report`, `get_tiktok_shop_hot_videos`, `get_tiktok_shop_hot_products` |
| Favorites, Sharing & Custom Export | `list_favorite_projects`, `create_favorite_project`, `rename_favorite_project`, `delete_favorite_project`, `list_project_favorites`, `modify_project_favorites`, `set_project_share`, `list_export_columns`, `export_project_favorites`, `get_project_export_status` |
| Outreach Mailbox & AI Email | `mail_list_senders`, `mail_check_pre_send`, `mail_generate_ai_draft`, `mail_analyze_conversation`, `mail_negotiate_reply`, `mail_list_templates`, `mail_create_template`, `mail_update_template`, `mail_list_sent_records`, `mail_list_inbox_messages`, `mail_read_inbox_message`, `mail_list_inbox_threads`, `mail_read_inbox_thread`, `mail_trigger_inbox_sync`, `mail_list_drafts`, `mail_save_draft`, `mail_delete_draft`, `mail_upload_attachment`, `mail_send_single`, `mail_send_bulk_batch`, `mail_get_batch_receipt`, `mail_get_batch_stats`, `mail_list_plans`, `mail_cancel_plan`, `mail_list_stages`, `mail_set_conversation_stage` |

## Budget & safety rules on `/mcp`

- Pass `budgetId` inside billable tool arguments (or `X-EasyKOL-Budget-Id` HTTP header) after running
  `start_budget` with the user's explicit AI credit cap.
- Send only the final approved content. Use boolean `confirmSend: true` for
  `mail_send_single`, `confirmBulkSend: true` for `mail_send_bulk_batch`,
  `confirmCancel: true` for `mail_cancel_plan`, `confirmClear: true` for
  `clear_exclude_list` and `confirmDelete: true` for `mail_delete_draft`,
  `delete_favorite_project` and `delete_short_link`. Never assume confirmation.
- Bind a new UUID `requestId` to each approved send. Older callers omitting
  it can receive the earlier receipt for identical content. If the result is
  uncertain, check `mail_list_sent_records` (single) or `mail_get_batch_receipt`
  (bulk) by requestId. Do not automatically send again or generate a new ID.

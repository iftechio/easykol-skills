# Lite Audience screening

See [API response status codes](error-codes.md#external-api-response-status-codes) for HTTP and business outcomes.

Use `lite-audience-preview`, `lite-audience-submit`, `lite-audience-get`,
`lite-audience-list`, and `lite-audience-export` via `node "{baseDir}/scripts/api.cjs"`
when the user asks for 轻度受众分析, 超轻度受众分析, or the **0.1-credit batch screen**
across up to 100 mixed TikTok, Instagram, and YouTube profiles. The full audience
report has its own 1× / 2× / 6× tiers and `audience` / `audience-result` commands.

## API workflow (primary)

1. **Preview and quote (0 AI credits).** Run:
   ```bash
   node "{baseDir}/scripts/api.cjs" lite-audience-preview \
     --links "<url-or-handle-1>,<url-or-handle-2>" \
     --target-market tier1_western
   ```
   Pass up to 100 **TikTok, Instagram, or YouTube** profiles in a single mixed
   batch (`--links` comma-separated or `--body-file` JSON). Supported formats
   include profile URLs, `tt:@handle`, `ig:@handle`, `yt:@handle`, YouTube
   channel IDs / `/channel/UC…` URLs, or bare `@handle` (treated as TikTok).
   Supported `--target-market` presets: `tier1_western`, `latam`, `sea`, `global`.
2. **Confirm price and budget.** Inspect the returned accepted count and maximum
   estimated cost. When billing is enabled, each successfully analyzed uncached
   creator costs **0.1 AI credits** (10 creators = 1 credit); cache hits and
   failed items cost **0**. Ensure an active user-approved budget (`budget-start`)
   covers the quoted ceiling before submitting.
3. **Submit once and poll/export for free.** Run `lite-audience-submit` with the
   same links and `--target-market`, and save the returned `batchId`. Poll or
   re-read existing batches for free via `lite-audience-get --batch-id <batchId>`
   or `lite-audience-list`. If a submission times out or is ambiguous, check
   `lite-audience-list` first instead of resubmitting. Download an Excel report
   for free with `lite-audience-export --batch-id <batchId> --output <path.xlsx>`.
4. **Interpret and report.** Report each creator's `result.triageLevel`,
   `reasonCodes`, `targetMarketShare`, `riskMarketShare`, `topCountries`,
   `countryDist`, `ageDist`, `genderDist`, `verificationMode`, and
   `verificationStats` when present. Age and gender fields are estimates; TikTok
   samples commenters, Instagram samples liker regions, and YouTube samples
   comment text (`verificationMode` shows the method used). Report actual
   settlement from `summary.chargedCreditsTotal` / item `chargedCredits` and
   `fromCache`, then highlight which shortlisted creators warrant a full 1×/2×/6×
   `audience` report.

## Optional web view

For one-hop visual inspection in a signed-in browser, share or open the
[Lite Audience page](https://app.easykol.com/audience?view=liteAudience).

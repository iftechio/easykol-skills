# Lite Audience screening

See [API response status codes](error-codes.md#external-api-response-status-codes) for HTTP and business outcomes.

Use `lite-audience-preview`, `lite-audience-submit`, `lite-audience-get`, `lite-audience-list`,
and `lite-audience-export` via `scripts/api.cjs` (or the [Lite Audience page](https://app.easykol.com/audience?view=liteAudience)
for visual inspection) when the user asks for 轻度受众分析, 超轻度受众分析, or the
0.1-credit batch screen across up to 100 mixed TikTok, Instagram, and YouTube
profiles. The full audience report has its own 1× / 2× / 6× tiers and commands.

1. Verify the EasyKOL account. Enter up to 100 **TikTok, Instagram or YouTube**
   profiles in a mixed batch, one per line, and select the target market.
   Use profile URLs, `tt:@handle`, `ig:@handle`, or `yt:@handle`. YouTube
   channel IDs and `/channel/UC…` URLs are also supported. A bare `@handle`
   means TikTok. Use the page's preview to check platform availability and
   verify the accepted count before submitting.
2. Read the price shown for the batch before submitting. When billing is
   enabled, one successfully analyzed uncached creator costs 0.1 AI credit.
   Ten such creators cost 1 credit. Cache hits and failed items cost zero.
   If the live page reports paused billing or a different price, report the
   observed state. Tell the user the maximum charge and cover it with the
   user's existing approval or obtain approval before submitting.
3. Submit once, keep the batch ID and read the existing batch until processing
   finishes. If submission is ambiguous, look in recent batches before
   considering another submission. Existing batch reads and exports are free.
4. Report each creator's triage, target and risk market shares, top countries,
   sampling method and available sample sizes. Age and gender fields are
   estimates. TikTok can sample comments, Instagram can sample liker regions,
   and YouTube can use comment text. The report shows the method actually used.
   Use the user's AI to assess the screen and identify which creators need
   full audience review. Report the batch's actual charge and remaining
   balance when available.

## Web contract

The signed-in page previews valid inputs and the estimated maximum with
`POST /api/lite-audience/preview`, then submits via `POST /api/lite-audience/batches`.
Both accept `links` and `targetMarket`. Read the receipt with
`GET /api/lite-audience/batches/:batchId`. Use the browser session for this path. The public API helper's
`audience` operation selects a full report tier.

The batch returns `items` and `summary`. Use `result.triageLevel`,
`reasonCodes`, `targetMarketShare`, `riskMarketShare`, `topCountries`,
`countryDist`, `ageDist`, `genderDist`, `verificationMode`, and
`verificationStats` when present. Read `summary.chargedCreditsTotal` or item
`chargedCredits` for settlement. `fromCache` records whether a result was reused.

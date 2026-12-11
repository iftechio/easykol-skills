# Enterprise Admin Quota & Usage Analytics

All four enterprise usage and limit commands cost **0 AI credits** (free) and
are **Enterprise Admin Only**.

If any command exits with code `4` (`EXIT.FORBIDDEN`, HTTP `403`), stop and
explain plainly that only enterprise administrators can access team-wide usage
analytics and member daily-limit controls.

## Commands

| Command | Cost | Purpose |
|---|---|---|
| `enterprise-usage-summary` | 0 | Pool balance, runway, daily trend, Web vs. API/Skill split, top members, top features, `apiActivity`, and `anomalies`. |
| `enterprise-usage-events` | 0 | Itemized credit-burn events sorted by highest cost or recency, filterable by member, feature, channel, and minimum credits. |
| `enterprise-members` | 0 | List enterprise members, window spend, and current daily credit limits. |
| `enterprise-member-limit-set` | 0 | Set or reset a member's daily AI credit limit (`--confirm-limit-change` required after explicit admin approval). |

## 3-Step Diagnostic Playbook

When an enterprise admin asks why credits are burning fast, who consumed
credits, whether AI/Skill API calls caused a spike, or how long the team pool
will last:

1. **Get the team-wide summary first:**
   ```sh
   node "{baseDir}/scripts/api.cjs" enterprise-usage-summary --days 7
   ```
   - Use the admin's requested window if specified (e.g. `--days 3`, `--days 30`,
     or `--from YYYY-MM-DD --to YYYY-MM-DD` up to 90 days; `--days` and
     `--from`/`--to` are mutually exclusive).
   - Optionally pass `--timezone <IANA>` (e.g. `Asia/Shanghai`), `--member <userId|email>`,
     `--source <all|web|api>`, or `--limit <1..50>`.
   - Inspect `pool` (balance & runway), `dailyTrend` (spike dates), `byChannel`
     (Web vs. API/Skill split), `byMember`, `byFeature`, `apiActivity`, and `anomalies`.

2. **Drill into spikes and highest-cost tasks:**
   ```sh
   node "{baseDir}/scripts/api.cjs" enterprise-usage-events --days 7 --sort highest_cost --page-size 20
   ```
   - Narrow down with `--member <userId|email>`, `--source api` (or `web`),
     `--feature <name>`, or `--min-credits <n>` when isolating a specific
     member, channel, or feature spike.

3. **Present a crisp executive summary:**
   1. **Balance & runway:** Remaining team pool credits and estimated runway at current burn rate.
   2. **Spike dates:** Peak spend days from `dailyTrend` and any flagged `anomalies`.
   3. **Web vs. API/Skill verdict:** Channel breakdown (`byChannel`) and active API/Skill callers (`apiActivity`).
   4. **Top members & current daily caps:** Highest-spending members, their share of spend, and their current daily credit limits.
   5. **Top burning features & single highest-cost tasks:** Leading features (`byFeature`) and the largest individual events from `enterprise-usage-events`.
   6. **Actionable cap recommendations:** Concrete daily-limit suggestions (for example, capping high-burn members or freezing runaway API spend) — **without** applying changes until the admin explicitly approves.

## Mandatory Confirmation Rule for `enterprise-member-limit-set`

**NEVER run `enterprise-member-limit-set` without explicit user approval.**

Before modifying any member's daily limit:

1. Inspect the member's current limit first via `enterprise-members` (e.g.
   `enterprise-members --email <query>`) or `enterprise-usage-summary`.
2. State clearly to the admin:
   - Target member **email** and **`userId`**
   - **Previous / current daily limit** (and whether team default or custom override is active)
   - **Proposed new daily limit**, noting the effect:
     - `0`: freezes/pauses the member's AI credit spend immediately
     - `> 0` (e.g. `50`): caps daily spend at that many AI credits (up to 1 decimal place)
     - `-1`: sets unlimited daily spend (within team pool)
     - `--use-team-default`: reverts the member to the enterprise default daily limit
3. Wait for the admin's **explicit confirmation**.
4. Only after explicit confirmation, run `enterprise-member-limit-set` with `--confirm-limit-change`:
   ```sh
   # Cap at 50 AI credits/day (or 0 to freeze, -1 for unlimited)
   node "{baseDir}/scripts/api.cjs" enterprise-member-limit-set --user-id <userId> --daily-limit 50 --confirm-limit-change

   # Revert to enterprise default daily limit
   node "{baseDir}/scripts/api.cjs" enterprise-member-limit-set --user-id <userId> --use-team-default --confirm-limit-change
   ```

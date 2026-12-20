# Search Filters

See [API response status codes](error-codes.md#external-api-response-status-codes) for HTTP and business outcomes.

Parameters for `node "{baseDir}/scripts/api.cjs" parse-v2`, `node "{baseDir}/scripts/api.cjs" more-words`, and `node "{baseDir}/scripts/api.cjs" search-v2`. Confirm
the live set with `node "{baseDir}/scripts/api.cjs" schema <cmd>`.

V2 supports fast, standard, beta, tag and keyword. Read [search modes](search-modes.md)
for mode rules. `more-words`, `search` and `parse` use the legacy V1 contract.

## New search flags

`--platform` is required for every mode. Fast, standard and beta require
`--sentence`. Tag requires `--tags`; keyword requires `--keywords`. For tag or
keyword, `--sentence` is optional. The default mode is fast. Submit the hard
filters the user chose.

| Flag | Meaning |
|------|---------|
| --project-id | Optional for `search-v2` only. Attach the task to a project you own. Omit from `parse-v2` |
| --mode | `fast`, `standard`, `beta`, `tag`, `keyword` |
| --search-data-mode | Tag and keyword only. `historical` (default) or `realtime` |
| --sentence | Creator requirement, up to 4000 characters |
| --locale | Response language, `en` or `zh` |
| --platform | TIKTOK / YOUTUBE / INSTAGRAM |
| --regions / --languages | Creator countries / languages, comma separated |
| --min-subscribers / --max-subscribers | Follower range |
| --avg-min / --avg-max | Average views (TikTok/YouTube), average likes (Instagram) |
| --view-min / --view-max | Separate Instagram views range |
| --use-median-play-count | Use median views on TikTok or YouTube with `--avg-min` / `--avg-max`, or Instagram with `--view-min` / `--view-max`. Uses the 2x price |
| --only-video-creators | Require Instagram video creators |
| --has-contact | Require a stored contact record |
| --has-direct-contact | Require a stored phone number or email |
| --has-tk-shop | Require stored TikTok Shop presence, TikTok only |
| --is-amz-partner | Require stored Amazon partner status, Instagram only |
| --has-video-cart | TikTok only. Require explicit post-level product anchors in stored data. Search V2 uses the advanced-filter price |
| --gender | Creator `male` / `female`; not audience gender. Uses the 2x advanced-filter price |
| --skin-colors / --ethnicities | Creator ethnicity / skin-color code keys, comma separated: `asian`, `black`, `latino`, `indian`, `white`, `middleEast`. Creator attribute, not audience. Uses the 2x advanced-filter price |
| --age-range | Creator age code key (`child`, `teen`, `youngAdult`, `middleAged`, `senior`) or numeric range (`18-24`, `25-34`, `35-44`, `45-54`, `55-64`, `65+`). Uses the 2x advanced-filter price |
| --main-category / --sub-category | Choose one [category pair](#content-filter-keys), e.g. `beauty` / `makeup` |
| --tone / --tones | One content-tone code key or a comma-separated list |
| --tone-exclude | Comma-separated list of content-tone code keys to exclude |
| --face-on-camera | Require the creator to appear on camera. Uses the 2x price |
| --format-tags / --scene-tags | Comma-separated content-format / scene code keys |
| --last-published-days | Require activity in the last 1–3650 days |
| --tags / --keywords / --exclude | Canonical tags, keywords and excluded topics |
| --expanded-query | Explicit rewritten recall text instead of the generated query |
| --focus-keyword | Keyword to prioritize |
| --match-precision-mode | `strict`, `balanced` or `fuzzy` |
| --bio-only | Match the search in creator profile text |
| --batches | Default 1. Fast, standard, tag and keyword max 10. Beta max 20 on compatible deployments |
| --visual | Beta optional visual screening |
| --product | Beta product description |
| --audience / --ideal-influencer | Product audience / creator preference; require --product |
| --idempotency-key | Stable submission/recovery key |
| --no-wait / --timeout | Return immediately / polling wait in seconds |
| --confirm-spend | Use existing user approval to exceed the local session budget |

There is no V2 search --limit. `task --limit 1–100 --offset N` only reads stored
rows for free. `search-next` inherits the source mode and hard filters. Use
`--batches` to change the next batch count within the authorized scope. Use `node "{baseDir}/scripts/api.cjs" schema <command>` to
inspect the installed helper. Use free preparation and saved `effectiveParameters`
to verify deployment support and the option actually applied.

Find a project with `favorites-projects`. Use its ID on `search-v2` when the user
asks to attach a search to it. The helper checks `supportsProjectRounds` on the free
preview. If the server does not confirm support, stop and keep the project selection.
Beta `--visual` can mark new creators LIKE or DISLIKE in that project.
Use it only when the user has approved those changes. Check
`effectiveParameters.projectId` on the result. Keep the same project on reads,
continuations and exports. Team summaries do not grant permission to attach searches.
See [project permissions and status](creator-workflows.md#project-favorites-and-excel).

Use the [content filter keys](#content-filter-keys) below. Check the returned
`effectiveParameters` for the selected values. `search-next` inherits the saved filters.

Paid advanced creator filters (`--skin-colors` / `--ethnicities`, `--gender`, `--age-range`,
`--face-on-camera`, `--has-contact`, `--has-direct-contact`, `--has-video-cart`, and
`--use-median-play-count`) are never inferred from `--sentence`; pass them explicitly
when requested. `--skin-colors` (alias `--ethnicities`) accepts only `asian`, `black`,
`latino`, `indian`, `white`, and `middleEast`. Combining multiple advanced filters
applies the multiplier once. Categories, tone, format and scene alone use the base
price. Check `quote.reserved` before submitting.

In fast, standard and beta, passing `--keywords ''` explicitly sends `keywords: []`: this disables only keyword
recall and keeps canonical-tag and semantic recall active. Omitting `--keywords`
allows the parser to generate keywords. Do not treat an empty array by itself as a
zero-recall diagnosis; inspect the saved effective parameters and recall funnel.

For TikTok and YouTube, `--avg-min` / `--avg-max` use average views by default.
Add `--use-median-play-count` to apply those bounds to median views.
For Instagram, choose either average likes (`--avg-min` / `--avg-max`) or views
(`--view-min` / `--view-max`). The view selection can use average or median.
Keep the median flag off for Instagram average likes.

```bash
node "{baseDir}/scripts/api.cjs" parse-v2 --platform YOUTUBE --mode keyword --keywords "bike fit" --avg-min 1000 --use-median-play-count
node "{baseDir}/scripts/api.cjs" parse-v2 --platform INSTAGRAM --mode keyword --keywords "bike fit" --view-min 1000 --use-median-play-count
```

## Content filter keys

Use the exact case shown below. Choose one main category and optionally one of
its subcategories. A subcategory alone is also valid. A dash means the main
category has no subcategories. The free-form lists for `--tags`, `--keywords`
and `--exclude` are separate from these keys.

| `--main-category` | `--sub-category` |
|---|---|
| `tech` | `phone3c`, `pcHardware`, `wearables`, `outdoorPowerTech`, `smartHome`, `deskSetup`, `techDiy`, `techNews`, `repair`, `ev` |
| `fashion` | `styling`, `panFashion`, `streetStyle`, `model`, `luxury`, `transformation` |
| `beauty` | `makeup`, `skincare`, `haircare`, `nails`, `personalCare` |
| `homeDecor` | `softDecor`, `hardcoreDiy`, `interiorDesign`, `cleaningStorage`, `gardening`, `furnitureRefurb` |
| `goodsRec` | `appliances`, `supermarket`, `discounts`, `outdoorGear`, `sportsGear`, `photoGear`, `secondhand` |
| `family` | `couples`, `parenting`, `baby`, `multipleKids`, `lgbtq`, `emotional` |
| `babyOnly` | — |
| `pets` | `cats`, `dogs`, `reptiles`, `exotic`, `vet` |
| `lifestyle` | `vlog`, `refinedLiving`, `homeLiving`, `luxuryLiving`, `pov`, `digitalNomad`, `retirement` |
| `sportsFitness` | `fitness`, `yoga`, `dance`, `cycling`, `hiking`, `ballSports`, `proAthlete`, `fatLoss` |
| `outdoorTravel` | `rv`, `camping`, `wildSurvival`, `fishing`, `sailing`, `roadTrip`, `cityTravel`, `intlTravel` |
| `food` | `mukbang`, `restaurantReview`, `cooking`, `healthyEating`, `fatLossMeals`, `mealPrep`, `chef` |
| `diyArt` | `crafts`, `woodworking`, `models`, `print3d`, `painting`, `instruments`, `streetArt`, `designer` |
| `entertainment` | `pranks`, `couplesSkits`, `campusSkits`, `familySkits`, `streetInterviews`, `cosplay`, `asmr` |
| `gaming` | `pcGames`, `mobileGames`, `consoleGames`, `gameReviews`, `esportsPlayers` |
| `comedy` | `funnySkits`, `sketchComedy`, `standup` |
| `knowledge` | `science`, `humanitiesHistory`, `natureClimate`, `books`, `apps`, `lifeHacks`, `funFacts`, `news` |
| `professional` | `softwareDev`, `finance`, `teacher`, `doctor`, `agriculture`, `legal`, `immigration`, `careerTips`, `ecommerce`, `sideHustle` |
| `finance` | `personalFinance`, `investingTrading`, `web3Crypto`, `businessInsights`, `realEstate`, `insuranceTax` |
| `ai` | `aiNews`, `aiProductivity`, `aiCreativeArt`, `aiSoftware`, `aiHardware`, `aiTutorials`, `aiMonetization` |
| `education` | `studyVlog`, `examsAdmission`, `campusLife`, `languageLearning`, `studyAbroad` |
| `contentCreation` | `photoTutorials`, `videoEditing`, `vfxTutorials`, `imageEditing` |
| `music` | `singer`, `instruments`, `djElectronic`, `productionArranging`, `studioGear` |
| `other` | — |

**Tone.** Use `--tone` for one choice or `--tones` for a comma-separated list.
Use `--tone-exclude` to omit other tones. Choose distinct included and excluded keys.

`luxurious`, `goodLooking`, `cute`, `downToEarth`, `refinedAesthetic`, `risque`, `authoritative`, `funny`, `healing`

**Video formats** (`--format-tags`)

`voiceOver`, `unboxing`, `vlog`, `skit`, `pov`, `tutorial`, `comparison`, `beforeAfter`, `montage`, `prank`, `reaction`, `asmr`, `grwm`, `ootd`, `newsAnchor`, `storytime`, `funnySkits`, `dance`, `cosplay`, `streetInterview`, `science`, `gameHighlights`, `styling`, `aiGenerated`, `diy`

**Scenes** (`--scene-tags`)

`outdoorNature`, `cityStreet`, `homeLiving`, `kitchen`, `office`, `bedroom`, `carInterior`, `deskSetup`, `mall`, `bathroom`, `gym`, `campus`, `restaurant`, `stage`, `sportsField`, `hospital`, `hotel`, `airport`, `wardrobe`, `gameScene`

Each list supports up to 50 comma-separated choices. To prevent the parser from
adding a tone, format or scene, send `--tones ''`, `--format-tags ''` or
`--scene-tags ''` respectively. These send empty arrays. Omit a flag to allow
suggestions. An empty entry inside a comma-separated list is invalid.

The format and scene codes cover related labels. For an exact match, the
following website labels are also accepted. For example, `unboxing` covers several formats including product
reviews, while `产品开箱` selects just the unboxing label.

<details>
<summary>Exact video format labels</summary>

`口播讲解`, `Vlog日常`, `第一视角POV`, `剧情演绎`, `产品开箱`, `教程步骤`, `混剪`, `搞笑段子`, `前后对比`, `Reaction`, `产品特写`, `对比评测`, `挑战整蛊`, `舞蹈`, `OOTD`, `沉浸式ASMR`, `穿搭带货`, `游戏集锦`, `Cosplay`, `美食探店`, `穿搭分享`, `穿搭展示`, `GRWM`, `好物推荐`, `产品推荐`, `科普`, `游戏实况`, `新闻播报`, `街头采访`, `知识分享`, `动画`, `DIY`, `动漫剪辑`, `音乐`, `探店`, `开箱`, `街拍`, `好物分享`, `游戏测评`, `生活妙招`, `吃播`, `作品展示`, `游戏攻略`, `绘画`, `产品测评`, `生活记录`, `烹饪`, `舞蹈挑战`, `宠物日常`, `翻唱`, `ASMR`, `搞笑`, `Meme`, `变装`, `游戏技巧`, `AI生成`, `宠物互动`, `游戏解说`, `情侣互动`, `Storytime`, `烹饪教程`, `播客`, `Lipsync`, `舞蹈教学`, `食谱分享`, `幕后花絮`, `角色扮演`, `情侣段子`, `足球集锦`, `健身`, `家居改造`, `RoomTour`, `短剧`, `DIY教程`, `影视剪辑`, `美食制作`, `运动集锦`, `3D动画`, `测评`, `滑雪`, `健身日常`, `运动日常`, `训练日常`, `直播切片`, `生活Vlog`, `生活VLOG`, `Skit`, `POV第一视角`, `transition`, `穿搭`, `故事分享`, `科普讲解`, `AI动画`

</details>

<details>
<summary>Exact scene labels</summary>

`户外自然`, `城市街头`, `居家生活`, `室内`, `卧室`, `厨房`, `车内`, `办公室`, `商场`, `校园`, `健身房`, `浴室`, `餐厅`, `游戏场景`, `舞台`, `工作室`, `桌搭`, `海边`, `家庭`, `咖啡馆`, `演唱会`, `教室`, `足球场`, `酒店`, `医院`, `发廊`, `篮球场`, `书房`, `体育场`, `农场`, `球场`, `车库`, `舞蹈室`, `机场`, `客厅`, `化妆间`, `美甲店`, `录音棚`, `美容院`, `泳池`, `衣帽间`, `演播室`, `酒吧`, `咖啡店`, `音乐节`, `夜店`, `婚礼现场`, `超市`, `高尔夫球场`, `滑雪场`, `马场`, `试衣间`, `海滩`, `实验室`, `摄影棚`, `展会`, `直播间`, `花园`, `宿舍`, `电影院`, `游乐园`, `书店`, `庭院`, `红毯`, `冰场`, `博物馆`, `露营地`, `游艇`, `会议室`, `宠物店`, `图书馆`, `赛车场`, `儿童房`, `迪士尼`, `滑板公园`, `排球场`, `户外`, `街头`, `家居`, `家居生活`, `生活场景`, `书桌`, `桌面`, `化妆台`, `学校`, `录音室`, `诊所`, `飞机`

</details>

## Filter Priority by User Intent

| Intent | Key flags |
|--------|-----------|
| Niche sourcing | `--sentence`, `--platform` |
| Regional targeting | `--regions` |
| Budget-constrained | `--min-subscribers`, `--max-subscribers` |
| Outreach-ready | `--has-contact` |
| Creator language | `--languages` |
| Performance floor | `--avg-min` |
| TikTok storefront | `--has-tk-shop` |
| Creator ethnicity / skin color | `--skin-colors` (or `--ethnicities`: `asian`, `black`, `latino`, `indian`, `white`, `middleEast`) |
| Recent activity | `--last-published-days` |

## Result and export filters

Use `task --task-id <id>` to read results. For a task created on the website,
pass its exact `--task-id` and `--project-id` together. These controls require a
compatible deployment. They scope stored results and Excel output.

| Flag | Meaning |
|------|---------|
| --attitude | `NORATE` (pending review), `LIKE` (favorite), `SUPERLIKE` or `DISLIKE` (NO) |
| --include-similar-favorites | Include related similar-search favorites in the eligible favorite result scope |
| --has-email | Apply the website contact availability filter. Check the returned email field before promising an email |
| --updated-within-60-days | Only creators who posted in the last 60 days |
| --has-tk-shop | Filter stored rows for TikTok Shop presence |
| --is-amz-partner | Filter stored rows for Amazon partner status |

`task --offset` and `--limit` control the free page read. `search-export --task-id
<id> --output <path>` accepts the same result filters and `--project-id`, and
downloads the matching scope to a new `.xlsx` file for free. Creator emails are
omitted unless `--include-emails` is set. Check the generated file before
reporting the export complete.

For a project-bound V2 round, filters apply to the delivered creators. A
`DISLIKE` filter can find a creator marked NO after delivery. It cannot recover
creators who failed initial screening.

## `similar` Filters

`node "{baseDir}/scripts/api.cjs" similar` accepts these optional filters to narrow lookalike results:

| Flag | Notes |
|------|-------|
| `--regions` | ISO Alpha-2 codes |
| `--languages` | BCP-47 codes |
| `--min-subscribers` | Min follower count |
| `--max-subscribers` | Max follower count |
| `--min-avg-views` | Min avg views (TT/YT) |
| `--max-avg-views` | Max avg views (TT/YT) |
| `--min-avg-likes` | Min avg likes (IG) |
| `--max-avg-likes` | Max avg likes (IG) |
| `--has-video-cart` | TikTok only. Check deployment support before paying for this filter |
| `--dedup-days` | Skip creators seen in past N days (default 3, 0 = off) |

## Using `parse-v2` and legacy `more-words`

`parse-v2 --mode` previews V2 preparation and quote; search obtains this preparation
automatically. `more-words` is a legacy V1 utility, not part of V2 execution.

```bash
# Preview tags + keywords before committing to a search
node "{baseDir}/scripts/api.cjs" parse-v2 --sentence "fitness creators US" --platform YOUTUBE

# Get more keyword suggestions, excluding what you already have
node "{baseDir}/scripts/api.cjs" more-words --sentence "fitness creators US" --platform YOUTUBE \
  --exclude "home workouts,home fitness"
```

Use `parse-v2` to propose keywords and canonical tags. For Fast and Standard,
follow the [selection workflow](search-workflow.md#search-workflow) before a
paid call. Inspect the preview's `parameters` for the effective lists. Pass
the chosen lists explicitly, including an empty string for a declined list.

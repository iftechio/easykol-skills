import { EXIT, fail } from './core'

// Keep the website's category pairs. A subcategory can occur under more than one parent.
const categories: Record<string, readonly string[]> = {
  tech: ['phone3c', 'pcHardware', 'wearables', 'outdoorPowerTech', 'smartHome', 'deskSetup', 'techDiy', 'techNews', 'repair', 'ev'],
  fashion: ['styling', 'panFashion', 'streetStyle', 'model', 'luxury', 'transformation'],
  beauty: ['makeup', 'skincare', 'haircare', 'nails', 'personalCare'],
  homeDecor: ['softDecor', 'hardcoreDiy', 'interiorDesign', 'cleaningStorage', 'gardening', 'furnitureRefurb'],
  goodsRec: ['appliances', 'supermarket', 'discounts', 'outdoorGear', 'sportsGear', 'photoGear', 'secondhand'],
  family: ['couples', 'parenting', 'baby', 'multipleKids', 'lgbtq', 'emotional'],
  babyOnly: [],
  pets: ['cats', 'dogs', 'reptiles', 'exotic', 'vet'],
  lifestyle: ['vlog', 'refinedLiving', 'homeLiving', 'luxuryLiving', 'pov', 'digitalNomad', 'retirement'],
  sportsFitness: ['fitness', 'yoga', 'dance', 'cycling', 'hiking', 'ballSports', 'proAthlete', 'fatLoss'],
  outdoorTravel: ['rv', 'camping', 'wildSurvival', 'fishing', 'sailing', 'roadTrip', 'cityTravel', 'intlTravel'],
  food: ['mukbang', 'restaurantReview', 'cooking', 'healthyEating', 'fatLossMeals', 'mealPrep', 'chef'],
  diyArt: ['crafts', 'woodworking', 'models', 'print3d', 'painting', 'instruments', 'streetArt', 'designer'],
  entertainment: ['pranks', 'couplesSkits', 'campusSkits', 'familySkits', 'streetInterviews', 'cosplay', 'asmr'],
  gaming: ['pcGames', 'mobileGames', 'consoleGames', 'gameReviews', 'esportsPlayers'],
  comedy: ['funnySkits', 'sketchComedy', 'standup'],
  knowledge: ['science', 'humanitiesHistory', 'natureClimate', 'books', 'apps', 'lifeHacks', 'funFacts', 'news'],
  professional: ['softwareDev', 'finance', 'teacher', 'doctor', 'agriculture', 'legal', 'immigration', 'careerTips', 'ecommerce', 'sideHustle'],
  finance: ['personalFinance', 'investingTrading', 'web3Crypto', 'businessInsights', 'realEstate', 'insuranceTax'],
  ai: ['aiNews', 'aiProductivity', 'aiCreativeArt', 'aiSoftware', 'aiHardware', 'aiTutorials', 'aiMonetization'],
  education: ['studyVlog', 'examsAdmission', 'campusLife', 'languageLearning', 'studyAbroad'],
  contentCreation: ['photoTutorials', 'videoEditing', 'vfxTutorials', 'imageEditing'],
  music: ['singer', 'instruments', 'djElectronic', 'productionArranging', 'studioGear'],
  other: [],
}

export const mainCategories = Object.keys(categories)
export const subCategories = [...new Set(Object.values(categories).flat())]
export const tones = [
  'luxurious', 'goodLooking', 'cute', 'downToEarth', 'refinedAesthetic', 'risque', 'authoritative',
  'funny', 'healing',
]
export const skinColors = ['asian', 'black', 'latino', 'indian', 'white', 'middleEast']
export const ages = [
  'child', 'teen', 'youngAdult', 'middleAged', 'senior', '18-24', '25-34', '35-44', '45-54', '55-64',
  '65+',
]
export const formatCodes = [
  'voiceOver', 'unboxing', 'vlog', 'skit', 'pov', 'tutorial', 'comparison', 'beforeAfter', 'montage',
  'prank', 'reaction', 'asmr', 'grwm', 'ootd', 'newsAnchor', 'storytime', 'funnySkits', 'dance',
  'cosplay', 'streetInterview', 'science', 'gameHighlights', 'styling', 'aiGenerated', 'diy',
]
export const sceneCodes = [
  'outdoorNature', 'cityStreet', 'homeLiving', 'kitchen', 'office', 'bedroom', 'carInterior',
  'deskSetup', 'mall', 'bathroom', 'gym', 'campus', 'restaurant', 'stage', 'sportsField', 'hospital',
  'hotel', 'airport', 'wardrobe', 'gameScene',
]

// The expanded website picker also accepts exact labels. Keep them literal since a
// compact code can expand to several labels, which would change an exact filter.
const formatLabels = [
  '口播讲解', 'Vlog日常', '第一视角POV', '剧情演绎', '产品开箱', '教程步骤', '混剪', '搞笑段子', '前后对比', 'Reaction', '产品特写',
  '对比评测', '挑战整蛊', '舞蹈', 'OOTD', '沉浸式ASMR', '穿搭带货', '游戏集锦', 'Cosplay', '美食探店', '穿搭分享', '穿搭展示', 'GRWM',
  '好物推荐', '产品推荐', '科普', '游戏实况', '新闻播报', '街头采访', '知识分享', '动画', 'DIY', '动漫剪辑', '音乐', '探店',
  '开箱', '街拍', '好物分享', '游戏测评', '生活妙招', '吃播', '作品展示', '游戏攻略', '绘画', '产品测评', '生活记录', '烹饪', '舞蹈挑战',
  '宠物日常', '翻唱', 'ASMR', '搞笑', 'Meme', '变装', '游戏技巧', 'AI生成', '宠物互动', '游戏解说', '情侣互动', 'Storytime',
  '烹饪教程', '播客', 'Lipsync', '舞蹈教学', '食谱分享', '幕后花絮', '角色扮演', '情侣段子', '足球集锦', '健身', '家居改造', 'RoomTour',
  '短剧', 'DIY教程', '影视剪辑', '美食制作', '运动集锦', '3D动画', '测评', '滑雪', '健身日常', '运动日常', '训练日常', '直播切片', '生活Vlog',
  '生活VLOG', 'Skit', 'POV第一视角', 'transition', '穿搭', '故事分享', '科普讲解', 'AI动画',
]
const sceneLabels = [
  '户外自然', '城市街头', '居家生活', '室内', '卧室', '厨房', '车内', '办公室', '商场', '校园', '健身房', '浴室', '餐厅', '游戏场景', '舞台',
  '工作室', '桌搭', '海边', '家庭', '咖啡馆', '演唱会', '教室', '足球场', '酒店', '医院', '发廊', '篮球场', '书房', '体育场', '农场',
  '球场', '车库', '舞蹈室', '机场', '客厅', '化妆间', '美甲店', '录音棚', '美容院', '泳池', '衣帽间', '演播室', '酒吧', '咖啡店', '音乐节',
  '夜店', '婚礼现场', '超市', '高尔夫球场', '滑雪场', '马场', '试衣间', '海滩', '实验室', '摄影棚', '展会', '直播间', '花园', '宿舍', '电影院',
  '游乐园', '书店', '庭院', '红毯', '冰场', '博物馆', '露营地', '游艇', '会议室', '宠物店', '图书馆', '赛车场', '儿童房', '迪士尼', '滑板公园',
  '排球场', '户外', '街头', '家居', '家居生活', '生活场景', '书桌', '桌面', '化妆台', '学校', '录音室', '诊所', '飞机',
]

function check(value: string, flag: string, allowed: readonly string[]) {
  if (!allowed.includes(value))
    fail(EXIT.PARAMS, `${flag} expects one of ${allowed.join('|')} (got ${value || 'empty value'})`)
  return value
}

function single(value: string | undefined, flag: string, allowed: readonly string[]) {
  return value === undefined ? undefined : check(value.trim(), flag, allowed)
}

function multiple(value: string | undefined, flag: string, allowed: readonly string[], clearable = false) {
  if (value === undefined) return
  // Omission lets the parser infer these filters. An explicit empty list disables inference.
  if (clearable && value === '') return []
  const items = value.split(',')
  if (items.length > 50) fail(EXIT.PARAMS, `${flag} accepts at most 50 values`)
  return items.map(item => check(item.trim(), flag, allowed))
}

export function taxonomyFilters(opts: Record<string, string | undefined>) {
  if (opts.skinColors !== undefined && opts.ethnicities !== undefined)
    fail(EXIT.PARAMS, 'Use --skin-colors or --ethnicities')
  if (opts.tone !== undefined && opts.tones !== undefined)
    fail(EXIT.PARAMS, 'Use --tone or --tones')
  const mainCategory = single(opts.mainCategory, '--main-category', mainCategories)
  if (mainCategory && !categories[mainCategory].length && opts.subCategory !== undefined)
    fail(EXIT.PARAMS, `${mainCategory} has no --sub-category options`)
  const subCategory = single(opts.subCategory, '--sub-category', mainCategory ? categories[mainCategory] : subCategories)
  const tone = multiple(opts.tones, '--tones', tones, true) ?? single(opts.tone, '--tone', tones)
  const toneExclude = multiple(opts.toneExclude, '--tone-exclude', tones)
  if (toneExclude?.some(key => Array.isArray(tone) ? tone.includes(key) : tone === key))
    fail(EXIT.PARAMS, 'A tone cannot be both included and excluded')
  return {
    mainCategory, subCategory, tone, toneExclude,
    skinColor: multiple(opts.skinColors ?? opts.ethnicities, '--skin-colors / --ethnicities', skinColors),
    ageRange: single(opts.ageRange, '--age-range', ages),
    formatTags: multiple(opts.formatTags, '--format-tags', [...formatCodes, ...formatLabels], true),
    sceneTags: multiple(opts.sceneTags, '--scene-tags', [...sceneCodes, ...sceneLabels], true),
  }
}

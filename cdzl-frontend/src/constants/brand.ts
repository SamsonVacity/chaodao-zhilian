export const BRAND = {
  productName: '超导智联',
  chineseName: '超导智联',
  displayName: '超导智联 · Superlink',
  tagline: 'AI 创作平台',
  descriptor: '全栈 AI 创作 SaaS 平台',
  team: '超导智联团队',
  credit: '由超导智联团队倾力开发',
  douyinLabel: '抖音：林亦 91472902104',
  douyinUrl: 'https://www.douyin.com/user/MS4wLjABAAAA91472902104',
  liveSchedule: '每晚 9 点随缘直播',
} as const

export const BRAND_COPY = {
  short: BRAND.displayName,
  compact: `${BRAND.chineseName} · ${BRAND.tagline}`,
  full: `${BRAND.displayName}｜${BRAND.credit}`,
  social: `${BRAND.douyinLabel}｜${BRAND.liveSchedule}`,
} as const

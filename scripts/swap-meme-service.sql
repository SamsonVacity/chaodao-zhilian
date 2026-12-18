-- 首页 8 卡换位：用「表情工坊」替换「流市场」。
-- 在 superlink 库执行；seed.ts 只对新库生效，现有库必须执行本脚本。
-- 注意：TypeORM 默认使用 camelCase 列名，Postgres 里要带双引号。

BEGIN;

DELETE FROM services WHERE name = 'meme-studio';

UPDATE services
SET
  name = 'meme-studio',
  "displayName" = '表情工坊',
  description = 'AI 配文 + 模板合成，填上文案就能出图，支持静态表情和 GIF 动图。',
  url = 'https://www.cdzl.cloud/meme',
  status = 'active',
  "showOnStar" = TRUE,
  "starIcon" = '✦',
  "starColor" = '#EC4899',
  "starColor2" = '#F43F5E',
  "starSubtitle" = 'Meme Studio',
  "sortOrder" = 5,
  "updatedAt" = NOW()
WHERE name = 'flow-market';

COMMIT;

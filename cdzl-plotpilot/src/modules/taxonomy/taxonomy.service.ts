import { Injectable, Logger } from '@nestjs/common';

/** 分类法服务 — 题材树 + 开场白配置 */
@Injectable()
export class TaxonomyService {
  private readonly logger = new Logger(TaxonomyService.name);

  getBuiltinBundle(bundleId: string) {
    // 内置中文题材树 V1
    if (bundleId === 'builtin_cn_v1') {
      return {
        version: '1.0.0',
        id: 'builtin_cn_v1',
        label: '中文网络小说题材树',
        categories: [
          { id: 'xianxia', label: '仙侠', subcategories: ['修真', '洪荒', '古典仙侠', '现代修真'] },
          { id: 'xuanhuan', label: '玄幻', subcategories: ['东方玄幻', '异界大陆', '高武世界', '王朝争霸'] },
          { id: 'dushi', label: '都市', subcategories: ['都市生活', '都市异能', '重生', '商战'] },
          { id: 'lishi', label: '历史', subcategories: ['架空历史', '历史穿越', '历史传奇', '秦/汉/唐/宋/明/清'] },
          { id: 'kehuan', label: '科幻', subcategories: ['星际文明', '未来世界', '末世', '赛博朋克'] },
          { id: 'yanqing', label: '言情', subcategories: ['古代言情', '现代言情', '校园', '总裁'] },
          { id: 'xuanyi', label: '悬疑', subcategories: ['悬疑推理', '灵异', '探险', '盗墓'] },
          { id: 'youxi', label: '游戏', subcategories: ['网游', '电竞', '虚拟现实', '游戏异界'] },
          { id: 'wuxia', label: '武侠', subcategories: ['传统武侠', '新派武侠', '武侠言情', '国术'] },
          { id: 'junshi', label: '军事', subcategories: ['战争幻想', '抗战', '特种兵', '谍战'] },
        ],
      };
    }
    throw new Error(`Bundle ${bundleId} not found`);
  }

  getOpeningProfiles(profileId: string) {
    if (profileId === 'opening_pattern_profiles_cn_v1') {
      return {
        version: '1.0.0',
        id: 'opening_pattern_profiles_cn_v1',
        label: '中文小说开场白模式',
        patterns: [
          { id: 'cold_open', label: '冷开场', description: '直接从场景切入，无背景介绍', examples: ['战斗场景', '对话开场', '惊悚画面'] },
          { id: 'world_intro', label: '世界观引入', description: '先铺垫世界观设定', examples: ['异世界降临', '系统觉醒', '末日降临'] },
          { id: 'flashback', label: '倒叙开场', description: '从结局或高潮倒推', examples: ['巅峰时刻回顾', '末日独白', '重生记忆'] },
          { id: 'daily_life', label: '日常切入', description: '从平淡日常逐渐过渡', examples: ['校园日常', '上班日常', '修行日常'] },
          { id: 'mystery_hook', label: '悬疑钩子', description: '用悬念吸引读者', examples: ['神秘来信', '失踪事件', '未解之谜'] },
          { id: 'prophecy', label: '预言开场', description: '用预言/命运铺垫主线', examples: ['天命之子', '诅咒预言', '轮回宿命'] },
        ],
      };
    }
    throw new Error(`Profile ${profileId} not found`);
  }
}

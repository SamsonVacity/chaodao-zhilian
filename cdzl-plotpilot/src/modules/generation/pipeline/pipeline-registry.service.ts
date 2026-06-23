/**
 * PipelineRegistryService — 管线注册表
 *
 * 对标原始 PlotPilot-4.6.0 engine/pipelines/registry.py。
 *
 * 支持按题材（genre）匹配不同的生成管线配置，
 * 实现题材特定的上下文注入、写作规则和风格约束。
 */

import { Injectable, Logger } from '@nestjs/common';

// ==================== 接口定义 ====================

export interface GenrePipelineConfig {
  /** 题材标识 */
  genre: string;
  /** 题材别名（用于匹配） */
  aliases: string[];
  /** 系统注入的上下文指令 */
  contextDirectives: string[];
  /** 写作规则 */
  writingRules: string[];
  /** 角色设定要求 */
  personaRequirements: string[];
  /** 风格约束 */
  styleConstraints: string[];
  /** 验证规则（额外） */
  validationRules: string[];
}

export interface PipelineMatchResult {
  genre: string;
  config: GenrePipelineConfig;
  /** 上下文注入文本（直接追加到 LLM prompt） */
  contextInjection: string;
}

@Injectable()
export class PipelineRegistryService {
  private readonly logger = new Logger(PipelineRegistryService.name);

  /** 内置题材管线配置 */
  private readonly registry: GenrePipelineConfig[] = [
    {
      genre: 'wuxia',
      aliases: ['武侠', '仙侠', '玄幻', '江湖', '武林'],
      contextDirectives: [
        '本文为武侠/仙侠题材，需遵循以下规则：',
      ],
      writingRules: [
        '禁止一招毙敌（保留战斗过程）',
        '禁止使用现代网络用语',
        '修炼体系设定需前后一致',
        '武功招式命名需有来源和逻辑',
        '内功心法需与角色性格匹配',
        '禁止出现"系统面板""数据化"等网游元素（除非设定如此）',
        '奇遇需有铺垫，不可凭空获得',
      ],
      personaRequirements: [
        '主角成长弧线需清晰',
        '正反派动机需合理',
        '配角不可沦为工具人',
      ],
      styleConstraints: [
        '战斗描写需有节奏感（快慢交替）',
        '修炼过程需有体感描写（气息、经脉、丹田）',
        '江湖氛围需通过对话和场景体现',
      ],
      validationRules: [
        '检查武功名称是否前后一致',
        '检查修炼等级体系是否自洽',
        '检查江湖规矩是否被破坏',
      ],
    },
    {
      genre: 'romance',
      aliases: ['言情', '爱情', '恋爱', '都市言情', '现代言情'],
      contextDirectives: [
        '本文为言情/爱情题材，需遵循以下规则：',
      ],
      writingRules: [
        '感情线需有渐进过程，不可一见钟情后直接在一起',
        '冲突需来源于角色性格差异而非外部巧合',
        '配角感情线不可喧宾夺主',
        '禁止"霸道总裁爱上我"式工业糖精',
      ],
      personaRequirements: [
        '男女主各自有独立人格和目标',
        '感情发展需有合理的阻碍和突破',
      ],
      styleConstraints: [
        '情感描写需细腻但不矫情',
        '对话需体现角色性格差异',
        '场景氛围需配合感情阶段',
      ],
      validationRules: [
        '检查感情进展是否过快',
        '检查角色行为是否OOC',
      ],
    },
    {
      genre: 'mystery',
      aliases: ['推理', '悬疑', '侦探', '刑侦', '犯罪'],
      contextDirectives: [
        '本文为推理/悬疑题材，需遵循以下规则：',
      ],
      writingRules: [
        '线索需公平呈现给读者（不可隐藏关键信息）',
        '红鲱鱼（误导线索）需有合理交代',
        '凶手需在前期出现过',
        '推理过程需逻辑自洽',
        '禁止"超自然力量"作为终极解答（除非一开始就明确是奇幻推理）',
      ],
      personaRequirements: [
        '侦探角色需有独特推理方法',
        '嫌疑人有各自的动机和不在场证明',
      ],
      styleConstraints: [
        '悬疑氛围需层层递进',
        '线索揭示节奏需把控',
        '反转需有前期铺垫',
      ],
      validationRules: [
        '检查线索是否前后矛盾',
        '检查时间线是否自洽',
        '检查动机是否充分',
      ],
    },
    {
      genre: 'scifi',
      aliases: ['科幻', '未来', '星际', '赛博朋克', '末世'],
      contextDirectives: [
        '本文为科幻题材，需遵循以下规则：',
      ],
      writingRules: [
        '科技设定需有逻辑基础（硬科幻）或主题一致性（软科幻）',
        '世界观的物理规则一旦建立不可随意更改',
        '未来社会的政治经济结构需有合理推演',
        '禁止"遇事不决量子力学"',
      ],
      personaRequirements: [
        '角色对科技的态度需符合其背景',
        '科学家角色需有专业知识体现',
      ],
      styleConstraints: [
        '科技描写需准确但不晦涩',
        '未来感需通过细节体现而非堆砌术语',
      ],
      validationRules: [
        '检查科技设定是否前后矛盾',
        '检查时间线是否合理',
      ],
    },
    {
      genre: 'historical',
      aliases: ['历史', '古代', '架空历史', '穿越'],
      contextDirectives: [
        '本文为历史/古代题材，需遵循以下规则：',
      ],
      writingRules: [
        '时代背景设定需有历史依据（或架空设定的内部一致性）',
        '人物言行需符合时代特征',
        '禁止出现现代物品和概念',
        '官制/服饰/饮食需与朝代匹配',
        '战争描写需符合当时的军事技术',
      ],
      personaRequirements: [
        '角色价值观需符合时代背景',
        '社会阶层需影响角色行为',
      ],
      styleConstraints: [
        '对话可适度文言但不影响可读性',
        '环境描写需体现时代特色',
        '礼仪规范需准确',
      ],
      validationRules: [
        '检查时代错位（anachronism）',
        '检查历史事件是否被随意修改',
      ],
    },
  ];

  /** 默认通用管线配置 */
  private readonly defaultConfig: GenrePipelineConfig = {
    genre: 'default',
    aliases: [],
    contextDirectives: [],
    writingRules: [
      '保持叙事风格一致',
      '角色行为需符合其性格设定',
      '世界观设定需前后一致',
    ],
    personaRequirements: [],
    styleConstraints: [
      '语言流畅生动',
      '描写具体而非抽象',
      '对话需体现角色性格',
    ],
    validationRules: [
      '检查角色一致性',
      '检查世界观一致性',
    ],
  };

  // ========================================================================
  // 主入口
  // ========================================================================

  /**
   * 根据题材匹配管线配置。
   *
   * @param genre 题材名称（如 "武侠"、"wuxia"）
   * @returns 匹配结果，包含配置和上下文注入文本
   */
  matchPipeline(genre?: string): PipelineMatchResult {
    if (!genre) {
      return this.buildResult(this.defaultConfig);
    }

    const normalizedGenre = genre.toLowerCase().trim();

    // 精确匹配
    for (const config of this.registry) {
      if (config.genre === normalizedGenre) {
        return this.buildResult(config);
      }
      for (const alias of config.aliases) {
        if (alias.toLowerCase() === normalizedGenre) {
          return this.buildResult(config);
        }
      }
    }

    // 模糊匹配（包含关系）
    for (const config of this.registry) {
      for (const alias of config.aliases) {
        if (
          normalizedGenre.includes(alias.toLowerCase()) ||
          alias.toLowerCase().includes(normalizedGenre)
        ) {
          this.logger.log(`Fuzzy matched genre "${genre}" → "${config.genre}"`);
          return this.buildResult(config);
        }
      }
    }

    // 默认
    this.logger.log(`No matching pipeline for genre "${genre}", using default`);
    return this.buildResult(this.defaultConfig);
  }

  /**
   * 获取所有已注册的题材
   */
  getRegisteredGenres(): string[] {
    return this.registry.map((c) => c.genre);
  }

  /**
   * 注册自定义题材管线
   */
  registerPipeline(config: GenrePipelineConfig): void {
    const existing = this.registry.findIndex((c) => c.genre === config.genre);
    if (existing >= 0) {
      this.registry[existing] = config;
      this.logger.log(`Updated pipeline for genre "${config.genre}"`);
    } else {
      this.registry.push(config);
      this.logger.log(`Registered new pipeline for genre "${config.genre}"`);
    }
  }

  // ========================================================================
  // 私有方法
  // ========================================================================

  private buildResult(config: GenrePipelineConfig): PipelineMatchResult {
    const parts: string[] = [];

    // 上下文指令
    if (config.contextDirectives.length > 0) {
      parts.push('=== 题材专属规则 ===');
      parts.push(...config.contextDirectives);
    }

    // 写作规则
    if (config.writingRules.length > 0) {
      parts.push('\n【写作规则】');
      parts.push(...config.writingRules.map((r) => `- ${r}`));
    }

    // 角色设定要求
    if (config.personaRequirements.length > 0) {
      parts.push('\n【角色要求】');
      parts.push(...config.personaRequirements.map((r) => `- ${r}`));
    }

    // 风格约束
    if (config.styleConstraints.length > 0) {
      parts.push('\n【风格约束】');
      parts.push(...config.styleConstraints.map((r) => `- ${r}`));
    }

    return {
      genre: config.genre,
      config,
      contextInjection: parts.join('\n'),
    };
  }
}

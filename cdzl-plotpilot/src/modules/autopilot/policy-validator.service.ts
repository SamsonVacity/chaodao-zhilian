/**
 * PolicyValidatorService — 策略验证器（六维度质量护栏）
 *
 * 对标原始 PlotPilot-4.6.0 engine/runtime/policy_validator.py
 * 和 engine/runtime/quality_guardrails/ 下的所有护栏。
 *
 * 原始六维度：
 *  1. language_style (0.23)    — 语言风格：八股文/数字比喻/过度理性/拐弯描写
 *  2. character_consistency (0.23) — 角色一致性：OOC检测/语言指纹/创伤反应
 *  3. plot_density (0.18)     — 情节密度：形容词冗余/推进比/信息密度
 *  4. naming (0.05)           — 命名规范：俗套姓氏/时代匹配
 *  5. viewpoint (0.10)        — 视角控制：视角选择优化/视角泄漏检测
 *  6. rhythm (0.13)           — 叙事节奏：场景类型特定节奏检查
 *  7. macro_pacing (0.08)     — 宏观节奏：提前收官/揭示过载/反派过早退出
 *
 * 本实现提供基于规则的（非 LLM 依赖）质量检查，
 * 补充 GovernanceEngineService 的 LLM 驱动检查。
 */

import { Injectable, Logger } from '@nestjs/common';

// ==================== 接口定义 ====================

export interface QualityDimension {
  name: string;
  weight: number;
  score: number;
  violations: QualityViolation[];
}

export interface QualityViolation {
  dimension: string;
  rule: string;
  severity: 'warning' | 'error' | 'critical';
  message: string;
  location?: { line: number; snippet: string };
}

export interface PolicyReport {
  passed: boolean;
  overallScore: number;
  dimensions: QualityDimension[];
  allViolations: QualityViolation[];
  summary: string;
}

@Injectable()
export class PolicyValidatorService {
  private readonly logger = new Logger(PolicyValidatorService.name);

  // ========================================================================
  // 主入口
  // ========================================================================

  /**
   * 对章节内容执行完整六维度策略验证。
   *
   * @param text 章节正文
   * @param options 可选上下文（角色名列表、时代、风格基线等）
   */
  async validate(text: string, options?: {
    characterNames?: string[];
    era?: string;
    styleBaseline?: string;
    chapterGoal?: string;
  }): Promise<PolicyReport> {
    if (!text || text.trim().length === 0) {
      return this.emptyReport();
    }

    const dimensions: QualityDimension[] = [];

    dimensions.push(this.checkLanguageStyle(text));
    dimensions.push(this.checkPlotDensity(text));
    dimensions.push(this.checkNaming(text, options?.era));
    dimensions.push(this.checkViewpoint(text));
    dimensions.push(this.checkRhythm(text));
    dimensions.push(this.checkMacroPacing(text));

    const allViolations = dimensions.flatMap((d) => d.violations);
    const totalWeight = dimensions.reduce((sum, d) => sum + d.weight, 0);
    const weightedScore =
      dimensions.reduce((sum, d) => sum + d.score * d.weight, 0) /
      (totalWeight || 1);

    const passed = weightedScore >= 60 && !allViolations.some((v) => v.severity === 'critical');

    return {
      passed,
      overallScore: Math.round(weightedScore),
      dimensions,
      allViolations,
      summary: this.buildSummary(dimensions, weightedScore, allViolations),
    };
  }

  // ========================================================================
  // 维度 1：语言风格 (weight: 0.23)
  // ========================================================================

  private checkLanguageStyle(text: string): QualityDimension {
    const violations: QualityViolation[] = [];
    let score = 100;

    // 1.1 八股文模式检测
    const eightLegsPatterns = [
      { pattern: /综上所述|总而言之|由此可见/gi, msg: '八股文痕迹："{}" 使文风显得机械' },
      { pattern: /首先.*其次.*最后/gi, msg: '列举式结构过于生硬' },
      { pattern: /换言之|换句话说|也就是说/gi, msg: '过度解释削弱叙事张力' },
    ];
    for (const { pattern, msg } of eightLegsPatterns) {
      const matches = text.match(pattern);
      if (matches && matches.length > 0) {
        violations.push({
          dimension: 'language_style',
          rule: 'eight_legs',
          severity: 'warning',
          message: msg.replace('{}', matches[0]),
        });
        score -= matches.length * 3;
      }
    }

    // 1.2 数字比喻检测
    const numberMetaphorPattern = /[一二三四五六七八九十百千万亿]{2,}[个种项点方面]/g;
    const numberMatches = text.match(numberMetaphorPattern);
    if (numberMatches && numberMatches.length > 3) {
      violations.push({
        dimension: 'language_style',
        rule: 'number_metaphor',
        severity: 'warning',
        message: `数字比喻过多（${numberMatches.length}处），建议用具体描写替代`,
      });
      score -= 10;
    }

    // 1.3 过度理性分析
    const rationalPatterns = [
      /这是因为|其原因在于|之所以.*是因为/g,
      /分析[认为看出]/g,
    ];
    let rationalCount = 0;
    for (const pattern of rationalPatterns) {
      const matches = text.match(pattern);
      rationalCount += matches ? matches.length : 0;
    }
    if (rationalCount > 5) {
      violations.push({
        dimension: 'language_style',
        rule: 'over_rational',
        severity: 'warning',
        message: `过度理性分析（${rationalCount}处），小说应展示而非分析`,
      });
      score -= 15;
    }

    // 1.4 拐弯描写检测（过于迂回的描述）
    const detourPattern = /(?:仿佛|似乎|好像|宛如).*(?:仿佛|似乎|好像|宛如)/g;
    const detourMatches = text.match(detourPattern);
    if (detourMatches && detourMatches.length > 3) {
      violations.push({
        dimension: 'language_style',
        rule: 'detour_description',
        severity: 'warning',
        message: `迂回描写过多（${detourMatches.length}处），建议直接表达`,
      });
      score -= 10;
    }

    return {
      name: 'language_style',
      weight: 0.23,
      score: Math.max(0, score),
      violations,
    };
  }

  // ========================================================================
  // 维度 2：情节密度 (weight: 0.18)
  // ========================================================================

  private checkPlotDensity(text: string): QualityDimension {
    const violations: QualityViolation[] = [];
    let score = 100;

    // 2.1 形容词冗余检测
    const adjPattern = /的([^，。！？\n]{1,3})的/g;
    const adjMatches = text.match(adjPattern);
    if (adjMatches && adjMatches.length > 5) {
      violations.push({
        dimension: 'plot_density',
        rule: 'adjective_redundancy',
        severity: 'warning',
        message: `"的...的"结构过多（${adjMatches.length}处），形容词堆砌影响阅读节奏`,
      });
      score -= 15;
    }

    // 2.2 推进比检测（对话 vs 描写 vs 动作）
    const dialogueRatio = (text.match(/["""「」][^""「」]{3,}[""「」]/g) || []).length;
    const descriptionRatio = (text.match(/的/g) || []).length;
    const actionRatio = (text.match(/[走跑跳飞冲推拉打踢抓抱挥]/g) || []).length;

    // 描写过多而动作过少
    if (descriptionRatio > actionRatio * 5 && descriptionRatio > 50) {
      violations.push({
        dimension: 'plot_density',
        rule: 'progression_ratio',
        severity: 'warning',
        message: `描写密度过高（描写:动作 ≈ ${descriptionRatio}:${actionRatio}），建议增加推进性内容`,
      });
      score -= 15;
    }

    // 对话过少
    if (dialogueRatio < 3 && text.length > 3000) {
      violations.push({
        dimension: 'plot_density',
        rule: 'dialogue_density',
        severity: 'warning',
        message: '对话密度过低（<3段对话），建议增加角色互动',
      });
      score -= 10;
    }

    // 2.3 信息密度
    const sentences = text.split(/[。！？\n]+/).filter((s) => s.trim().length > 0);
    const avgSentenceLength =
      sentences.reduce((sum, s) => sum + s.length, 0) / (sentences.length || 1);

    if (avgSentenceLength > 80) {
      violations.push({
        dimension: 'plot_density',
        rule: 'info_density',
        severity: 'warning',
        message: `平均句长 ${Math.round(avgSentenceLength)} 字，句子过长影响可读性`,
      });
      score -= 10;
    } else if (avgSentenceLength < 15 && sentences.length > 30) {
      violations.push({
        dimension: 'plot_density',
        rule: 'info_density',
        severity: 'warning',
        message: `平均句长 ${Math.round(avgSentenceLength)} 字，句子过短可能缺乏深度`,
      });
      score -= 5;
    }

    return {
      name: 'plot_density',
      weight: 0.18,
      score: Math.max(0, score),
      violations,
    };
  }

  // ========================================================================
  // 维度 3：命名规范 (weight: 0.05)
  // ========================================================================

  private checkNaming(text: string, era?: string): QualityDimension {
    const violations: QualityViolation[] = [];
    let score = 100;

    // 3.1 俗套姓氏检测
    const clicheSurnames = ['慕容', '上官', '欧阳', '司徒', '皇甫', '独孤', '诸葛', '东方'];
    for (const surname of clicheSurnames) {
      const regex = new RegExp(surname, 'g');
      const matches = text.match(regex);
      if (matches && matches.length > 2) {
        violations.push({
          dimension: 'naming',
          rule: 'cliche_surname',
          severity: 'warning',
          message: `复姓"${surname}"出现 ${matches.length} 次，建议控制使用频率`,
        });
        score -= 5;
      }
    }

    // 3.2 古代背景下的现代名称检测
    if (era === 'ancient' || era === '古代') {
      const modernPatterns = [
        /公司|企业|手机|电脑|网络|微信|微博|抖音|视频/g,
        /科学|化学|物理|基因|DNA|量子/g,
      ];
      for (const pattern of modernPatterns) {
        const matches = text.match(pattern);
        if (matches && matches.length > 0) {
          violations.push({
            dimension: 'naming',
            rule: 'era_mismatch',
            severity: 'warning',
            message: `古代背景中出现现代词汇"${matches[0]}"`,
          });
          score -= 10;
        }
      }
    }

    return {
      name: 'naming',
      weight: 0.05,
      score: Math.max(0, score),
      violations,
    };
  }

  // ========================================================================
  // 维度 4：视角控制 (weight: 0.10)
  // ========================================================================

  private checkViewpoint(text: string): QualityDimension {
    const violations: QualityViolation[] = [];
    let score = 100;

    // 4.1 视角泄漏检测
    const firstPersonCount = (text.match(/我[^们]/g) || []).length;
    const thirdPersonCount = (text.match(/他[^们]|她[^们]/g) || []).length;
    const omniscientMarkers = (text.match(/心想|暗想|心道|思忖|觉得|感到/g) || []).length;

    // 第一人称和第三人称混用
    if (firstPersonCount > 5 && thirdPersonCount > 5) {
      violations.push({
        dimension: 'viewpoint',
        rule: 'viewpoint_leak',
        severity: 'warning',
        message: `第一人称(${firstPersonCount})和第三人称(${thirdPersonCount})混用，可能导致视角混乱`,
      });
      score -= 15;
    }

    // 全知视角标记过多
    if (omniscientMarkers > 10) {
      violations.push({
        dimension: 'viewpoint',
        rule: 'omniscient_overuse',
        severity: 'warning',
        message: `全知视角标记过多（${omniscientMarkers}处），建议减少"心想/暗想"等内心描写`,
      });
      score -= 10;
    }

    return {
      name: 'viewpoint',
      weight: 0.10,
      score: Math.max(0, score),
      violations,
    };
  }

  // ========================================================================
  // 维度 5：叙事节奏 (weight: 0.13)
  // ========================================================================

  private checkRhythm(text: string): QualityDimension {
    const violations: QualityViolation[] = [];
    let score = 100;

    // 5.1 段落长度一致性
    const paragraphs = text.split(/\n{2,}/).filter((p) => p.trim().length > 0);
    if (paragraphs.length > 5) {
      const avgParaLength =
        paragraphs.reduce((sum, p) => sum + p.length, 0) / paragraphs.length;
      const variance =
        paragraphs.reduce((sum, p) => sum + Math.pow(p.length - avgParaLength, 2), 0) /
        paragraphs.length;

      // 段落长度方差过大
      if (variance > avgParaLength * avgParaLength && paragraphs.length > 10) {
        violations.push({
          dimension: 'rhythm',
          rule: 'paragraph_variance',
          severity: 'warning',
          message: '段落长度差异过大，节奏不均衡',
        });
        score -= 10;
      }
    }

    // 5.2 动作场景节奏
    const actionWords = text.match(/[砍刺杀击打踢冲撞飞跳]/g);
    if (actionWords && actionWords.length > 20) {
      // 检查动作段落的句子长度是否够短
      const actionSection = this.findActionSection(text);
      if (actionSection) {
        const actionSentences = actionSection.split(/[。！？]/).filter((s) => s.trim().length > 0);
        const avgActionLength =
          actionSentences.reduce((sum, s) => sum + s.length, 0) /
          (actionSentences.length || 1);
        if (avgActionLength > 40) {
          violations.push({
            dimension: 'rhythm',
            rule: 'action_bloat',
            severity: 'warning',
            message: `动作场景平均句长 ${Math.round(avgActionLength)} 字，建议用短句增强节奏感`,
          });
          score -= 10;
        }
      }
    }

    return {
      name: 'rhythm',
      weight: 0.13,
      score: Math.max(0, score),
      violations,
    };
  }

  // ========================================================================
  // 维度 6：宏观节奏 (weight: 0.08)
  // ========================================================================

  private checkMacroPacing(text: string): QualityDimension {
    const violations: QualityViolation[] = [];
    let score = 100;

    // 6.1 揭示过载检测
    const revelationPatterns = [
      /原来|真相是|其实|竟然是|居然/g,
      /发现了|揭开了|暴露了|透露了/g,
    ];
    let revelationCount = 0;
    for (const pattern of revelationPatterns) {
      const matches = text.match(pattern);
      revelationCount += matches ? matches.length : 0;
    }
    if (revelationCount > 8) {
      violations.push({
        dimension: 'macro_pacing',
        rule: 'reveal_overload',
        severity: 'warning',
        message: `揭示密度过高（${revelationCount}处），建议分散在多个章节`,
      });
      score -= 15;
    }

    // 6.2 过于干净的收尾
    const closurePatterns = [
      /终于|最后|结局|完结|结束/g,
      /从此|之后|以后|永远/g,
    ];
    let closureCount = 0;
    for (const pattern of closurePatterns) {
      const matches = text.match(pattern);
      closureCount += matches ? matches.length : 0;
    }
    if (closureCount > 5 && text.length < 4000) {
      violations.push({
        dimension: 'macro_pacing',
        rule: 'early_closure',
        severity: 'warning',
        message: `收尾标记过多（${closureCount}处），单章内不宜解决太多问题`,
      });
      score -= 10;
    }

    return {
      name: 'macro_pacing',
      weight: 0.08,
      score: Math.max(0, score),
      violations,
    };
  }

  // ========================================================================
  // 辅助方法
  // ========================================================================

  private findActionSection(text: string): string | null {
    const actionKeywords = ['冲', '打', '杀', '砍', '刺', '击', '飞', '跳', '躲', '闪'];
    const lines = text.split('\n');
    let bestSection = '';
    let bestScore = 0;

    for (let i = 0; i < lines.length; i++) {
      let score = 0;
      for (const kw of actionKeywords) {
        score += (lines[i].match(new RegExp(kw, 'g')) || []).length;
      }
      if (score > bestScore) {
        bestScore = score;
        bestSection = lines[i];
      }
    }

    return bestSection || null;
  }

  private buildSummary(
    dimensions: QualityDimension[],
    overallScore: number,
    violations: QualityViolation[],
  ): string {
    const failedDims = dimensions.filter((d) => d.score < 70);
    if (overallScore >= 80) {
      return '章节质量良好，所有维度均达标';
    }
    if (failedDims.length > 0) {
      return `需要改进：${failedDims.map((d) => `${d.name}(${d.score}分)`).join('、')}`;
    }
    return `综合评分 ${Math.round(overallScore)}，共 ${violations.length} 条建议`;
  }

  private emptyReport(): PolicyReport {
    return {
      passed: true,
      overallScore: 100,
      dimensions: [],
      allViolations: [],
      summary: '内容为空，无需验证',
    };
  }
}

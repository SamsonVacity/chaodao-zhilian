import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Chapter } from '../../chapters/entities/chapter.entity';
import { Novel } from '../../novels/entities/novel.entity';
import { Character } from '../../bible/entities/character.entity';
import { Foreshadow } from '../../planning/entities/foreshadow.entity';
import { WorldSetting } from '../../bible/entities/world-setting.entity';

// ==================== 接口定义 ====================

export interface GovernanceRule {
  name: string;
  check: (chapter: Chapter, novel: Novel, context: any) => Promise<RuleCheckResult>;
}

export interface RuleCheckResult {
  ruleName: string;
  passed: boolean;
  score: number;
  issues: string[];
}

export interface ContractResult {
  passed: boolean;
  overallScore: number;
  ruleResults: RuleCheckResult[];
  violationCount: number;
  criticalViolations: string[];
}

const CDZL_ENGINE_GUARDRAIL_URL = 'http://127.0.0.1:18006/api/v1/engine/guardrail/check';

@Injectable()
export class GovernanceEngineService {
  private readonly logger = new Logger(GovernanceEngineService.name);

  constructor(
    @InjectRepository(Character)
    private readonly characterRepo: Repository<Character>,
    @InjectRepository(Foreshadow)
    private readonly foreshadowRepo: Repository<Foreshadow>,
    @InjectRepository(WorldSetting)
    private readonly worldSettingRepo: Repository<WorldSetting>,
  ) {}

  /**
   * 7 个 guardrail 维度 + 权重（对标原始 QualityGuardrail）
   */
  private readonly guardrailWeights: Record<string, number> = {
    language_style: 0.23,
    character_consistency: 0.23,
    plot_density: 0.18,
    rhythm: 0.13,
    viewpoint: 0.10,
    macro_pacing: 0.08,
    naming: 0.05,
  };

  /**
   * 对生成的章节执行所有契约检查。
   *
   * 升级：不再对每个维度单独调 LLM（每章省 5 次 LLM 调用）。
   * 改为调用 cdzl-engine 的 7 个纯启发式 guardrails（正则+统计）。
   */
  async enforceContract(chapter: Chapter, novel: Novel): Promise<ContractResult> {
    if (!chapter.content || chapter.content.length < 200) {
      return {
        passed: true,
        overallScore: 100,
        ruleResults: [],
        violationCount: 0,
        criticalViolations: [],
      };
    }

    // 优先使用 cdzl-engine 的启发式 guardrails
    try {
      return await this.checkViaEngine(chapter);
    } catch (err: any) {
      this.logger.warn(`Engine guardrail check failed, using local fallback: ${err.message}`);
    }

    // 降级：本地启发式检查（零 LLM 调用）
    return this.checkLocal(chapter);
  }

  /**
   * 通过 cdzl-engine 的 guardrail API 进行检查
   */
  private async checkViaEngine(chapter: Chapter): Promise<ContractResult> {
    const response = await fetch(CDZL_ENGINE_GUARDRAIL_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: chapter.content,
        context: { chapter_number: chapter.number },
      }),
    });

    if (!response.ok) {
      throw new Error(`Engine guardrail responded ${response.status}`);
    }

    const data = await response.json();
    const results = data.results || [];

    const ruleResults: RuleCheckResult[] = results.map((r: any) => ({
      ruleName: r.name || 'unknown',
      passed: r.score >= 70,
      score: r.score || 80,
      issues: r.issues || [],
    }));

    const criticalViolations: string[] = [];
    let weightedSum = 0;
    let totalWeight = 0;

    for (const r of results) {
      const weight = this.guardrailWeights[r.name] || 0.1;
      weightedSum += (r.score || 80) * weight;
      totalWeight += weight;

      if ((r.score || 100) < 40) {
        criticalViolations.push(`${r.name}: ${(r.issues || []).join('；')}`);
      }
    }

    const overallScore = totalWeight > 0
      ? Math.round(weightedSum / totalWeight)
      : data.overall_score || 80;

    return {
      passed: data.passed !== false && overallScore >= 70,
      overallScore,
      ruleResults,
      violationCount: ruleResults.filter((r) => !r.passed).length,
      criticalViolations,
    };
  }

  /**
   * 本地启发式检查（降级方案，零 LLM 调用）
   */
  private checkLocal(chapter: Chapter): ContractResult {
    const content = chapter.content;
    const ruleResults: RuleCheckResult[] = [];
    const criticalViolations: string[] = [];

    // 1. 语言风格检查（正则）
    const langResult = this.checkLanguageStyleLocal(content);
    ruleResults.push(langResult);
    if (!langResult.passed && langResult.score < 40) {
      criticalViolations.push(`language_style: ${langResult.issues.join('；')}`);
    }

    // 2. 情节密度检查
    const densityResult = this.checkPlotDensityLocal(content);
    ruleResults.push(densityResult);
    if (!densityResult.passed && densityResult.score < 40) {
      criticalViolations.push(`plot_density: ${densityResult.issues.join('；')}`);
    }

    // 3. 节奏检查
    const rhythmResult = this.checkRhythmLocal(content);
    ruleResults.push(rhythmResult);

    // 4. 命名规范检查
    const namingResult = this.checkNamingLocal(content);
    ruleResults.push(namingResult);

    // 5. 视角控制检查
    const viewpointResult = this.checkViewpointLocal(content);
    ruleResults.push(viewpointResult);

    // 6. 宏观节奏检查
    const pacingResult = this.checkMacroPacingLocal(content);
    ruleResults.push(pacingResult);

    // 7. 角色一致性（本地无法深度检查，默认通过）
    ruleResults.push({
      ruleName: 'character_consistency',
      passed: true,
      score: 80,
      issues: [],
    });

    const passed = ruleResults.every((r) => r.passed);
    let weightedSum = 0;
    let totalWeight = 0;
    for (const r of ruleResults) {
      const w = this.guardrailWeights[r.ruleName] || 0.1;
      weightedSum += r.score * w;
      totalWeight += w;
    }

    const overallScore = totalWeight > 0
      ? Math.round(weightedSum / totalWeight)
      : 80;

    return {
      passed,
      overallScore,
      ruleResults,
      violationCount: ruleResults.filter((r) => !r.passed).length,
      criticalViolations,
    };
  }

  // ==================== 本地启发式检查器 ====================

  private checkLanguageStyleLocal(content: string): RuleCheckResult {
    const issues: string[] = [];

    // 播音腔检测
    const broadcastPatterns = [
      /总而言之[,，]/g,
      /综上所述[,，]/g,
      /不可否认[,，]/g,
      /显而易见[,，]/g,
      /众所周知[,，]/g,
      /毋庸置疑[,，]/g,
    ];
    let broadcastCount = 0;
    for (const p of broadcastPatterns) {
      const matches = content.match(p);
      if (matches) broadcastCount += matches.length;
    }
    if (broadcastCount >= 3) {
      issues.push(`播音腔词汇出现${broadcastCount}次，建议口语化处理`);
    }

    // "的"字黏连度
    const deMatches = content.match(/的/g);
    const deRate = deMatches ? deMatches.length / content.length : 0;
    if (deRate > 0.04) {
      issues.push(`"的"字密度过高 (${(deRate * 100).toFixed(1)}%)，建议精简修饰`);
    }

    // 主语单调检测（"他/她"起手）
    const taStarts = content.match(/^[他她]/gm);
    const sentenceCount = content.split(/[。！？\n]/).filter((s) => s.trim().length > 5).length;
    if (taStarts && sentenceCount > 10 && taStarts.length / sentenceCount > 0.4) {
      issues.push(`主语单调：${((taStarts.length / sentenceCount) * 100).toFixed(0)}% 句子以"他/她"起手`);
    }

    const score = Math.max(0, 100 - issues.length * 15);
    return { ruleName: 'language_style', passed: score >= 70, score, issues };
  }

  private checkPlotDensityLocal(content: string): RuleCheckResult {
    const issues: string[] = [];
    const wordCount = content.replace(/\s/g, '').length;

    // 场景分隔符数量
    const sceneMarkers = content.match(/[#*\-]{3,}|场景[一二三四五六七八九十]/g);
    const sceneCount = sceneMarkers ? sceneMarkers.length : 1;

    if (wordCount > 3000 && sceneCount < 2) {
      issues.push('场景较少，建议拆分场景增强节奏感');
    }
    if (wordCount < 1000) {
      issues.push(`字数过少 (${wordCount}字)`);
    }
    if (wordCount > 15000) {
      issues.push(`字数过多 (${wordCount}字)`);
    }

    // 事件密度：每1000字对话次数
    const dialogueLines = content.match(/["""「」][^""「」]{3,}[""「」]/g);
    const dialogueCount = dialogueLines ? dialogueLines.length : 0;
    if (wordCount > 2000 && dialogueCount === 0) {
      issues.push('缺少对话互动');
    }

    const score = Math.max(0, 100 - issues.length * 15);
    return { ruleName: 'plot_density', passed: score >= 70, score, issues };
  }

  private checkRhythmLocal(content: string): RuleCheckResult {
    const issues: string[] = [];

    // 句长匀速检测
    const sentences = content.split(/[。！？\n]/).filter((s) => s.trim().length > 0);
    if (sentences.length > 10) {
      const lengths = sentences.map((s) => s.length);
      const avg = lengths.reduce((a, b) => a + b, 0) / lengths.length;
      const variance = lengths.reduce((sum, l) => sum + (l - avg) ** 2, 0) / lengths.length;

      if (variance < 20 && avg > 15) {
        issues.push(`句长过于均匀 (方差${variance.toFixed(1)})，建议长短句交错`);
      }
    }

    // 块状段落检测（超过500字无换行）
    const paragraphs = content.split(/\n{2,}/);
    for (let i = 0; i < paragraphs.length; i++) {
      if (paragraphs[i].length > 500) {
        issues.push(`第${i + 1}段过长 (${paragraphs[i].length}字)，建议拆分`);
        break; // 只报告一次
      }
    }

    const score = Math.max(0, 100 - issues.length * 12);
    return { ruleName: 'rhythm', passed: score >= 70, score, issues };
  }

  private checkNamingLocal(content: string): RuleCheckResult {
    const issues: string[] = [];

    // 检测中英文混用
    const mixedPattern = /[\u4e00-\u9fa5][a-zA-Z]{2,}[\u4e00-\u9fa5]/g;
    const mixedMatches = content.match(mixedPattern);
    if (mixedMatches && mixedMatches.length >= 3) {
      issues.push(`中英文混用${mixedMatches.length}处: ${mixedMatches.slice(0, 3).join(', ')}`);
    }

    const score = Math.max(0, 100 - issues.length * 10);
    return { ruleName: 'naming', passed: score >= 70, score, issues };
  }

  private checkViewpointLocal(content: string): RuleCheckResult {
    const issues: string[] = [];
    const sentences = content.split(/[。！？]/).filter((s) => s.trim().length > 3);

    // 检测"我"和"他"视角混用
    const firstPersonCount = sentences.filter((s) => s.includes('我')).length;
    const thirdPersonCount = sentences.filter((s) => /[他她它]/.test(s)).length;

    if (firstPersonCount > 3 && thirdPersonCount > 3) {
      const ratio = Math.min(firstPersonCount, thirdPersonCount) / Math.max(firstPersonCount, thirdPersonCount);
      if (ratio > 0.3) {
        issues.push(`视角混杂：第一人称${firstPersonCount}处，第三人称${thirdPersonCount}处`);
      }
    }

    const score = Math.max(0, 100 - issues.length * 10);
    return { ruleName: 'viewpoint', passed: score >= 70, score, issues };
  }

  private checkMacroPacingLocal(content: string): RuleCheckResult {
    const issues: string[] = [];
    const wordCount = content.replace(/\s/g, '').length;

    // 检查开头是否快速进入冲突
    const first500 = content.substring(0, 500);
    const hasActionInOpening = /[打斗战杀攻逃跑追逐击刺劈砍挥拳脚]/g.test(first500);

    if (wordCount > 2000 && !hasActionInOpening) {
      issues.push('开头500字内缺乏动作/冲突暗示，节奏偏慢');
    }

    const score = Math.max(0, 100 - issues.length * 10);
    return { ruleName: 'macro_pacing', passed: score >= 70, score, issues };
  }

  // ==================== 保留公开方法（兼容旧接口） ====================

  async checkCharacterConsistency(chapter: Chapter, characters: any[]): Promise<RuleCheckResult> {
    // 本地启发式无法深度检查角色一致性，返回默认通过
    return { ruleName: 'characterConsistency', passed: true, score: 80, issues: [] };
  }

  async checkWorldConsistency(chapter: Chapter, worldSettings: any[]): Promise<RuleCheckResult> {
    return { ruleName: 'worldConsistency', passed: true, score: 80, issues: [] };
  }

  async checkPlotContinuity(chapter: Chapter, previousSummary: string): Promise<RuleCheckResult> {
    return { ruleName: 'plotContinuity', passed: true, score: 80, issues: [] };
  }

  async checkForeshadowTracking(chapter: Chapter, foreshadows: any[]): Promise<RuleCheckResult> {
    return { ruleName: 'foreshadowTracking', passed: true, score: 80, issues: [] };
  }

  async checkStyleConsistency(chapter: Chapter, styleBaseline: any): Promise<RuleCheckResult> {
    return { ruleName: 'styleConsistency', passed: true, score: 80, issues: [] };
  }

  // ==================== 私有方法 ====================

  private async buildGovernanceContext(novelId: string): Promise<any> {
    const [characters, foreshadows, worldSettings] = await Promise.all([
      this.characterRepo.find({
        where: { novelId },
        select: ['name', 'personality', 'role', 'status'],
      }),
      this.foreshadowRepo.find({
        where: { novelId },
        select: ['title', 'description', 'status', 'severity'],
      }),
      this.worldSettingRepo.find({
        where: { novelId },
        select: ['name', 'description'],
        take: 10,
      }),
    ]);

    return {
      characters,
      foreshadows,
      worldSettings,
      previousSummary: '',
      styleBaseline: null,
    };
  }
}

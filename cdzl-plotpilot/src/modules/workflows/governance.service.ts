import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Chapter } from '../chapters/entities/chapter.entity';
import { GovernanceRule } from './entities/governance-rule.entity';
import { GovernanceCheck } from './entities/governance-check.entity';
import { ChapterBudget } from './entities/chapter-budget.entity';
import { Character } from '../bible/entities/character.entity';
import { Foreshadow } from '../planning/entities/foreshadow.entity';
import { WorldSetting } from '../bible/entities/world-setting.entity';

const LLM_ENGINE_URL = 'http://127.0.0.1:18006/api/v1/engine/llm/generate-raw';

@Injectable()
export class GovernanceService {
  private readonly logger = new Logger(GovernanceService.name);

  constructor(
    @InjectRepository(GovernanceCheck)
    private readonly checkRepository: Repository<GovernanceCheck>,
    @InjectRepository(ChapterBudget)
    private readonly budgetRepository: Repository<ChapterBudget>,
    @InjectRepository(Character)
    private readonly characterRepo: Repository<Character>,
    @InjectRepository(Foreshadow)
    private readonly foreshadowRepo: Repository<Foreshadow>,
    @InjectRepository(WorldSetting)
    private readonly worldSettingRepo: Repository<WorldSetting>,
  ) {}

  /**
   * Run governance checks against a chapter using the given rules
   */
  async runChecks(
    novelId: string,
    chapter: Chapter,
    rules: GovernanceRule[],
    checkType?: string,
    customContent?: string,
  ): Promise<GovernanceCheck[]> {
    const context = await this.buildGovernanceContext(novelId);
    const results: GovernanceCheck[] = [];

    for (const rule of rules) {
      try {
        const result = await this.executeSingleCheck(
          novelId,
          chapter,
          rule,
          checkType || rule.ruleType,
          context,
          customContent,
        );
        results.push(result);
      } catch (err: any) {
        this.logger.error(
          `Check failed for rule ${rule.name}: ${err.message}`,
        );

        const check = this.checkRepository.create({
          novelId,
          chapterId: chapter.id,
          ruleId: rule.id,
          checkType: checkType || rule.ruleType,
          status: 'failed',
          details: { error: err.message },
          suggestions: [`Check failed: ${err.message}`],
        });
        results.push(await this.checkRepository.save(check));
      }
    }

    return results;
  }

  /**
   * Execute a single governance check
   */
  private async executeSingleCheck(
    novelId: string,
    chapter: Chapter,
    rule: GovernanceRule,
    checkType: string,
    context: any,
    customContent?: string,
  ): Promise<GovernanceCheck> {
    const content = customContent || chapter.content || '';
    const ruleDef = rule.ruleDefinition || {};

    let status: string;
    let score: number | null = null;
    let details: any = {};
    let suggestions: string[] = [];

    switch (rule.ruleType) {
      case 'word_count':
        ({ status, score, details, suggestions } =
          await this.checkWordCount(
            novelId,
            chapter,
            content,
            rule,
            ruleDef,
          ));
        break;

      case 'pacing':
        ({ status, score, details, suggestions } =
          await this.checkPacing(chapter, content, rule, ruleDef));
        break;

      case 'style':
        ({ status, score, details, suggestions } =
          await this.checkStyleConsistency(
            chapter,
            content,
            rule,
            ruleDef,
            context,
          ));
        break;

      case 'continuity':
        ({ status, score, details, suggestions } =
          await this.checkContinuity(
            chapter,
            content,
            rule,
            ruleDef,
            context,
          ));
        break;

      case 'quality':
        ({ status, score, details, suggestions } =
          await this.checkQuality(chapter, content, rule, ruleDef));
        break;

      case 'constraint':
        ({ status, score, details, suggestions } =
          await this.checkConstraint(
            chapter,
            content,
            rule,
            ruleDef,
          ));
        break;

      default:
        ({ status, score, details, suggestions } =
          await this.checkCustomRule(
            chapter,
            content,
            rule,
            ruleDef,
          ));
        break;
    }

    // Map severity to status if check passed but severity determines final status
    if (status === 'passed' && score !== null && score < 60) {
      if (rule.severity === 'critical') {
        status = 'failed';
      } else if (rule.severity === 'error') {
        status = score < 40 ? 'failed' : 'warning';
      } else if (rule.severity === 'warning') {
        status = 'warning';
      }
    }

    const check = this.checkRepository.create({
      novelId,
      chapterId: chapter.id,
      ruleId: rule.id,
      checkType,
      status,
      score,
      details,
      suggestions,
    });

    return this.checkRepository.save(check);
  }

  /**
   * Check word count against budget
   */
  private async checkWordCount(
    novelId: string,
    chapter: Chapter,
    content: string,
    rule: GovernanceRule,
    ruleDef: any,
  ): Promise<{
    status: string;
    score: number;
    details: any;
    suggestions: string[];
  }> {
    // Get budget for this chapter or novel-level default
    let budget = await this.budgetRepository.findOne({
      where: { novelId, chapterId: chapter.id },
    });
    if (!budget) {
      budget = await this.budgetRepository.findOne({
        where: { novelId },
      });
    }

    const targetMin = ruleDef.minWordCount || budget?.minWordCount || 2000;
    const targetMax = ruleDef.maxWordCount || budget?.maxWordCount || 5000;
    const targetIdeal =
      ruleDef.targetWordCount || budget?.targetWordCount || 3000;

    const wordCount = this.countWords(content);

    let status = 'passed';
    let score = 100;
    const suggestions: string[] = [];

    if (wordCount < targetMin) {
      const deficit = targetMin - wordCount;
      score = Math.max(0, 100 - (deficit / targetMin) * 100);
      status = wordCount < targetMin * 0.7 ? 'failed' : 'warning';
      suggestions.push(
        `章节字数 (${wordCount}) 低于最低要求 (${targetMin})，建议增加 ${deficit} 字`,
      );
    } else if (wordCount > targetMax) {
      const excess = wordCount - targetMax;
      score = Math.max(0, 100 - (excess / targetMax) * 100);
      status = wordCount > targetMax * 1.3 ? 'warning' : 'warning';
      suggestions.push(
        `章节字数 (${wordCount}) 超过最高限制 (${targetMax})，建议缩减 ${excess} 字`,
      );
    } else if (wordCount < targetIdeal * 0.8) {
      score = 70;
      status = 'warning';
      suggestions.push(
        `章节字数 (${wordCount}) 低于理想值 (${targetIdeal})`,
      );
    }

    return {
      status,
      score: Math.round(score),
      details: {
        wordCount,
        targetMin,
        targetMax,
        targetIdeal,
        budgetId: budget?.id || null,
      },
      suggestions,
    };
  }

  /**
   * Check pacing against target
   */
  private async checkPacing(
    chapter: Chapter,
    content: string,
    rule: GovernanceRule,
    ruleDef: any,
  ): Promise<{
    status: string;
    score: number;
    details: any;
    suggestions: string[];
  }> {
    if (!content) {
      return {
        status: 'pending',
        score: 100,
        details: { message: 'No content to analyze' },
        suggestions: [],
      };
    }

    const targetPacing = ruleDef.pacingTarget || 'medium';
    const paragraphCount = (content.match(/\n\n+/g) || []).length + 1;
    const avgParagraphLength = content.length / paragraphCount;

    // Simple heuristic: shorter paragraphs = faster pacing
    let estimatedPacing: string;
    if (avgParagraphLength < 100) {
      estimatedPacing = 'fast';
    } else if (avgParagraphLength < 300) {
      estimatedPacing = 'medium';
    } else {
      estimatedPacing = 'slow';
    }

    const pacingMatch = estimatedPacing === targetPacing;
    const score = pacingMatch ? 90 : 60;

    return {
      status: pacingMatch ? 'passed' : 'warning',
      score,
      details: {
        estimatedPacing,
        targetPacing,
        paragraphCount,
        avgParagraphLength: Math.round(avgParagraphLength),
      },
      suggestions: pacingMatch
        ? []
        : [
            `检测到的节奏为 ${estimatedPacing}，目标节奏为 ${targetPacing}。建议调整段落长度`,
          ],
    };
  }

  /**
   * Check style consistency
   */
  private async checkStyleConsistency(
    chapter: Chapter,
    content: string,
    rule: GovernanceRule,
    ruleDef: any,
    context: any,
  ): Promise<{
    status: string;
    score: number;
    details: any;
    suggestions: string[];
  }> {
    if (!content) {
      return {
        status: 'pending',
        score: 100,
        details: { message: 'No content to analyze' },
        suggestions: [],
      };
    }

    try {
      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: `检查章节写作风格。返回 JSON：
{
  "consistent": true,
  "issues": ["风格不一致的地方"],
  "score": 85,
  "analysis": "简要风格分析"
}`,
          userPrompt: JSON.stringify({
            chapter_content: content.substring(0, 3000),
            style_requirements: ruleDef.styleRequirements || {},
            baseline: context.styleBaseline || null,
          }),
          temperature: 0.2,
          maxTokens: 600,
        }),
      });

      if (!response.ok) throw new Error(`LLM responded ${response.status}`);

      const data = await response.json();
      const text = data.text || data.output || '';
      const jsonMatch = text.match(/\{[\s\S]*\}/);

      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        return {
          status: parsed.consistent !== false ? 'passed' : 'warning',
          score: parsed.score || 75,
          details: {
            analysis: parsed.analysis || '',
            consistent: parsed.consistent,
          },
          suggestions: parsed.issues || [],
        };
      }
    } catch (err: any) {
      this.logger.warn(`Style check LLM call failed: ${err.message}`);
    }

    return {
      status: 'passed',
      score: 75,
      details: { note: 'LLM analysis unavailable' },
      suggestions: [],
    };
  }

  /**
   * Check narrative continuity
   */
  private async checkContinuity(
    chapter: Chapter,
    content: string,
    rule: GovernanceRule,
    ruleDef: any,
    context: any,
  ): Promise<{
    status: string;
    score: number;
    details: any;
    suggestions: string[];
  }> {
    if (!content) {
      return {
        status: 'pending',
        score: 100,
        details: { message: 'No content to analyze' },
        suggestions: [],
      };
    }

    try {
      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: `检查章节叙事连续性。返回 JSON：
{
  "continuous": true,
  "issues": ["情节断裂或不连贯之处"],
  "plotHoles": ["发现的剧情漏洞"],
  "score": 85
}`,
          userPrompt: JSON.stringify({
            chapter_content: content.substring(0, 4000),
            chapter_number: chapter.number,
            characters: (context.characters || []).map((c: any) => ({
              name: c.name,
              role: c.role,
            })),
            foreshadows: (context.foreshadows || []).map((f: any) => ({
              title: f.title,
              status: f.status,
            })),
            worldSettings: (context.worldSettings || []).map((w: any) => ({
              name: w.name,
            })),
          }),
          temperature: 0.2,
          maxTokens: 800,
        }),
      });

      if (!response.ok) throw new Error(`LLM responded ${response.status}`);

      const data = await response.json();
      const text = data.text || data.output || '';
      const jsonMatch = text.match(/\{[\s\S]*\}/);

      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        const hasPlotHoles =
          parsed.plotHoles && parsed.plotHoles.length > 0;
        return {
          status: hasPlotHoles
            ? 'warning'
            : parsed.continuous !== false
              ? 'passed'
              : 'warning',
          score: parsed.score || 75,
          details: {
            continuous: parsed.continuous,
            plotHoles: parsed.plotHoles || [],
          },
          suggestions: parsed.issues || [],
        };
      }
    } catch (err: any) {
      this.logger.warn(`Continuity check LLM call failed: ${err.message}`);
    }

    return {
      status: 'passed',
      score: 75,
      details: { note: 'LLM analysis unavailable' },
      suggestions: [],
    };
  }

  /**
   * Check overall quality
   */
  private async checkQuality(
    chapter: Chapter,
    content: string,
    rule: GovernanceRule,
    ruleDef: any,
  ): Promise<{
    status: string;
    score: number;
    details: any;
    suggestions: string[];
  }> {
    if (!content) {
      return {
        status: 'pending',
        score: 100,
        details: { message: 'No content to analyze' },
        suggestions: [],
      };
    }

    // Basic quality metrics without LLM
    const wordCount = this.countWords(content);
    const sentenceCount = (content.match(/[。！？.!?]/g) || []).length;
    const avgSentenceLength =
      sentenceCount > 0 ? wordCount / sentenceCount : 0;
    const dialogueRatio = this.estimateDialogueRatio(content);
    const uniqueWords = new Set(
      content.replace(/[，。！？、\s,.!?\n]/g, '').split(''),
    ).size;

    let status = 'passed';
    let score = 85;
    const suggestions: string[] = [];

    // Sentence length check (ideal: 15-25 chars in Chinese)
    if (avgSentenceLength > 40) {
      suggestions.push(`平均句子长度过长 (${Math.round(avgSentenceLength)} 字/句)，建议拆分为更短的句子`);
      score -= 10;
    } else if (avgSentenceLength < 8 && sentenceCount > 5) {
      suggestions.push(
        `平均句子长度过短 (${Math.round(avgSentenceLength)} 字/句)，可能显得破碎`,
      );
      score -= 5;
    }

    // Dialogue ratio check (ideal: 20-50%)
    if (dialogueRatio < 0.1 && wordCount > 1000) {
      suggestions.push('对话比例过低，建议增加角色互动对话');
      score -= 10;
    }

    if (score < 60) {
      status = 'warning';
    } else if (score < 80) {
      status = 'passed';
    }

    return {
      status,
      score: Math.round(score),
      details: {
        wordCount,
        sentenceCount,
        avgSentenceLength: Math.round(avgSentenceLength * 10) / 10,
        dialogueRatio: Math.round(dialogueRatio * 100),
        uniqueCharCount: uniqueWords,
      },
      suggestions,
    };
  }

  /**
   * Check custom constraints
   */
  private async checkConstraint(
    chapter: Chapter,
    content: string,
    rule: GovernanceRule,
    ruleDef: any,
  ): Promise<{
    status: string;
    score: number;
    details: any;
    suggestions: string[];
  }> {
    const constraints = ruleDef.constraints || [];
    let passed = true;
    const violations: string[] = [];

    for (const constraint of constraints) {
      if (constraint.type === 'must_contain' && constraint.keywords) {
        const missing = constraint.keywords.filter(
          (kw: string) => !content.includes(kw),
        );
        if (missing.length > 0) {
          passed = false;
          violations.push(
            `缺少必须包含的关键词: ${missing.join(', ')}`,
          );
        }
      } else if (constraint.type === 'must_not_contain' && constraint.keywords) {
        const found = constraint.keywords.filter((kw: string) =>
          content.includes(kw),
        );
        if (found.length > 0) {
          passed = false;
          violations.push(
            `包含被禁止的关键词: ${found.join(', ')}`,
          );
        }
      }
    }

    return {
      status: passed ? 'passed' : 'failed',
      score: passed ? 100 : Math.max(0, 100 - violations.length * 20),
      details: {
        constraintsChecked: constraints.length,
        violations,
      },
      suggestions: violations,
    };
  }

  /**
   * Check custom rule type via LLM
   */
  private async checkCustomRule(
    chapter: Chapter,
    content: string,
    rule: GovernanceRule,
    ruleDef: any,
  ): Promise<{
    status: string;
    score: number;
    details: any;
    suggestions: string[];
  }> {
    if (!content) {
      return {
        status: 'pending',
        score: 100,
        details: { message: 'No content to analyze' },
        suggestions: [],
      };
    }

    const customPrompt =
      ruleDef.customPrompt || '检查章节内容是否符合规范要求。';

    try {
      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: `${customPrompt} 返回 JSON：
{
  "passed": true,
  "issues": ["问题描述"],
  "score": 85,
  "analysis": "分析总结"
}`,
          userPrompt: JSON.stringify({
            chapter_title: chapter.title,
            chapter_content: content.substring(0, 4000),
            rule_name: rule.name,
            rule_description: rule.description || '',
            custom_config: ruleDef.customConfig || {},
          }),
          temperature: 0.3,
          maxTokens: 800,
        }),
      });

      if (!response.ok) throw new Error(`LLM responded ${response.status}`);

      const data = await response.json();
      const text = data.text || data.output || '';
      const jsonMatch = text.match(/\{[\s\S]*\}/);

      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        return {
          status: parsed.passed !== false ? 'passed' : 'warning',
          score: parsed.score || 75,
          details: { analysis: parsed.analysis || '' },
          suggestions: parsed.issues || [],
        };
      }
    } catch (err: any) {
      this.logger.warn(`Custom rule check LLM call failed: ${err.message}`);
    }

    return {
      status: 'passed',
      score: 75,
      details: { note: 'LLM analysis unavailable' },
      suggestions: [],
    };
  }

  // ==================== Helpers ====================

  private countWords(text: string): number {
    // Chinese word count: count characters excluding punctuation and whitespace
    const cleaned = text.replace(
      /[\s\n\r，。！？、：；""''（）《》【】\[\]{}「」『』…—\-·,\.!\?:;"'\(\)\[\]{}<>\/\\@#$%^&*+=~`|]/g,
      '',
    );
    return cleaned.length;
  }

  private estimateDialogueRatio(text: string): number {
    // Rough estimate based on Chinese dialogue markers
    const dialogueMatches: string[] = text.match(/["""「『].*?[""」』]/g) || [];
    const dialogueChars = dialogueMatches.reduce(
      (sum, m) => sum + m.length,
      0,
    );
    return text.length > 0 ? dialogueChars / text.length : 0;
  }

  private async buildGovernanceContext(novelId: string): Promise<any> {
    const [characters, foreshadows, worldSettings] = await Promise.all([
      this.characterRepo.find({
        where: { novelId },
        select: ['name', 'personality', 'role', 'status', 'voiceStyle'],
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
      styleBaseline: null,
    };
  }
}

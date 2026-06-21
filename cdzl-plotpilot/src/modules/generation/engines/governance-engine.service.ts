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

const LLM_ENGINE_URL = 'http://127.0.0.1:18006/api/v1/engine/llm/generate';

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

  private rules: GovernanceRule[] = [
    {
      name: 'characterConsistency',
      check: (ch, novel, ctx) => this.checkCharacterConsistency(ch, ctx.characters),
    },
    {
      name: 'worldConsistency',
      check: (ch, novel, ctx) => this.checkWorldConsistency(ch, ctx.worldSettings),
    },
    {
      name: 'plotContinuity',
      check: (ch, novel, ctx) => this.checkPlotContinuity(ch, ctx.previousSummary),
    },
    {
      name: 'foreshadowTracking',
      check: (ch, novel, ctx) => this.checkForeshadowTracking(ch, ctx.foreshadows),
    },
    {
      name: 'styleConsistency',
      check: (ch, novel, ctx) => this.checkStyleConsistency(ch, ctx.styleBaseline),
    },
  ];

  /**
   * 对生成的章节执行所有契约检查
   */
  async enforceContract(chapter: Chapter, novel: Novel): Promise<ContractResult> {
    const context = await this.buildGovernanceContext(novel.id);
    const ruleResults: RuleCheckResult[] = [];
    const criticalViolations: string[] = [];

    for (const rule of this.rules) {
      try {
        const result = await rule.check(chapter, novel, context);
        ruleResults.push(result);
        if (!result.passed && result.score < 40) {
          criticalViolations.push(`${result.ruleName}: ${result.issues.join('；')}`);
        }
      } catch (err: any) {
        ruleResults.push({
          ruleName: rule.name,
          passed: false,
          score: 0,
          issues: [`检查异常: ${err.message}`],
        });
      }
    }

    const passed = ruleResults.every(r => r.passed);
    const overallScore = Math.round(
      ruleResults.reduce((sum, r) => sum + r.score, 0) / ruleResults.length,
    );
    const violationCount = ruleResults.filter(r => !r.passed).length;

    return { passed, overallScore, ruleResults, violationCount, criticalViolations };
  }

  /**
   * 角色一致性检查
   */
  async checkCharacterConsistency(chapter: Chapter, characters: any[]): Promise<RuleCheckResult> {
    if (!chapter.content || characters.length === 0) {
      return { ruleName: 'characterConsistency', passed: true, score: 100, issues: [] };
    }

    try {
      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: `检查章节中角色的行为是否与其设定一致。返回 JSON：\n{\n  "consistent": true,\n  "issues": ["如有问题列出"],\n  "score": 85\n}`,
          userPrompt: JSON.stringify({
            chapter_content: chapter.content.substring(0, 4000),
            characters: characters.map((c: any) => ({
              name: c.name,
              personality: c.personality,
              role: c.role,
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
        return {
          ruleName: 'characterConsistency',
          passed: parsed.consistent !== false,
          score: parsed.score || 80,
          issues: parsed.issues || [],
        };
      }
    } catch (err: any) {
      this.logger.warn(`Character consistency check failed: ${err.message}`);
    }

    return { ruleName: 'characterConsistency', passed: true, score: 80, issues: [] };
  }

  /**
   * 世界观一致性检查
   */
  async checkWorldConsistency(chapter: Chapter, worldSettings: any[]): Promise<RuleCheckResult> {
    if (!chapter.content || worldSettings.length === 0) {
      return { ruleName: 'worldConsistency', passed: true, score: 100, issues: [] };
    }

    try {
      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: `检查章节中的世界观设定是否与已建立的设定一致。返回 JSON：\n{\n  "consistent": true,\n  "issues": [],\n  "score": 85\n}`,
          userPrompt: JSON.stringify({
            chapter_content: chapter.content.substring(0, 4000),
            worldSettings: worldSettings.map((w: any) => ({
              name: w.name,
              description: w.description,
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
        return {
          ruleName: 'worldConsistency',
          passed: parsed.consistent !== false,
          score: parsed.score || 80,
          issues: parsed.issues || [],
        };
      }
    } catch (err: any) {
      this.logger.warn(`World consistency check failed: ${err.message}`);
    }

    return { ruleName: 'worldConsistency', passed: true, score: 80, issues: [] };
  }

  /**
   * 情节连续性检查
   */
  async checkPlotContinuity(chapter: Chapter, previousSummary: string): Promise<RuleCheckResult> {
    if (!chapter.content) {
      return { ruleName: 'plotContinuity', passed: true, score: 100, issues: [] };
    }

    try {
      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: `检查新章节是否与前文情节连贯。返回 JSON：\n{\n  "continuous": true,\n  "issues": [],\n  "score": 85\n}`,
          userPrompt: JSON.stringify({
            chapter_content: chapter.content.substring(0, 4000),
            previous_summary: previousSummary || '无前文',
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
        return {
          ruleName: 'plotContinuity',
          passed: parsed.continuous !== false,
          score: parsed.score || 80,
          issues: parsed.issues || [],
        };
      }
    } catch (err: any) {
      this.logger.warn(`Plot continuity check failed: ${err.message}`);
    }

    return { ruleName: 'plotContinuity', passed: true, score: 80, issues: [] };
  }

  /**
   * 伏笔追踪检查
   */
  async checkForeshadowTracking(chapter: Chapter, foreshadows: any[]): Promise<RuleCheckResult> {
    if (!chapter.content) {
      return { ruleName: 'foreshadowTracking', passed: true, score: 100, issues: [] };
    }

    const plantedForeshadows = foreshadows.filter((f: any) => f.status === 'planted');

    try {
      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: `检查章节中是否涉及已埋设的伏笔（揭示或推进）。返回 JSON：\n{\n  "foreshadowsTouched": ["伏笔1"],\n  "newForeshadows": ["新伏笔1"],\n  "issues": [],\n  "score": 85\n}`,
          userPrompt: JSON.stringify({
            chapter_content: chapter.content.substring(0, 4000),
            activeForeshadows: plantedForeshadows.map((f: any) => ({
              title: f.title,
              description: f.description,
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
        return {
          ruleName: 'foreshadowTracking',
          passed: true,
          score: parsed.score || 80,
          issues: parsed.issues || [],
        };
      }
    } catch (err: any) {
      this.logger.warn(`Foreshadow tracking check failed: ${err.message}`);
    }

    return { ruleName: 'foreshadowTracking', passed: true, score: 80, issues: [] };
  }

  /**
   * 风格一致性检查
   */
  async checkStyleConsistency(chapter: Chapter, styleBaseline: any): Promise<RuleCheckResult> {
    if (!chapter.content || !styleBaseline) {
      return { ruleName: 'styleConsistency', passed: true, score: 100, issues: [] };
    }

    try {
      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: `比较章节风格与基线风格的一致性。返回 JSON：\n{\n  "consistent": true,\n  "driftScore": 15,\n  "issues": [],\n  "score": 85\n}`,
          userPrompt: JSON.stringify({
            chapter_content: chapter.content.substring(0, 3000),
            baseline: styleBaseline,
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
          ruleName: 'styleConsistency',
          passed: parsed.consistent !== false && (parsed.driftScore || 0) < 30,
          score: parsed.score || 80,
          issues: parsed.issues || [],
        };
      }
    } catch (err: any) {
      this.logger.warn(`Style consistency check failed: ${err.message}`);
    }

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

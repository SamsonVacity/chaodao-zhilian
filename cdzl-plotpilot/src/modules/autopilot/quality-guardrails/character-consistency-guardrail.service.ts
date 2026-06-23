/**
 * CharacterConsistencyGuardrailService — 角色一致性独立护栏
 *
 * 对标原始 PlotPilot-4.6.0 engine/runtime/quality_guardrails/character_consistency_guardrail.py (422行)。
 *
 * 三大检测：
 *  1. OOC 检测 — 禁忌触碰、信念一致性
 *  2. 语言指纹 — 对话归属判断、惜字如金/话多检测、句式偏好
 *  3. 创伤反应 — 触发条件语义匹配、反应关键词检测
 *  4. thin_profile 检测 — 仅有姓名字段的占位人设
 */

import { Injectable, Logger } from '@nestjs/common';

// ==================== 接口定义 ====================

export interface CharacterProfile {
  name: string;
  personality?: string;
  role?: string;
  speechStyle?: string;    // 语言指纹描述
  traumas?: string[];      // 创伤触发条件
  taboos?: string[];       // 禁忌行为
  coreBeliefs?: string[];  // 核心信念
  isThinProfile?: boolean;
}

export interface CharacterViolation {
  characterName: string;
  category: 'ooc' | 'speech_fingerprint' | 'trauma_response' | 'thin_profile';
  severity: 'warning' | 'error' | 'critical';
  message: string;
  snippet?: string;
}

export interface CharacterConsistencyReport {
  passed: boolean;
  score: number;           // 0 ~ 100
  violations: CharacterViolation[];
  thinProfileCharacters: string[];
}

@Injectable()
export class CharacterConsistencyGuardrailService {
  private readonly logger = new Logger(CharacterConsistencyGuardrailService.name);

  // ========================================================================
  // 主入口
  // ========================================================================

  check(text: string, characters: CharacterProfile[]): CharacterConsistencyReport {
    if (!text || characters.length === 0) {
      return { passed: true, score: 100, violations: [], thinProfileCharacters: [] };
    }

    const violations: CharacterViolation[] = [];
    let score = 100;

    // 检测 thin profiles
    const thinProfiles = characters.filter(
      (c) => c.isThinProfile || (!c.personality && !c.role && !c.speechStyle && !c.traumas),
    );
    if (thinProfiles.length > 0) {
      for (const tp of thinProfiles) {
        violations.push({
          characterName: tp.name,
          category: 'thin_profile',
          severity: 'warning',
          message: `角色"${tp.name}"仅有姓名，缺少人格/角色/语言指纹等设定，建议补充`,
        });
      }
      score -= thinProfiles.length * 5;
    }

    // 对每个有完整设定的角色执行检测
    for (const character of characters) {
      if (character.isThinProfile) continue;

      // 角色在文中出现才检测
      if (!this.characterAppearsInText(text, character.name)) continue;

      // OOC 检测
      if (character.taboos && character.taboos.length > 0) {
        const tabooViolations = this.checkTaboos(text, character);
        violations.push(...tabooViolations);
        score -= tabooViolations.length * 8;
      }

      if (character.coreBeliefs && character.coreBeliefs.length > 0) {
        const beliefViolations = this.checkBeliefs(text, character);
        violations.push(...beliefViolations);
        score -= beliefViolations.length * 6;
      }

      // 语言指纹检测
      if (character.speechStyle) {
        const speechViolations = this.checkSpeechFingerprint(text, character);
        violations.push(...speechViolations);
        score -= speechViolations.length * 4;
      }

      // 创伤反应检测
      if (character.traumas && character.traumas.length > 0) {
        const traumaViolations = this.checkTraumaResponse(text, character);
        violations.push(...traumaViolations);
        score -= traumaViolations.length * 7;
      }
    }

    const passed = score >= 60 && !violations.some((v) => v.severity === 'critical');

    return {
      passed,
      score: Math.max(0, score),
      violations,
      thinProfileCharacters: thinProfiles.map((c) => c.name),
    };
  }

  // ========================================================================
  // 1. OOC — 禁忌触碰检测
  // ========================================================================

  private checkTaboos(text: string, character: CharacterProfile): CharacterViolation[] {
    const violations: CharacterViolation[] = [];

    for (const taboo of character.taboos || []) {
      // 检测角色是否做了禁忌行为
      const tabooPattern = this.buildTabooPattern(character.name, taboo);
      const matches = text.match(tabooPattern);
      if (matches) {
        violations.push({
          characterName: character.name,
          category: 'ooc',
          severity: 'error',
          message: `角色"${character.name}"触碰禁忌"${taboo}"`,
          snippet: this.extractContext(text, matches.index || 0, 60),
        });
      }
    }

    return violations;
  }

  /**
   * 构建"角色名 + 禁忌行为"的正则模式
   */
  private buildTabooPattern(name: string, taboo: string): RegExp {
    // 中文角色名附近的禁忌词
    return new RegExp(`${name}[^。！？]{0,30}${this.escapeRegex(taboo)}`, 'g');
  }

  // ========================================================================
  // 2. OOC — 信念一致性检测
  // ========================================================================

  private checkBeliefs(text: string, character: CharacterProfile): CharacterViolation[] {
    const violations: CharacterViolation[] = [];

    for (const belief of character.coreBeliefs || []) {
      // 检测违背信念的表述
      const contradictionPatterns = this.getBeliefContradictions(belief);
      for (const pattern of contradictionPatterns) {
        const matches = text.match(pattern);
        if (matches) {
          violations.push({
            characterName: character.name,
            category: 'ooc',
            severity: 'warning',
            message: `角色"${character.name}"的行为与其信念"${belief}"不一致`,
            snippet: this.extractContext(text, matches.index || 0, 60),
          });
        }
      }
    }

    return violations;
  }

  /**
   * 根据核心信念生成矛盾检测模式
   */
  private getBeliefContradictions(belief: string): RegExp[] {
    const patterns: RegExp[] = [];

    // 信任类信念
    if (belief.includes('不信任') || belief.includes('怀疑')) {
      patterns.push(/轻易相信|盲目信任|毫不怀疑/g);
    }
    if (belief.includes('信任')) {
      patterns.push(/怀疑一切|从不信任|完全不信/g);
    }

    // 力量类信念
    if (belief.includes('力量') || belief.includes('强大')) {
      patterns.push(/软弱无力|无能为力|放弃抵抗/g);
    }
    if (belief.includes('弱小') || belief.includes('无力')) {
      patterns.push(/力大无穷|无所不能|天下无敌/g);
    }

    // 正义/道德类
    if (belief.includes('正义') || belief.includes('善良')) {
      patterns.push(/为非作歹|残害无辜|不择手段/g);
    }

    return patterns;
  }

  // ========================================================================
  // 3. 语言指纹检测
  // ========================================================================

  private checkSpeechFingerprint(text: string, character: CharacterProfile): CharacterViolation[] {
    const violations: CharacterViolation[] = [];

    // 提取角色的对话内容
    const dialogues = this.extractDialogues(text, character.name);
    if (dialogues.length === 0) return violations;

    const style = character.speechStyle || '';

    // 惜字如金检测
    if (style.includes('惜字如金') || style.includes('寡言') || style.includes('沉默')) {
      for (const dialogue of dialogues) {
        if (dialogue.content.length > 30) {
          violations.push({
            characterName: character.name,
            category: 'speech_fingerprint',
            severity: 'warning',
            message: `角色"${character.name}"设定为惜字如金，但对话长达 ${dialogue.content.length} 字`,
            snippet: dialogue.content.substring(0, 50) + '...',
          });
        }
      }
    }

    // 话多/啰嗦检测
    if (style.includes('话多') || style.includes('啰嗦') || style.includes('健谈')) {
      const shortDialogues = dialogues.filter((d) => d.content.length < 10);
      if (dialogues.length > 3 && shortDialogues.length > dialogues.length / 2) {
        violations.push({
          characterName: character.name,
          category: 'speech_fingerprint',
          severity: 'warning',
          message: `角色"${character.name}"设定为话多型，但 ${shortDialogues.length}/${dialogues.length} 句对话过短`,
        });
      }
    }

    // 句式偏好检测（文雅/粗犷）
    if (style.includes('文雅') || style.includes('斯文')) {
      for (const dialogue of dialogues) {
        if (/妈的|操|靠|他妈的|混账|滚蛋/.test(dialogue.content)) {
          violations.push({
            characterName: character.name,
            category: 'speech_fingerprint',
            severity: 'warning',
            message: `角色"${character.name}"设定为文雅，但对话中出现粗口`,
            snippet: dialogue.content.substring(0, 50),
          });
        }
      }
    }

    return violations;
  }

  // ========================================================================
  // 4. 创伤反应检测
  // ========================================================================

  private checkTraumaResponse(text: string, character: CharacterProfile): CharacterViolation[] {
    const violations: CharacterViolation[] = [];

    for (const trauma of character.traumas || []) {
      // 检测创伤触发条件是否在文中出现
      const triggerPatterns = this.getTraumaTriggers(trauma);
      for (const pattern of triggerPatterns) {
        const matches = text.match(pattern);
        if (matches) {
          // 检查触发后是否有反应
          const matchIndex = matches.index || 0;
          const afterTrigger = text.substring(matchIndex, matchIndex + 300);

          if (!this.hasTraumaResponse(afterTrigger, character.name)) {
            violations.push({
              characterName: character.name,
              category: 'trauma_response',
              severity: 'error',
              message: `角色"${character.name}"的创伤"${trauma}"被触发但无反应`,
              snippet: this.extractContext(text, matchIndex, 80),
            });
          }
        }
      }
    }

    return violations;
  }

  /**
   * 根据创伤描述生成触发条件语义匹配
   */
  private getTraumaTriggers(trauma: string): RegExp[] {
    const triggers: RegExp[] = [];
    const synonyms: Record<string, string[]> = {
      火: ['火焰', '大火', '燃烧', '火光', '火灾', '烧', '烈火', '焚烧'],
      血: ['鲜血', '血迹', '流血', '血红', '血泊', '血腥', '染红'],
      背叛: ['出卖', '背弃', '反叛', '投敌', '泄密', '告密', '出卖'],
      死亡: ['死去', '死亡', '离世', '逝世', '咽气', '毙命', '丧命'],
      黑暗: ['黑暗', '漆黑', '阴暗', '幽暗', '昏暗', '无光', '黑洞'],
      孤独: ['独自', '孤身', '孑然', '形单影只', '无人', '空无一人'],
      囚禁: ['关押', '囚禁', '牢笼', '禁锢', '束缚', '锁住', '困住'],
    };

    for (const [key, words] of Object.entries(synonyms)) {
      if (trauma.includes(key)) {
        for (const word of words) {
          triggers.push(new RegExp(word, 'g'));
        }
      }
    }

    // 兜底：直接用创伤关键词
    if (triggers.length === 0) {
      triggers.push(new RegExp(this.escapeRegex(trauma), 'g'));
    }

    return triggers;
  }

  /**
   * 检查触发后角色是否有反应
   */
  private hasTraumaResponse(afterText: string, characterName: string): boolean {
    const responseKeywords = [
      '颤抖', '发抖', '颤栗', '恐惧', '害怕', '退缩', '后退',
      '脸色苍白', '冷汗', '惊恐', '惊慌', '不安', '紧张',
      '僵硬', '愣住', '呆住', '失神', '恍惚',
      '躲开', '避开', '逃离', '逃跑',
    ];

    // 角色名在触发附近出现 + 反应关键词
    const nameNearby = new RegExp(`${characterName}.{0,50}(${responseKeywords.join('|')})`, 'g');
    return nameNearby.test(afterText);
  }

  // ========================================================================
  // 辅助方法
  // ========================================================================

  /**
   * 检查角色是否在文本中出现
   */
  private characterAppearsInText(text: string, name: string): boolean {
    return new RegExp(this.escapeRegex(name)).test(text);
  }

  /**
   * 提取角色对话
   */
  private extractDialogues(text: string, characterName: string): { content: string; index: number }[] {
    const dialogues: { content: string; index: number }[] = [];

    // 中文引号对话：XXX说："……"
    const dialoguePatterns: RegExp[] = [
      new RegExp(`${characterName}[^""「」]{0,10}[:：]?[""「」]([^""「」]{3,})[""「」]`, 'g'),
      new RegExp(`${characterName}[^。！？]{0,15}[说道讲问问答回应喊叫嚷]{1}[：:]?[""「」]([^""「」]{3,})[""「」]`, 'g'),
    ];

    for (const pattern of dialoguePatterns) {
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(text)) !== null) {
        dialogues.push({
          content: match[1] || match[0],
          index: match.index,
        });
      }
    }

    return dialogues;
  }

  /**
   * 提取指定位置的上下文
   */
  private extractContext(text: string, index: number, radius: number): string {
    const start = Math.max(0, index - radius);
    const end = Math.min(text.length, index + radius);
    let snippet = text.substring(start, end);
    if (start > 0) snippet = '...' + snippet;
    if (end < text.length) snippet = snippet + '...';
    return snippet;
  }

  private escapeRegex(str: string): string {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
}

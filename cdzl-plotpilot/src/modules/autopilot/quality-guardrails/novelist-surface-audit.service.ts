/**
 * NovelistSurfaceAuditService — 专业表面质检
 *
 * 对标原始 PlotPilot-4.6.0 engine/runtime/quality_guardrails/novelist_surface_audit.py。
 *
 * 四个独立扣分函数 + 合并封顶：
 *  1. narrator_register_penalty     — 播音腔/评述套话
 *  2. de_particle_pressure_penalty  — "的"字黏连度
 *  3. repetitive_subject_penalty    — "他/她"起手单调
 *  4. sentence_length_uniformity    — 句长匀速税
 *  5. combined_language_surface_penalty — 合并封顶 0.22
 *  6. default_scene_rhythm_penalty  — 块状段落检测
 *  7. bulky_paragraph_metrics       — 超长段落统计
 */

import { Injectable, Logger } from '@nestjs/common';

// ==================== 接口定义 ====================

export interface SurfacePenalty {
  category: string;
  penalty: number;       // 0.0 ~ 1.0 扣分比例
  maxPenalty: number;    // 封顶值
  details: string;
}

export interface SurfaceAuditReport {
  totalPenalty: number;  // 合并后总扣分 (0.0 ~ 1.0)
  penalties: SurfacePenalty[];
  bulkyParagraphs: BulkyParagraph[];
}

export interface BulkyParagraph {
  lineNumber: number;
  length: number;
  exceedsThreshold: boolean;  // 超过 300 字
}

@Injectable()
export class NovelistSurfaceAuditService {
  private readonly logger = new Logger(NovelistSurfaceAuditService.name);

  // ========================================================================
  // 主入口：完整表面审计
  // ========================================================================

  audit(text: string): SurfaceAuditReport {
    if (!text || text.trim().length === 0) {
      return { totalPenalty: 0, penalties: [], bulkyParagraphs: [] };
    }

    const penalties: SurfacePenalty[] = [];

    penalties.push(this.narratorRegisterPenalty(text));
    penalties.push(this.deParticlePressurePenalty(text));
    penalties.push(this.repetitiveSubjectPenalty(text));
    penalties.push(this.sentenceLengthUniformityPenalty(text));

    const combined = this.combinedLanguageSurfacePenalty(penalties);
    const rhythmPenalty = this.defaultSceneRhythmPenalty(text);
    const bulkyParagraphs = this.bulkyParagraphMetrics(text);

    return {
      totalPenalty: combined,
      penalties: [...penalties, rhythmPenalty],
      bulkyParagraphs,
    };
  }

  // ========================================================================
  // 1. 播音腔/评述套话扣分 (max 0.08)
  // ========================================================================

  private narratorRegisterPenalty(text: string): SurfacePenalty {
    const narratorPatterns: RegExp[] = [
      /值得一提的是/g,
      /值得注意的是/g,
      /总而言之/g,
      /综上所述/g,
      /不可否认/g,
      /必须承认/g,
      /显而易见/g,
      /众所周知/g,
      /严格来说/g,
      /客观地说/g,
    ];

    let hitCount = 0;
    for (const pattern of narratorPatterns) {
      const matches = text.match(pattern);
      hitCount += matches ? matches.length : 0;
    }

    const penalty = Math.min(hitCount * 0.015, 0.08);
    return {
      category: 'narrator_register',
      penalty,
      maxPenalty: 0.08,
      details: hitCount > 0
        ? `播音腔/评述套话 ${hitCount} 处，扣分 ${(penalty * 100).toFixed(1)}%`
        : '未检测到播音腔',
    };
  }

  // ========================================================================
  // 2. "的"字黏连度扣分 (max 0.06)
  // ========================================================================

  private deParticlePressurePenalty(text: string): SurfacePenalty {
    // 检测 "的...的" 黏连结构
    const deChainPattern = /的[^。！？\n]{0,8}的/g;
    const matches = text.match(deChainPattern) || [];

    // 还检测连续"的"密度
    const deCount = (text.match(/的/g) || []).length;
    const totalChars = text.replace(/\s/g, '').length;
    const deDensity = totalChars > 0 ? deCount / totalChars : 0;

    let penalty = 0;

    // 黏连链扣分
    if (matches.length > 5) {
      penalty += Math.min((matches.length - 5) * 0.008, 0.04);
    }

    // 密度扣分（超过 5% 的字符是"的"）
    if (deDensity > 0.05) {
      penalty += Math.min((deDensity - 0.05) * 100 * 0.01, 0.03);
    }

    penalty = Math.min(penalty, 0.06);

    return {
      category: 'de_particle_pressure',
      penalty,
      maxPenalty: 0.06,
      details: matches.length > 0
        ? `"的"字黏连 ${matches.length} 处，密度 ${(deDensity * 100).toFixed(1)}%`
        : '"的"字使用正常',
    };
  }

  // ========================================================================
  // 3. "他/她"起手单调扣分 (max 0.05)
  // ========================================================================

  private repetitiveSubjectPenalty(text: string): SurfacePenalty {
    // 提取所有段落的首句主语
    const paragraphs = text.split(/\n{2,}/).filter((p) => p.trim().length > 0);
    if (paragraphs.length < 3) {
      return { category: 'repetitive_subject', penalty: 0, maxPenalty: 0.05, details: '段落太少，跳过检查' };
    }

    const openingSubjects: string[] = [];
    for (const para of paragraphs) {
      const trimmed = para.trim();
      const firstSentence = trimmed.split(/[。！？]/)[0];
      if (!firstSentence) continue;

      // 提取主语（"他"/"她"/角色名）
      const subjectMatch = firstSentence.match(/^(他|她|它|他们|她们)/);
      if (subjectMatch) {
        openingSubjects.push(subjectMatch[1]);
      }
    }

    // 连续相同主语统计
    let maxConsecutive = 0;
    let currentConsecutive = 0;
    let prevSubject = '';

    for (const subject of openingSubjects) {
      if (subject === prevSubject) {
        currentConsecutive++;
      } else {
        currentConsecutive = 1;
        prevSubject = subject;
      }
      maxConsecutive = Math.max(maxConsecutive, currentConsecutive);
    }

    const ratio = openingSubjects.length > 0
      ? maxConsecutive / openingSubjects.length
      : 0;

    const penalty = ratio > 0.3 ? Math.min((ratio - 0.3) * 0.15, 0.05) : 0;

    return {
      category: 'repetitive_subject',
      penalty,
      maxPenalty: 0.05,
      details: maxConsecutive > 3
        ? `"他/她"起手连续 ${maxConsecutive} 段，占比 ${(ratio * 100).toFixed(0)}%，句式单调`
        : '主语变化正常',
    };
  }

  // ========================================================================
  // 4. 句长匀速税 (max 0.05)
  // ========================================================================

  private sentenceLengthUniformityPenalty(text: string): SurfacePenalty {
    const sentences = text.split(/[。！？\n]+/).filter((s) => s.trim().length > 0);

    if (sentences.length < 10) {
      return { category: 'sentence_length_uniformity', penalty: 0, maxPenalty: 0.05, details: '句子太少，跳过检查' };
    }

    const lengths = sentences.map((s) => s.length);
    const mean = lengths.reduce((a, b) => a + b, 0) / lengths.length;
    const variance = lengths.reduce((sum, l) => sum + Math.pow(l - mean, 2), 0) / lengths.length;
    const stdDev = Math.sqrt(variance);

    // 变异系数 (CV = stdDev / mean)，CV 越小越均匀（不好）
    const cv = mean > 0 ? stdDev / mean : 0;

    // CV < 0.3 说明句长过于均匀
    let penalty = 0;
    if (cv < 0.3) {
      penalty = Math.min((0.3 - cv) * 0.25, 0.05);
    }

    return {
      category: 'sentence_length_uniformity',
      penalty,
      maxPenalty: 0.05,
      details: cv < 0.3
        ? `句长过于均匀 (CV=${cv.toFixed(2)})，建议增加长短句变化`
        : `句长变化合理 (CV=${cv.toFixed(2)})`,
    };
  }

  // ========================================================================
  // 5. 合并封顶 (max 0.22)
  // ========================================================================

  private combinedLanguageSurfacePenalty(penalties: SurfacePenalty[]): number {
    const rawSum = penalties.reduce((sum, p) => sum + p.penalty, 0);
    return Math.min(rawSum, 0.22);
  }

  // ========================================================================
  // 6. 块状段落检测 (max 0.06)
  // ========================================================================

  private defaultSceneRhythmPenalty(text: string): SurfacePenalty {
    const paragraphs = text.split(/\n{2,}/).filter((p) => p.trim().length > 0);

    if (paragraphs.length < 3) {
      return { category: 'scene_rhythm', penalty: 0, maxPenalty: 0.06, details: '段落太少，跳过检查' };
    }

    // 检测超长段落（>500 字）
    const bulkyCount = paragraphs.filter((p) => p.length > 500).length;
    const ratio = bulkyCount / paragraphs.length;

    let penalty = 0;
    if (ratio > 0.2) {
      penalty = Math.min(ratio * 0.15, 0.06);
    }

    return {
      category: 'scene_rhythm',
      penalty,
      maxPenalty: 0.06,
      details: bulkyCount > 0
        ? `超长段落 (>500字) ${bulkyCount}/${paragraphs.length} 段 (${(ratio * 100).toFixed(0)}%)，建议拆分`
        : '段落长度合理',
    };
  }

  // ========================================================================
  // 7. 超长段落统计
  // ========================================================================

  private bulkyParagraphMetrics(text: string): BulkyParagraph[] {
    const paragraphs = text.split(/\n{2,}/).filter((p) => p.trim().length > 0);
    const bulky: BulkyParagraph[] = [];

    for (let i = 0; i < paragraphs.length; i++) {
      const len = paragraphs[i].length;
      if (len > 300) {
        bulky.push({
          lineNumber: i + 1,
          length: len,
          exceedsThreshold: len > 500,
        });
      }
    }

    return bulky;
  }
}

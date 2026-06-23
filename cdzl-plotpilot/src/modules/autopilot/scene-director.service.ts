/**
 * SceneDirectorService — 场景导演
 *
 * 对标原始 PlotPilot-4.6.0 application/engine/services/scene_director_service.py。
 *
 * 功能：
 *  1. 分析章节大纲 → 提取场景导演元数据
 *  2. 输出：角色列表、地点、动作类型、触发关键词、
 *     情感状态、推荐视角、表演备注、动作转移图
 *
 * CPMS-backed: 通过 LLM 调用分析大纲结构
 */

import { Injectable, Logger } from '@nestjs/common';

// ==================== 接口定义 ====================

export interface SceneDirectorRequest {
  chapterNumber: number;
  outline: string;
  novelStyle?: string;
}

export interface SceneNodePayload {
  locationId: string;
  initialProps: string[];
  isEntryPoint: boolean;
}

export interface TransitionEdgePayload {
  sourceLocation: string;
  targetLocation: string;
  requiredAction: string;
  triggerCharacters: string[];
}

export interface ActionTransitionGraphPayload {
  nodes: SceneNodePayload[];
  edges: TransitionEdgePayload[];
  description: string;
}

export interface SceneDirectorAnalysis {
  /** 本章涉及的角色 */
  characters: string[];
  /** 场景地点 */
  locations: string[];
  /** 动作类型（如：追逐、对峙、揭示、谈判） */
  actionTypes: string[];
  /** 触发剧情推进的关键词 */
  triggerKeywords: string[];
  /** 主导情感状态 */
  emotionalState: string;
  /** 推荐视角角色 */
  pov: string;
  /** 写作表演备注 */
  performanceNotes: string[];
  /** 动作过场流转图 */
  actionTransitionGraph: ActionTransitionGraphPayload;
}

const LLM_ENGINE_URL = 'http://127.0.0.1:18006/api/v1/engine/llm/generate';

@Injectable()
export class SceneDirectorService {
  private readonly logger = new Logger(SceneDirectorService.name);

  // ========================================================================
  // 主入口：分析章节大纲
  // ========================================================================

  async analyze(request: SceneDirectorRequest): Promise<SceneDirectorAnalysis> {
    const { chapterNumber, outline, novelStyle } = request;

    if (!outline || outline.trim().length === 0) {
      return this.emptyAnalysis();
    }

    try {
      const prompt = this.buildSceneDirectorPrompt(chapterNumber, outline, novelStyle);
      const response = await this.callLLM(prompt);

      if (response) {
        return this.parseResponse(response, chapterNumber, outline);
      }
    } catch (err: any) {
      this.logger.warn(`Scene director analysis failed for chapter ${chapterNumber}: ${err.message}`);
    }

    // LLM 失败时，回退到基于规则的分析
    return this.ruleBasedAnalysis(chapterNumber, outline);
  }

  // ========================================================================
  // 分析多个章节（批量）
  // ========================================================================

  async analyzeBatch(requests: SceneDirectorRequest[]): Promise<SceneDirectorAnalysis[]> {
    const results: SceneDirectorAnalysis[] = [];

    for (const req of requests) {
      try {
        results.push(await this.analyze(req));
      } catch (err: any) {
        this.logger.error(`Scene director batch analysis failed for chapter ${req.chapterNumber}: ${err.message}`);
        results.push(this.emptyAnalysis());
      }
    }

    return results;
  }

  // ========================================================================
  // LLM 调用
  // ========================================================================

  private buildSceneDirectorPrompt(chapterNumber: number, outline: string, novelStyle?: string): string {
    return `你是一位专业的场景导演（Scene Director），请分析以下章节大纲，提取场景导演元数据。

## 章节 ${chapterNumber} 大纲
${outline.trim()}
${novelStyle ? `\n## 小说风格\n${novelStyle}` : ''}

## 分析要求
请以 JSON 格式返回以下字段：

1. **characters**: 本章涉及的角色名称列表
2. **locations**: 本章场景地点列表
3. **actionTypes**: 动作类型（如：追逐、对峙、揭示、谈判、战斗、逃亡、重逢、告别等）
4. **triggerKeywords**: 触发剧情推进的关键词（3-8个）
5. **emotionalState**: 本章主导情感状态（如：紧张、悲伤、兴奋、压抑、温暖等）
6. **pov**: 推荐视角角色（信息差最大或力量最弱的角色）
7. **performanceNotes**: 写作表演备注（3-5条具体的写作建议）
8. **actionTransitionGraph**: 动作过场流转图
   - nodes: 场景节点 [{ locationId, initialProps: [], isEntryPoint: true/false }]
   - edges: 转移边 [{ sourceLocation, targetLocation, requiredAction, triggerCharacters: [] }]
   - description: 流转图描述

## 输出格式
\`\`\`json
{
  "characters": ["角色1", "角色2"],
  "locations": ["地点1", "地点2"],
  "actionTypes": ["对峙", "揭示"],
  "triggerKeywords": ["关键词1", "关键词2"],
  "emotionalState": "紧张",
  "pov": "角色1",
  "performanceNotes": ["建议1", "建议2"],
  "actionTransitionGraph": {
    "nodes": [{ "locationId": "地点1", "initialProps": [], "isEntryPoint": true }],
    "edges": [{ "sourceLocation": "地点1", "targetLocation": "地点2", "requiredAction": "移动", "triggerCharacters": ["角色1"] }],
    "description": "从地点1移动到地点2"
  }
}
\`\`\`

只返回 JSON，不要其他内容。`;
  }

  private async callLLM(prompt: string): Promise<string | null> {
    const response = await fetch(LLM_ENGINE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemPrompt: '你是一位专业的场景导演，擅长分析小说章节结构。请严格按 JSON 格式输出。',
        userPrompt: prompt,
        temperature: 0.2,
        maxTokens: 2048,
      }),
    });

    if (!response.ok) {
      throw new Error(`LLM responded ${response.status}`);
    }

    const data = await response.json();
    return data.text || data.output || data.content || '';
  }

  // ========================================================================
  // JSON 解析
  // ========================================================================

  private parseResponse(raw: string, chapterNumber: number, outline: string): SceneDirectorAnalysis {
    try {
      // 提取 JSON 块
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new Error('No JSON found in response');
      }

      const parsed = JSON.parse(jsonMatch[0]);

      return {
        characters: Array.isArray(parsed.characters) ? parsed.characters : [],
        locations: Array.isArray(parsed.locations) ? parsed.locations : [],
        actionTypes: Array.isArray(parsed.actionTypes) ? parsed.actionTypes : [],
        triggerKeywords: Array.isArray(parsed.triggerKeywords) ? parsed.triggerKeywords : [],
        emotionalState: typeof parsed.emotionalState === 'string' ? parsed.emotionalState : '中性',
        pov: typeof parsed.pov === 'string' ? parsed.pov : '',
        performanceNotes: Array.isArray(parsed.performanceNotes) ? parsed.performanceNotes : [],
        actionTransitionGraph: this.coerceATG(parsed.actionTransitionGraph),
      };
    } catch (err: any) {
      this.logger.warn(`Failed to parse scene director response: ${err.message}`);
      return this.ruleBasedAnalysis(chapterNumber, outline);
    }
  }

  private coerceATG(raw: any): ActionTransitionGraphPayload {
    if (!raw || typeof raw !== 'object') {
      return { nodes: [], edges: [], description: '' };
    }

    return {
      nodes: Array.isArray(raw.nodes)
        ? raw.nodes.map((n: any) => ({
            locationId: n.locationId || n.location_id || '',
            initialProps: Array.isArray(n.initialProps) ? n.initialProps : [],
            isEntryPoint: !!n.isEntryPoint,
          }))
        : [],
      edges: Array.isArray(raw.edges)
        ? raw.edges.map((e: any) => ({
            sourceLocation: e.sourceLocation || e.source_location || '',
            targetLocation: e.targetLocation || e.target_location || '',
            requiredAction: e.requiredAction || e.required_action || '',
            triggerCharacters: Array.isArray(e.triggerCharacters) ? e.triggerCharacters : [],
          }))
        : [],
      description: typeof raw.description === 'string' ? raw.description : '',
    };
  }

  // ========================================================================
  // 基于规则的回退分析
  // ========================================================================

  private ruleBasedAnalysis(chapterNumber: number, outline: string): SceneDirectorAnalysis {
    const analysis: SceneDirectorAnalysis = {
      characters: [],
      locations: [],
      actionTypes: [],
      triggerKeywords: [],
      emotionalState: '中性',
      pov: '',
      performanceNotes: [],
      actionTransitionGraph: { nodes: [], edges: [], description: '' },
    };

    // 提取角色名（"XX说"/"XX道"模式）
    const speakerPattern = /([^\s，。！？：""「」]{1,4})(?:说|道|问|答|喊|叫|嚷|低语|喃喃|冷声|沉声|轻叹)/g;
    let match: RegExpExecArray | null;
    while ((match = speakerPattern.exec(outline)) !== null) {
      if (!analysis.characters.includes(match[1])) {
        analysis.characters.push(match[1]);
      }
    }

    // 提取地点
    const locationPatterns = [
      /在([^\s，。！？]{2,6}(?:殿|厅|室|院|楼|阁|城|镇|村|山|林|谷|河|湖|海|街|巷|道|路|场|店|铺|房|屋|塔|桥|门|墙))/g,
      /([^\s，。！？]{2,4}(?:殿|厅|室|院|楼|阁|城|镇|村))/g,
    ];
    for (const pattern of locationPatterns) {
      let locMatch: RegExpExecArray | null;
      while ((locMatch = pattern.exec(outline)) !== null) {
        if (!analysis.locations.includes(locMatch[1])) {
          analysis.locations.push(locMatch[1]);
        }
      }
    }

    // 检测动作类型
    const actionTypePatterns: Array<{ pattern: RegExp; type: string }> = [
      { pattern: /战斗|打斗|厮杀|搏斗|激战|交锋|对决|过招/g, type: '战斗' },
      { pattern: /对峙|对立|僵持|对质|争锋/g, type: '对峙' },
      { pattern: /揭示|揭露|发现|真相|秘密|揭开/g, type: '揭示' },
      { pattern: /逃亡|逃跑|追捕|追杀|逃命|奔逃/g, type: '逃亡' },
      { pattern: /谈判|协商|交涉|商谈|议和/g, type: '谈判' },
      { pattern: /重逢|相遇|再见|归来|重聚/g, type: '重逢' },
      { pattern: /告别|离别|离去|分开|分手/g, type: '告别' },
    ];
    for (const { pattern, type } of actionTypePatterns) {
      if (pattern.test(outline)) {
        analysis.actionTypes.push(type);
      }
    }

    // 情感状态检测
    const emotionPatterns: Array<{ pattern: RegExp; emotion: string }> = [
      { pattern: /紧张|危急|危险|千钧一发|生死/g, emotion: '紧张' },
      { pattern: /悲伤|悲痛|哀伤|流泪|哭泣/g, emotion: '悲伤' },
      { pattern: /愤怒|怒火|暴怒|愤恨|怒不可遏/g, emotion: '愤怒' },
      { pattern: /温暖|温馨|柔情|柔情蜜意|感动/g, emotion: '温暖' },
      { pattern: /恐惧|害怕|恐怖|惊悚|毛骨悚然/g, emotion: '恐惧' },
      { pattern: /兴奋|激动|狂喜|欣喜|雀跃/g, emotion: '兴奋' },
    ];
    for (const { pattern, emotion } of emotionPatterns) {
      if (pattern.test(outline)) {
        analysis.emotionalState = emotion;
        break;
      }
    }

    // 推荐视角角色
    if (analysis.characters.length > 0) {
      analysis.pov = analysis.characters[0];
    }

    // 表演备注
    if (analysis.actionTypes.length > 0) {
      analysis.performanceNotes.push(
        `本章包含${analysis.actionTypes.join('、')}场景，注意节奏控制`,
      );
    }
    if (analysis.emotionalState !== '中性') {
      analysis.performanceNotes.push(
        `主导情感为"${analysis.emotionalState}"，注意情感层次的递进`,
      );
    }

    // 提取触发关键词
    analysis.triggerKeywords = outline
      .replace(/[，。！？、\n]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 2 && w.length <= 4)
      .filter((w, i, arr) => arr.indexOf(w) === i)
      .slice(0, 8);

    // 场景图
    if (analysis.locations.length >= 2) {
      for (let i = 0; i < analysis.locations.length - 1; i++) {
        analysis.actionTransitionGraph.nodes.push({
          locationId: analysis.locations[i],
          initialProps: [],
          isEntryPoint: i === 0,
        });
        analysis.actionTransitionGraph.edges.push({
          sourceLocation: analysis.locations[i],
          targetLocation: analysis.locations[i + 1],
          requiredAction: '场景切换',
          triggerCharacters: analysis.characters.slice(0, 2),
        });
      }
      // 最后一个节点
      analysis.actionTransitionGraph.nodes.push({
        locationId: analysis.locations[analysis.locations.length - 1],
        initialProps: [],
        isEntryPoint: false,
      });
      analysis.actionTransitionGraph.description =
        `从 ${analysis.locations[0]} 到 ${analysis.locations[analysis.locations.length - 1]} 的场景流转`;
    }

    return analysis;
  }

  private emptyAnalysis(): SceneDirectorAnalysis {
    return {
      characters: [],
      locations: [],
      actionTypes: [],
      triggerKeywords: [],
      emotionalState: '中性',
      pov: '',
      performanceNotes: [],
      actionTransitionGraph: { nodes: [], edges: [], description: '' },
    };
  }
}

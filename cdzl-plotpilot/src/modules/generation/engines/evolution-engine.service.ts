import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, FindOptionsWhere } from 'typeorm';
import { Character } from '../../bible/entities/character.entity';
import { CharacterRelation } from '../../bible/entities/character-relation.entity';
import { WorldSetting } from '../../bible/entities/world-setting.entity';
import { Timeline } from '../../bible/entities/timeline.entity';
import { Chapter } from '../../chapters/entities/chapter.entity';

// ==================== 接口定义 ====================

export interface CharacterStateChange {
  characterId: string;
  characterName: string;
  beforeState: string;
  afterState: string;
  changeType: 'growth' | 'regression' | 'revelation' | 'relationship' | 'none';
}

export interface RelationshipChange {
  characterId: string;
  targetCharacterId: string;
  beforeRelation: string;
  afterRelation: string;
  changeDescription: string;
}

export interface WorldSettingChange {
  settingId: string;
  settingName: string;
  beforeDescription: string;
  afterDescription: string;
  changeDescription: string;
}

export interface TimelineAdvance {
  previousTimeline: string;
  currentTimeline: string;
  timeJump: string;
  chapterNumber: number;
}

const LLM_ENGINE_URL = 'http://127.0.0.1:18006/api/v1/engine/llm/generate';

const EVOLUTION_SYSTEM_PROMPT = `你是一位小说角色状态分析师。分析新章节对角色状态和关系的影响。

只返回 JSON：
{
  "characterChanges": [
    { "characterName": "角色名", "stateChange": "状态变化描述", "changeType": "growth|regression|revelation|relationship|none" }
  ],
  "relationshipChanges": [
    { "character1": "角色1", "character2": "角色2", "changeDescription": "关系变化描述" }
  ],
  "worldSettingChanges": [
    { "settingName": "设定名称", "changeDescription": "变化描述" }
  ],
  "timelineAdvance": {
    "timeJump": "时间推进描述",
    "significant": true
  }
}`;

@Injectable()
export class EvolutionEngineService {
  private readonly logger = new Logger(EvolutionEngineService.name);

  constructor(
    @InjectRepository(Character)
    private readonly characterRepo: Repository<Character>,
    @InjectRepository(CharacterRelation)
    private readonly relationRepo: Repository<CharacterRelation>,
    @InjectRepository(WorldSetting)
    private readonly worldSettingRepo: Repository<WorldSetting>,
    @InjectRepository(Timeline)
    private readonly timelineRepo: Repository<Timeline>,
  ) {}

  /**
   * 角色状态演化：根据新章节更新角色状态
   */
  async evolveCharacterStates(novelId: string, chapter: Chapter): Promise<CharacterStateChange[]> {
    const characters = await this.characterRepo.find({
      where: { novelId },
      select: ['id', 'name', 'status', 'personality', 'arc', 'role'],
    });

    if (!chapter.content || characters.length === 0) return [];

    try {
      const userPrompt = JSON.stringify({
        chapter_content: chapter.content.substring(0, 5000),
        characters: characters.map(c => ({
          id: c.id,
          name: c.name,
          currentStatus: c.status,
          personality: c.personality,
          role: c.role,
        })),
      });

      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: EVOLUTION_SYSTEM_PROMPT,
          userPrompt,
          temperature: 0.3,
          maxTokens: 2000,
        }),
      });

      if (!response.ok) throw new Error(`LLM responded ${response.status}`);

      const data = await response.json();
      const text = data.text || data.output || '';
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return [];

      const parsed = JSON.parse(jsonMatch[0]);
      const changes: CharacterStateChange[] = [];

      for (const cc of parsed.characterChanges || []) {
        const char = characters.find(c =>
          c.name.toLowerCase().includes(cc.characterName?.toLowerCase() || ''),
        );
        if (char && cc.changeType && cc.changeType !== 'none') {
          changes.push({
            characterId: char.id,
            characterName: char.name,
            beforeState: char.status,
            afterState: cc.stateChange || char.status,
            changeType: cc.changeType,
          });

          // 更新角色状态
          char.status = 'active';
          if (cc.stateChange) {
            char.arc = (char.arc || '') + `\n[Ch${chapter.number}] ${cc.stateChange}`;
          }
          await this.characterRepo.save(char);
        }
      }

      return changes;
    } catch (err: any) {
      this.logger.warn(`Character evolution failed: ${err.message}`);
      return [];
    }
  }

  /**
   * 关系演化：检测和更新角色关系变化
   */
  async evolveRelationships(novelId: string, chapter: Chapter): Promise<RelationshipChange[]> {
    const relations = await this.relationRepo.find({
      where: { novelId } as FindOptionsWhere<typeof CharacterRelation.prototype>,
    });

    const characters = await this.characterRepo.find({
      where: { novelId },
      select: ['id', 'name'],
    });

    if (!chapter.content || relations.length === 0) return [];

    try {
      const userPrompt = JSON.stringify({
        chapter_content: chapter.content.substring(0, 4000),
        existingRelations: relations.map(r => ({
          id: r.id,
          characterId: r.characterId,
          targetCharacterId: r.targetCharacterId,
          relationType: r.relationType,
        })),
        characters: characters.map(c => ({ id: c.id, name: c.name })),
      });

      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: `分析本章中角色关系的变化。只返回 JSON：\n{\n  "relationshipChanges": [\n    { "character1": "角色1名", "character2": "角色2名", "changeDescription": "变化描述" }\n  ]\n}`,
          userPrompt,
          temperature: 0.3,
          maxTokens: 1000,
        }),
      });

      if (!response.ok) throw new Error(`LLM responded ${response.status}`);

      const data = await response.json();
      const text = data.text || data.output || '';
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return [];

      const parsed = JSON.parse(jsonMatch[0]);
      const changes: RelationshipChange[] = [];

      for (const rc of parsed.relationshipChanges || []) {
        const c1 = characters.find(c => c.name.includes(rc.character1));
        const c2 = characters.find(c => c.name.includes(rc.character2));
        if (c1 && c2) {
          const existingRel = relations.find(r =>
            (r.characterId === c1.id && r.targetCharacterId === c2.id) ||
            (r.characterId === c2.id && r.targetCharacterId === c1.id),
          );

          if (existingRel) {
            changes.push({
              characterId: c1.id,
              targetCharacterId: c2.id,
              beforeRelation: existingRel.relationType || '未知',
              afterRelation: rc.changeDescription || existingRel.relationType,
              changeDescription: rc.changeDescription || '',
            });
            existingRel.description = (existingRel.description || '') + `\n[Ch${chapter.number}] ${rc.changeDescription}`;
            await this.relationRepo.save(existingRel);
          }
        }
      }

      return changes;
    } catch (err: any) {
      this.logger.warn(`Relationship evolution failed: ${err.message}`);
      return [];
    }
  }

  /**
   * 世界观演化：检测世界设定是否需要更新
   */
  async evolveWorldSettings(novelId: string, chapter: Chapter): Promise<WorldSettingChange[]> {
    const settings = await this.worldSettingRepo.find({
      where: { novelId },
      select: ['id', 'name', 'description'],
    });

    if (!chapter.content || settings.length === 0) return [];

    try {
      const userPrompt = JSON.stringify({
        chapter_content: chapter.content.substring(0, 4000),
        worldSettings: settings.map(s => ({ id: s.id, name: s.name, description: s.description })),
      });

      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: `分析本章中是否有新的世界观信息需要记录。只返回 JSON：\n{\n  "changes": [\n    { "settingName": "设定名", "newInfo": "新信息" }\n  ]\n}`,
          userPrompt,
          temperature: 0.3,
          maxTokens: 1000,
        }),
      });

      if (!response.ok) return [];

      const data = await response.json();
      const text = data.text || data.output || '';
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return [];

      const parsed = JSON.parse(jsonMatch[0]);
      const changes: WorldSettingChange[] = [];

      for (const wc of parsed.changes || []) {
        const setting = settings.find(s => s.name.includes(wc.settingName));
        if (setting && wc.newInfo) {
          changes.push({
            settingId: setting.id,
            settingName: setting.name,
            beforeDescription: setting.description || '',
            afterDescription: (setting.description || '') + `\n[Ch${chapter.number}] ${wc.newInfo}`,
            changeDescription: wc.newInfo,
          });
          setting.description = changes[changes.length - 1].afterDescription;
          await this.worldSettingRepo.save(setting);
        }
      }

      return changes;
    } catch (err: any) {
      this.logger.warn(`World setting evolution failed: ${err.message}`);
      return [];
    }
  }

  /**
   * 时间线推进
   */
  async advanceTimeline(novelId: string, chapter: Chapter): Promise<TimelineAdvance> {
    const timelines = await this.timelineRepo.find({
      where: { novelId },
      order: { sortOrder: 'DESC' },
      take: 1,
    });

    const prev = timelines.length > 0 ? timelines[0].description || '故事开始' : '故事开始';

    const result: TimelineAdvance = {
      previousTimeline: prev,
      currentTimeline: `第${chapter.number}章：${chapter.title}`,
      timeJump: '未检测到明显时间跳跃',
      chapterNumber: chapter.number,
    };

    return result;
  }
}

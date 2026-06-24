import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, FindOptionsWhere } from 'typeorm';
import { Character } from '../../bible/entities/character.entity';
import { CharacterRelation } from '../../bible/entities/character-relation.entity';
import { Chapter } from '../../chapters/entities/chapter.entity';
import { ChapterSummary } from '../../knowledge/entities/chapter-summary.entity';
import { Foreshadow } from '../../planning/entities/foreshadow.entity';

// ==================== 接口定义 ====================

export interface Memory {
  chapterNumber: number;
  summary: string;
  importance: number;
  type: 'event' | 'revelation' | 'relationship' | 'growth';
}

export interface RelationshipContext {
  targetName: string;
  relationType: string;
  description: string;
  recentInteractions: string[];
}

export interface CharacterContext {
  characterId: string;
  name: string;
  currentState: string;
  keyMemories: Memory[];
  relationships: RelationshipContext[];
  recentActions: string[];
  personality: string;
}

export interface NovelContext {
  genre: string;
  styleGuide: string;
  currentChapter: number;
  plotSummary: string;
  activeForeshadows: Array<{ id: string; title: string; status: string }>;
  characters: CharacterContext[];
}

const LLM_ENGINE_URL = 'http://127.0.0.1:18006/api/v1/engine/llm/generate';

@Injectable()
export class MemoryEngineService {
  private readonly logger = new Logger(MemoryEngineService.name);

  constructor(
    @InjectRepository(Character)
    private readonly characterRepo: Repository<Character>,
    @InjectRepository(CharacterRelation)
    private readonly relationRepo: Repository<CharacterRelation>,
    @InjectRepository(Chapter)
    private readonly chapterRepo: Repository<Chapter>,
    @InjectRepository(ChapterSummary)
    private readonly chapterSummaryRepo: Repository<ChapterSummary>,
    @InjectRepository(Foreshadow)
    private readonly foreshadowRepo: Repository<Foreshadow>,
  ) {}

  /**
   * 为角色编译上下文记忆（用于 LLM prompt 注入）
   */
  async compileCharacterContext(characterId: string, novelId: string): Promise<CharacterContext> {
    const character = await this.characterRepo.findOneBy({ id: characterId, novelId });
    if (!character) {
      return this.getDefaultCharacterContext(characterId, '未知角色');
    }

    const relations = await this.relationRepo.find({
      where: { novelId } as FindOptionsWhere<CharacterRelation>,
    });

    const myRelations = relations.filter(
      r => r.characterId === characterId || r.targetCharacterId === characterId,
    );

    const relationContexts: RelationshipContext[] = await Promise.all(
      myRelations.map(async (rel) => {
        const otherId = rel.characterId === characterId ? rel.targetCharacterId : rel.characterId;
        const other = await this.characterRepo.findOneBy({ id: otherId, novelId });
        return {
          targetName: other?.name || '未知',
          relationType: rel.relationType || '未知',
          description: rel.description || '',
          recentInteractions: [],
        };
      }),
    );

    const summaries = await this.chapterSummaryRepo.find({
      where: { novelId },
      order: { chapterNumber: 'DESC' },
      take: 10,
    });

    const memories: Memory[] = summaries.map(s => ({
      chapterNumber: s.chapterNumber,
      summary: s.summary,
      importance: 5,
      type: 'event' as const,
    }));

    return {
      characterId,
      name: character.name,
      currentState: character.status || 'active',
      keyMemories: memories,
      relationships: relationContexts,
      recentActions: [],
      personality: character.personality || '',
    };
  }

  /**
   * 编译全角色上下文（用于章节生成的 prompt 注入）
   */
  async compileAllContexts(novelId: string): Promise<NovelContext> {
    const characters = await this.characterRepo.find({
      where: { novelId },
      select: ['id', 'name', 'personality', 'status', 'role', 'arc'],
    });

    const chapters = await this.chapterRepo.find({
      where: { novelId },
      order: { number: 'DESC' },
      take: 1,
      select: ['number'],
    });

    const activeForeshadows = await this.foreshadowRepo.find({
      where: { novelId, status: 'planted' },
      select: ['id', 'title', 'status'],
    });

    const summaries = await this.chapterSummaryRepo.find({
      where: { novelId },
      order: { chapterNumber: 'DESC' },
      take: 5,
    });

    const characterContexts = await Promise.all(
      characters.map(async (ch) => this.compileCharacterContext(ch.id, novelId)),
    );

    return {
      genre: '小说',
      styleGuide: '',
      currentChapter: chapters.length > 0 ? chapters[0].number : 0,
      plotSummary: summaries.map(s => `第${s.chapterNumber}章：${s.summary}`).join('\n'),
      activeForeshadows: activeForeshadows.map(f => ({
        id: f.id,
        title: f.title,
        status: f.status,
      })),
      characters: characterContexts,
    };
  }

  /**
   * 提取角色的关键记忆
   */
  async extractKeyMemories(characterId: string, novelId: string): Promise<Memory[]> {
    const character = await this.characterRepo.findOneBy({ id: characterId, novelId });
    if (!character) return [];

    const summaries = await this.chapterSummaryRepo.find({
      where: { novelId },
      order: { chapterNumber: 'DESC' },
      take: 20,
    });

    // 通过 LLM 提取与该角色相关的关键记忆
    try {
      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: `从以下章节摘要中提取与角色"${character.name}"相关的关键记忆。\n只返回 JSON 数组：\n[\n  { "chapterNumber": 1, "summary": "记忆摘要", "importance": 8, "type": "event|revelation|relationship|growth" }\n]`,
          userPrompt: summaries.map(s => `第${s.chapterNumber}章：${s.summary}`).join('\n'),
          temperature: 0.3,
          maxTokens: 2000,
        }),
      });

      if (!response.ok) throw new Error(`LLM responded ${response.status}`);

      const data = await response.json();
      const text = data.text || data.output || '';
      const jsonMatch = text.match(/\[[\s\S]*\]/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        return parsed.map((m: any) => ({
          chapterNumber: m.chapterNumber || 0,
          summary: m.summary || '',
          importance: m.importance || 5,
          type: m.type || 'event',
        }));
      }
    } catch (err: any) {
      this.logger.warn(`Memory extraction failed for ${character.name}: ${err.message}`);
    }

    // 降级：返回章节摘要作为记忆
    return summaries.map(s => ({
      chapterNumber: s.chapterNumber,
      summary: s.summary,
      importance: 5,
      type: 'event' as const,
    }));
  }

  /**
   * 编译角色关系图谱上下文
   */
  async compileRelationshipContext(characterId: string, novelId: string): Promise<RelationshipContext[]> {
    const character = await this.characterRepo.findOneBy({ id: characterId, novelId });
    if (!character) return [];

    const relations = await this.relationRepo.find({
      where: { novelId } as FindOptionsWhere<CharacterRelation>,
    });

    const myRelations = relations.filter(
      r => r.characterId === characterId || r.targetCharacterId === characterId,
    );

    return Promise.all(
      myRelations.map(async (rel) => {
        const otherId = rel.characterId === characterId ? rel.targetCharacterId : rel.characterId;
        const other = await this.characterRepo.findOneBy({ id: otherId, novelId });
        return {
          targetName: other?.name || '未知角色',
          relationType: rel.relationType || '未知',
          description: rel.description || '',
          recentInteractions: [],
        };
      }),
    );
  }

  private getDefaultCharacterContext(id: string, name: string): CharacterContext {
    return {
      characterId: id,
      name,
      currentState: 'active',
      keyMemories: [],
      relationships: [],
      recentActions: [],
      personality: '',
    };
  }
}

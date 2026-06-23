import { Injectable, NotFoundException, Logger, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BibleService } from '../bible/bible.service';
import { Character } from '../bible/entities/character.entity';
import { CharacterRelation } from '../bible/entities/character-relation.entity';
import { Chapter } from '../chapters/entities/chapter.entity';
import { NarrativeBeat } from '../narrative/entities/narrative-beat.entity';
import { Novel } from '../novels/entities/novel.entity';
import { DialogueEntryDto } from './dto/dialogue-entry.dto';
import { CharacterAnchorDto } from './dto/character-anchor.dto';
import { SaveCharacterAnchorDto } from './dto/character-anchor.dto';
import {
  GenerateDialogueRequestDto,
  GenerateDialogueResponseDto,
} from './dto/generate-dialogue.dto';

const LLM_ENGINE_URL = 'http://127.0.0.1:18006/api/v1/engine/llm/generate';

function fetchWithTimeout(url: string, options: RequestInit, timeoutMs = 60000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
}

@Injectable()
export class SandboxService {
  private readonly logger = new Logger(SandboxService.name);

  constructor(
    @InjectRepository(Character) private characterRepo: Repository<Character>,
    @InjectRepository(CharacterRelation) private relationRepo: Repository<CharacterRelation>,
    @InjectRepository(Chapter) private chapterRepo: Repository<Chapter>,
    @InjectRepository(NarrativeBeat) private beatRepo: Repository<NarrativeBeat>,
    @InjectRepository(Novel) private novelRepo: Repository<Novel>,
    private readonly bibleService: BibleService,
  ) {}

  private async checkNovel(novelId: string, userId: string) {
    const novel = await this.novelRepo.findOneBy({ id: novelId, userId });
    if (!novel) throw new NotFoundException('Novel not found');
    return novel;
  }

  // ========================================================================
  // GET /:novelId/sandbox/dialogue-whitelist
  // ========================================================================

  async getDialogueWhitelist(
    novelId: string,
    userId: string,
    chapterNumber?: number,
    speaker?: string,
  ): Promise<DialogueEntryDto[]> {
    await this.checkNovel(novelId, userId);

    // Load narrative beats tagged with "对话:" or "对白:"
    const where: any = { novelId };
    if (chapterNumber !== undefined) {
      where.chapterId = null; // beats may not always have chapterId; we search across all
    }

    const beats = await this.beatRepo.find({
      where: { novelId },
      order: { orderIndex: 'ASC' },
    });

    // Also load chapters for content-based dialogue extraction
    const chapters = await this.chapterRepo.find({
      where: { novelId },
      order: { number: 'ASC' },
    });

    if (chapterNumber !== undefined) {
      const filtered = chapters.filter(c => c.number === chapterNumber);
      chapters.length = 0;
      chapters.push(...filtered);
    }

    const entries: DialogueEntryDto[] = [];
    let dialogueIdx = 0;

    // Extract dialogue from NarrativeBeats tagged as dialogue
    for (const beat of beats) {
      const isDialogueBeat =
        beat.beatType === 'dialogue' ||
        (beat.description && /对话[:：]|对白[:：]/i.test(beat.description)) ||
        (beat.title && /对话[:：]|对白[:：]/i.test(beat.title));

      if (!isDialogueBeat) continue;

      // Determine chapter number from chapterId if available
      let chNumber = 0;
      if (beat.chapterId) {
        const ch = chapters.find(c => c.id === beat.chapterId);
        chNumber = ch?.number ?? 0;
      }

      // Extract speaker from tags — check title/description for speaker hints
      const speakerFromBeat = this.extractSpeakerFromBeat(beat);

      if (speaker && speakerFromBeat && speakerFromBeat !== speaker) continue;

      // If no content, use description as content
      const content = beat.description || beat.title || '';

      entries.push({
        dialogue_id: `beat-${beat.id}`,
        chapter: chNumber,
        speaker: speakerFromBeat || 'Unknown',
        content: content.replace(/^对话[:：]\s*/i, '').replace(/^对白[:：]\s*/i, ''),
        context: '',
        tags: beat.charactersInvolved || [],
      });
    }

    // Extract dialogue from chapter content using pattern matching
    for (const chapter of chapters) {
      if (chapterNumber !== undefined && chapter.number !== chapterNumber) continue;
      if (!chapter.content) continue;

      const extracted = this.extractDialoguesFromContent(chapter.content, chapter.number);

      for (const item of extracted) {
        if (speaker && item.speaker !== speaker) continue;
        entries.push({
          dialogue_id: `ch-${chapter.id}-${dialogueIdx++}`,
          chapter: chapter.number,
          speaker: item.speaker,
          content: item.content,
          context: item.context,
          tags: ['dialogue'],
        });
      }
    }

    return entries;
  }

  /**
   * Extract speaker name from a NarrativeBeat
   */
  private extractSpeakerFromBeat(beat: NarrativeBeat): string | null {
    const text = `${beat.title || ''} ${beat.description || ''}`;

    // Try patterns: "角色名:" or "说话人:角色名"
    const speakerMatch = text.match(/(?:说话人|角色|speaker)[:：]\s*(\S+)/i);
    if (speakerMatch) return speakerMatch[1];

    // If charactersInvolved has entries, use the first one
    if (beat.charactersInvolved && beat.charactersInvolved.length > 0) {
      return beat.charactersInvolved[0];
    }

    return null;
  }

  /**
   * Extract dialogue entries from chapter content text.
   * Looks for Chinese quotation mark patterns: "..." and "..."
   */
  private extractDialoguesFromContent(
    content: string,
    chapterNumber: number,
  ): Array<{ speaker: string; content: string; context: string }> {
    const results: Array<{ speaker: string; content: string; context: string }> = [];

    // Pattern: optional context line, then speaker says "dialogue"
    // Match patterns like: 角色名说："对话内容"
    // Or just quoted text with surrounding context
    const dialoguePattern = /(.{0,30}?)[“「]([^”」\n]{2,200})[”」]/g;

    let match;
    while ((match = dialoguePattern.exec(content)) !== null) {
      let context = match[1].trim();
      const dialogue = match[2].trim();

      // Try to extract speaker from context
      let speaker = 'Unknown';
      const speakerMatch = context.match(/(\S{1,10})(?:说|道|问|答|喊|叫|吼|低语|呢喃|开口|笑|哭)[道说]?[:：]?/);
      if (speakerMatch) {
        speaker = speakerMatch[1];
      } else {
        // Try simple "Name:" pattern
        const nameMatch = context.match(/^(\S{1,10})[:：]/);
        if (nameMatch) {
          speaker = nameMatch[1];
        }
      }

      results.push({
        speaker,
        content: dialogue,
        context: context || `Chapter ${chapterNumber}`,
      });
    }

    // Also match English-style quoted dialogue
    const englishPattern = /(.{0,30}?)"([^"\n]{2,200})"/g;
    while ((match = englishPattern.exec(content)) !== null) {
      let context = match[1].trim();
      const dialogue = match[2].trim();

      let speaker = 'Unknown';
      const speakerMatch = context.match(/(\S{1,10})\s*(?:said|asked|replied|shouted|whispered|murmured)/i);
      if (speakerMatch) {
        speaker = speakerMatch[1];
      }

      results.push({
        speaker,
        content: dialogue,
        context: context || `Chapter ${chapterNumber}`,
      });
    }

    return results;
  }

  // ========================================================================
  // GET /:novelId/sandbox/character/:characterId/anchor
  // ========================================================================

  async getCharacterAnchor(
    novelId: string,
    characterId: string,
    userId: string,
  ): Promise<CharacterAnchorDto> {
    await this.checkNovel(novelId, userId);

    const character = await this.characterRepo.findOneBy({ id: characterId, novelId, userId });
    if (!character) throw new NotFoundException('Character not found');

    // voice_anchors are stored as JSON in voiceStyle field, or derived from personality/background
    let anchorData: { mental_state?: string; verbal_tic?: string; idle_behavior?: string } = {};

    try {
      if (character.voiceStyle) {
        anchorData = JSON.parse(character.voiceStyle);
      }
    } catch {
      // voiceStyle is plain text, treat as verbal_tic
      anchorData = { verbal_tic: character.voiceStyle };
    }

    return {
      character_id: character.id,
      character_name: character.name,
      mental_state: anchorData.mental_state || this.inferMentalState(character),
      verbal_tic: anchorData.verbal_tic || this.inferVerbalTic(character),
      idle_behavior: anchorData.idle_behavior || this.inferIdleBehavior(character),
    };
  }

  // ========================================================================
  // PATCH /:novelId/sandbox/character/:characterId/anchor
  // ========================================================================

  async saveCharacterAnchor(
    novelId: string,
    characterId: string,
    userId: string,
    dto: SaveCharacterAnchorDto,
  ): Promise<CharacterAnchorDto> {
    await this.checkNovel(novelId, userId);

    const character = await this.characterRepo.findOneBy({ id: characterId, novelId, userId });
    if (!character) throw new NotFoundException('Character not found');

    // Load existing anchor data from voiceStyle
    let anchorData: Record<string, string> = {};
    try {
      if (character.voiceStyle) {
        anchorData = JSON.parse(character.voiceStyle);
      }
    } catch {
      anchorData = { verbal_tic: character.voiceStyle || '' };
    }

    // Merge new values
    if (dto.mental_state !== undefined) anchorData.mental_state = dto.mental_state;
    if (dto.verbal_tic !== undefined) anchorData.verbal_tic = dto.verbal_tic;
    if (dto.idle_behavior !== undefined) anchorData.idle_behavior = dto.idle_behavior;

    // Save back as JSON in voiceStyle
    character.voiceStyle = JSON.stringify(anchorData);
    await this.characterRepo.save(character);

    return {
      character_id: character.id,
      character_name: character.name,
      mental_state: anchorData.mental_state || this.inferMentalState(character),
      verbal_tic: anchorData.verbal_tic || this.inferVerbalTic(character),
      idle_behavior: anchorData.idle_behavior || this.inferIdleBehavior(character),
    };
  }

  // ========================================================================
  // POST /:novelId/sandbox/generate-dialogue
  // ========================================================================

  async generateDialogue(
    novelId: string,
    userId: string,
    dto: GenerateDialogueRequestDto,
  ): Promise<GenerateDialogueResponseDto> {
    await this.checkNovel(novelId, userId);

    // Load character
    const character = await this.characterRepo.findOneBy({ id: dto.character_id, novelId, userId });
    if (!character) throw new NotFoundException('Character not found');

    // Load character anchor data
    let anchorData: Record<string, string> = {};
    try {
      if (character.voiceStyle) {
        anchorData = JSON.parse(character.voiceStyle);
      }
    } catch {
      anchorData = { verbal_tic: character.voiceStyle || '' };
    }

    const mentalState = dto.mental_state || anchorData.mental_state || this.inferMentalState(character);
    const verbalTic = dto.verbal_tic || anchorData.verbal_tic || this.inferVerbalTic(character);
    const idleBehavior = dto.idle_behavior || anchorData.idle_behavior || this.inferIdleBehavior(character);

    // Load character relationships
    const relations = await this.relationRepo.find({
      where: { characterId: character.id, userId },
    });

    const relationText = relations.length > 0
      ? relations.map(r => `- 与${r.targetName}的关系：${r.relationType}（${r.description || '无详细描述'}，亲密度${r.intimacy}）`).join('\n')
      : '暂无已知关系';

    // Load historical dialogues (last 4 entries from whitelist)
    const historyDialogues = await this.getDialogueWhitelist(novelId, userId, undefined, character.name);
    const last4Dialogues = historyDialogues.slice(-4);
    const dialogueHistory = last4Dialogues.length > 0
      ? last4Dialogues.map(d => `[第${d.chapter}章] ${d.speaker}：${d.content}`).join('\n')
      : '暂无历史对话记录';

    // Build CPMS-style prompt
    const systemPrompt = `你是一位专业的文学对话创作助手，采用CPMS（角色-心理-记忆-场景）方法为小说角色生成对话。

## 角色信息
- 姓名：${character.name}
- 角色定位：${character.role || '未设定'}
- 性格：${character.personality || '未设定'}
- 背景：${character.background || '未设定'}
- 动机：${character.motivation || '未设定'}
- 心理状态：${mentalState}
- 语言习惯：${verbalTic}
- 惯常小动作：${idleBehavior}

## 人际关系
${relationText}

## 历史对话
${dialogueHistory}

## 对话要求
1. 严格贴合角色的性格、语言习惯和心理状态
2. 对话自然流畅，符合口语表达
3. 适当体现角色的口头禅和惯用表达
4. 保持与角色背景和动机的一致性
5. 仅输出对话内容，不要包含角色名前缀、引号或Markdown格式`;

    const userPrompt = `场景：${dto.scene_prompt}

请为角色"${character.name}"生成符合上述场景的对话内容。
仅输出对话文本，不要包含角色名、"说"、"道"等引导词，也不要添加任何引号或Markdown标记。`;

    try {
      const response = await fetchWithTimeout(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt,
          userPrompt,
          temperature: 0.85,
          maxTokens: 240,
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        this.logger.error(`LLM engine error: ${response.status} - ${errorText}`);
        throw new BadRequestException(`LLM engine responded with ${response.status}`);
      }

      const data = await response.json();
      let dialogue = (data.text || data.output || '').trim();

      // Clean the response:
      // 1. Remove markdown formatting
      dialogue = dialogue
        .replace(/```[^]*?```/g, '')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/\*([^*]+)\*/g, '$1')
        .replace(/__([^_]+)__/g, '$1')
        .replace(/_([^_]+)_/g, '$1')
        .replace(/#{1,6}\s.*/g, '');

      // 2. Remove character name prefix patterns like "角色名：" or "角色名说："
      dialogue = dialogue
        .replace(new RegExp(`^${escapeRegex(character.name)}[:：]\\s*`, 'i'), '')
        .replace(new RegExp(`^${escapeRegex(character.name)}说[:：]?\\s*`, 'i'), '')
        .replace(new RegExp(`^${escapeRegex(character.name)}道[:：]?\\s*`, 'i'), '');

      // 3. Remove wrapping quotes
      dialogue = dialogue
        .replace(/^[「「"']/, '')
        .replace(/[」」"']$/, '')
        .replace(/^["""']/, '')
        .replace(/["""']$/, '');

      // 4. Trim whitespace and empty lines
      dialogue = dialogue.replace(/^\s*\n/g, '').trim();

      if (!dialogue) {
        dialogue = '（角色沉默不语）';
      }

      return {
        dialogue,
        character_name: character.name,
      };
    } catch (err: any) {
      this.logger.error(`Dialogue generation failed: ${err.message}`);

      // Fallback: return a simple generated dialogue
      return {
        dialogue: `（${character.name}沉思片刻）在这个场景中，${character.name}的话语自然流露...`,
        character_name: character.name,
      };
    }
  }

  // ========================================================================
  // Helper: infer character attributes from existing data
  // ========================================================================

  private inferMentalState(character: Character): string {
    const parts: string[] = [];
    if (character.personality) parts.push(`性格特征：${character.personality.slice(0, 100)}`);
    if (character.motivation) parts.push(`当前动机：${character.motivation.slice(0, 100)}`);
    return parts.length > 0 ? parts.join('；') : '未设定心理状态';
  }

  private inferVerbalTic(character: Character): string {
    if (character.voiceStyle) return character.voiceStyle;
    if (character.personality) {
      const personality = character.personality;
      if (/沉[默稳]|寡言|少语|内向/.test(personality)) return '说话简洁，偶尔停顿思考';
      if (/活泼|开朗|外向|热情/.test(personality)) return '语速较快，常用语气词';
      if (/冷静|理智|严肃/.test(personality)) return '措辞严谨，逻辑清晰';
      if (/傲慢|自负|高傲/.test(personality)) return '说话带有优越感，习惯用反问';
    }
    return '未设定语言习惯';
  }

  private inferIdleBehavior(character: Character): string {
    if (character.personality) {
      const personality = character.personality;
      if (/紧张|焦虑|不安/.test(personality)) return '下意识摩挲手指或衣角';
      if (/冷静|沉着/.test(personality)) return '双手交叉置于身前，姿态沉稳';
      if (/活泼|好动/.test(personality)) return '喜欢比划手势，身体微微晃动';
      if (/傲慢|自信/.test(personality)) return '习惯性整理袖口或衣领';
      if (/温柔|体贴/.test(personality)) return '说话时会微微侧头，目光柔和';
    }
    return '未设定惯常行为';
  }
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

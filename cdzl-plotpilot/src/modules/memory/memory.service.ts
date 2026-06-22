import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Novel } from '../novels/entities/novel.entity';
import { Memory } from './entities/memory.entity';
import { MemoryAtom } from './entities/memory-atom.entity';
import { CharacterProjection } from './entities/character-projection.entity';
import { ContextCompilation } from './entities/context-compilation.entity';
import {
  RememberDto,
} from './dto/memory.dto';

function fetchWithTimeout(url: string, options: RequestInit, timeoutMs = 30000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
}

@Injectable()
export class MemoryService {
  private readonly logger = new Logger(MemoryService.name);

  constructor(
    @InjectRepository(Memory) private memoryRepo: Repository<Memory>,
    @InjectRepository(MemoryAtom) private atomRepo: Repository<MemoryAtom>,
    @InjectRepository(CharacterProjection) private projectionRepo: Repository<CharacterProjection>,
    @InjectRepository(ContextCompilation) private contextCompilationRepo: Repository<ContextCompilation>,
    @InjectRepository(Novel) private novelRepo: Repository<Novel>,
  ) {}

  private async checkNovel(novelId: string) {
    const novel = await this.novelRepo.findOneBy({ id: novelId });
    if (!novel) throw new NotFoundException('Novel not found');
    return novel;
  }

  // ---- Memory Atoms ----

  async remember(dto: RememberDto) {
    await this.checkNovel(dto.novelId);
    const atom = this.atomRepo.create({
      novelId: dto.novelId,
      entityId: dto.entityId,
      entityType: dto.entityType,
      chapterNumber: dto.chapterNumber,
      content: dto.content,
      kind: dto.kind,
      importance: dto.importance || 5,
    });
    return this.atomRepo.save(atom);
  }

  async getAtoms(
    novelId: string,
    entityId?: string,
    chapterNumber?: number,
    kind?: string,
  ) {
    await this.checkNovel(novelId);
    const where: any = { novelId };
    if (entityId) where.entityId = entityId;
    if (chapterNumber) where.chapterNumber = chapterNumber;
    if (kind) where.kind = kind;

    return this.atomRepo.find({
      where,
      order: { importance: 'DESC', createdAt: 'DESC' },
    });
  }

  // ---- Character Projection ----

  async getProjection(novelId: string, characterId: string, chapterNumber: number) {
    await this.checkNovel(novelId);

    // Try to find existing projection
    let projection = await this.projectionRepo.findOne({
      where: { novelId, characterId, chapterNumber },
    });
    if (projection) return projection;

    // Build projection from atoms using engine
    const atoms = await this.atomRepo.find({
      where: { novelId, entityId: characterId },
      order: { chapterNumber: 'ASC' },
    });

    const atomsJson = JSON.stringify(atoms.map(a => ({
      entity_id: a.entityId,
      entity_type: a.entityType,
      chapter: a.chapterNumber,
      content: a.content,
      kind: a.kind,
      importance: a.importance,
    })));

    try {
      const resp = await fetchWithTimeout('http://127.0.0.1:18006/api/v1/engine/memory/build-projection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          novel_id: novelId,
          character_id: characterId,
          chapter_number: chapterNumber,
          atoms_json: atomsJson,
        }),
      });
      const data = await resp.json();

      projection = this.projectionRepo.create({
        novelId,
        characterId,
        chapterNumber,
        publicFace: data.public_face || '',
        coreBelief: data.core_belief || '',
        taboos: data.taboos || [],
        traumas: data.traumas || [],
        drives: data.drives || [],
        voiceFingerprint: data.voice_fingerprint || '',
        activeWounds: data.active_wounds || [],
        narrativeDebts: data.narrative_debts || [],
      });
      return this.projectionRepo.save(projection);
    } catch (err: any) {
      this.logger.warn(`Engine projection build failed: ${err.message}`);
      // Return a minimal projection
      projection = this.projectionRepo.create({
        novelId,
        characterId,
        chapterNumber,
        publicFace: `Character ${characterId} at chapter ${chapterNumber}`,
        coreBelief: '',
        taboos: [],
        traumas: [],
        drives: [],
        voiceFingerprint: '',
        activeWounds: [],
        narrativeDebts: [],
      });
      return this.projectionRepo.save(projection);
    }
  }

  // ---- Context Compilation ----

  async compileContext(novelId: string, chapterNumber: number, characterIds: string[]) {
    await this.checkNovel(novelId);

    // Build T0: immutable facts from atoms of kind 'fact' with importance >= 7
    const t0Atoms = await this.atomRepo.find({
      where: { novelId, kind: 'fact' },
      order: { importance: 'DESC' },
    });
    const t0Lock: Record<string, any> = {};
    for (const atom of t0Atoms) {
      if (atom.importance >= 7) {
        t0Lock[atom.entityId] = t0Lock[atom.entityId] || [];
        t0Lock[atom.entityId].push({
          content: atom.content,
          chapter: atom.chapterNumber,
          importance: atom.importance,
        });
      }
    }

    // Build T1: current state (atoms from the last 3 chapters)
    const t1Atoms = await this.atomRepo.find({
      where: { novelId },
      order: { chapterNumber: 'DESC' },
    });
    const recentAtoms = t1Atoms.filter(a => a.chapterNumber >= chapterNumber - 3 && a.chapterNumber <= chapterNumber);
    const t1Context: Record<string, any> = {};
    for (const atom of recentAtoms) {
      t1Context[atom.entityId] = t1Context[atom.entityId] || [];
      t1Context[atom.entityId].push({
        content: atom.content,
        kind: atom.kind,
        chapter: atom.chapterNumber,
        importance: atom.importance,
      });
    }

    // T2/T3: call engine for LLM-assisted compilation
    try {
      const resp = await fetchWithTimeout('http://127.0.0.1:18006/api/v1/engine/memory/compile-context', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          novel_id: novelId,
          chapter_number: chapterNumber,
          character_ids: characterIds,
          t0_data: JSON.stringify(t0Lock),
          t1_data: JSON.stringify(t1Context),
        }),
      });
      const data = await resp.json();

      // Save compilation
      const compilation = this.contextCompilationRepo.create({
        novelId,
        chapterNumber,
        t0Lock: data.t0_lock || t0Lock,
        t1Context: data.t1_context || t1Context,
        t2Context: data.t2_context || {},
        t3Context: data.t3_context || {},
      });
      const saved = await this.contextCompilationRepo.save(compilation);
      return saved;
    } catch (err: any) {
      this.logger.warn(`Engine context compilation failed: ${err.message}`);

      // Fallback: save with T0/T1 only
      const compilation = this.contextCompilationRepo.create({
        novelId,
        chapterNumber,
        t0Lock,
        t1Context,
        t2Context: { note: 'LLM compilation unavailable' },
        t3Context: { note: 'LLM compilation unavailable' },
      });
      return this.contextCompilationRepo.save(compilation);
    }
  }

  async getCompilation(novelId: string, chapterNumber: number) {
    await this.checkNovel(novelId);
    return this.contextCompilationRepo.findOne({
      where: { novelId, chapterNumber },
    });
  }

  // ---- Legacy Import ----

  async importLegacy(novelId: string) {
    await this.checkNovel(novelId);

    // Import legacy Memory records as MemoryAtoms
    const legacyMemories = await this.memoryRepo.find({
      where: { novelId },
      order: { createdAt: 'ASC' },
    });

    let importedCount = 0;
    for (const mem of legacyMemories) {
      // Check if already imported
      const existing = await this.atomRepo.findOne({
        where: {
          novelId,
          entityId: mem.id,
          chapterNumber: mem.sourceChapterId ? 1 : 1, // Legacy might not have chapter info
        },
      });
      if (existing) continue;

      const atom = this.atomRepo.create({
        novelId,
        entityId: mem.id,
        entityType: 'legacy_memory',
        chapterNumber: 1, // Default chapter for legacy imports
        content: `${mem.title}\n${mem.content}`,
        kind: mapMemoryTypeToKind(mem.memoryType),
        importance: mem.importance || 5,
      });
      await this.atomRepo.save(atom);
      importedCount++;
    }

    return {
      novelId,
      legacyRecords: legacyMemories.length,
      importedAtoms: importedCount,
    };
  }

  // ---- Atom Stats ----

  async getAtomStats(novelId: string) {
    await this.checkNovel(novelId);

    const atoms = await this.atomRepo.find({ where: { novelId } });

    const byKind: Record<string, number> = {};
    const byEntityType: Record<string, number> = {};
    const byChapter: Record<string, number> = {};

    for (const atom of atoms) {
      byKind[atom.kind] = (byKind[atom.kind] || 0) + 1;
      byEntityType[atom.entityType] = (byEntityType[atom.entityType] || 0) + 1;
      const ch = String(atom.chapterNumber);
      byChapter[ch] = (byChapter[ch] || 0) + 1;
    }

    return {
      novelId,
      totalAtoms: atoms.length,
      byKind,
      byEntityType,
      byChapter,
      avgImportance: atoms.length > 0
        ? atoms.reduce((sum, a) => sum + a.importance, 0) / atoms.length
        : 0,
    };
  }
}

function mapMemoryTypeToKind(memoryType: string): string {
  const mapping: Record<string, string> = {
    event: 'fact',
    character: 'fact',
    location: 'fact',
    prop: 'fact',
    emotion: 'emotion',
    decision: 'decision',
    trauma: 'trauma',
    relationship: 'fact',
    plot: 'fact',
    theme: 'fact',
  };
  return mapping[memoryType] || 'fact';
}

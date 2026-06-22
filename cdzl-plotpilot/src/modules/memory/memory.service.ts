import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, MoreThanOrEqual } from 'typeorm';
import { Memory } from './entities/memory.entity';
import { Novel } from '../novels/entities/novel.entity';
import { CreateMemoryDto, UpdateMemoryDto, SearchMemoryDto, RecallMemoryDto } from './dto/create-memory.dto';

@Injectable()
export class MemoryService {
  constructor(
    @InjectRepository(Memory) private memoryRepo: Repository<Memory>,
    @InjectRepository(Novel) private novelRepo: Repository<Novel>,
  ) {}

  private async checkNovel(novelId: string) {
    const novel = await this.novelRepo.findOneBy({ id: novelId });
    if (!novel) throw new NotFoundException('Novel not found');
    return novel;
  }

  private async findOneOrFail(id: string) {
    const entity = await this.memoryRepo.findOne({
      where: { id },
      relations: ['sourceChapter'],
    });
    if (!entity) throw new NotFoundException('Memory not found');
    return entity;
  }

  // ---- CRUD ----

  async findAll(novelId: string, filters?: { memoryType?: string; minImportance?: number }) {
    const where: any = { novelId };
    if (filters?.memoryType) where.memoryType = filters.memoryType;
    if (filters?.minImportance !== undefined) where.importance = MoreThanOrEqual(filters.minImportance);
    return this.memoryRepo.find({
      where,
      relations: ['sourceChapter'],
      order: { importance: 'DESC', createdAt: 'DESC' },
    });
  }

  async findOne(id: string) {
    return this.findOneOrFail(id);
  }

  async create(dto: CreateMemoryDto) {
    await this.checkNovel(dto.novelId);
    const entity = this.memoryRepo.create(dto);
    return this.memoryRepo.save(entity);
  }

  async update(id: string, dto: UpdateMemoryDto) {
    const entity = await this.findOneOrFail(id);
    Object.assign(entity, dto);
    return this.memoryRepo.save(entity);
  }

  async remove(id: string) {
    const entity = await this.findOneOrFail(id);
    return this.memoryRepo.remove(entity);
  }

  // ---- Semantic Search ----

  async search(dto: SearchMemoryDto) {
    await this.checkNovel(dto.novelId);
    const topK = dto.topK || 5;

    try {
      // Try vector search via engine
      const response = await fetch('http://127.0.0.1:18006/api/v1/engine/vector/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: dto.query,
          topK,
          sourceType: 'memory',
          novelId: dto.novelId,
        }),
      });

      const data = await response.json();
      const resultIds = (data.results || []).map((r: any) => r.id);

      if (resultIds.length > 0) {
        const memories = await this.memoryRepo.findByIds(resultIds);
        // Maintain search order
        const memoryMap = new Map(memories.map((m) => [m.id, m]));
        const ordered = resultIds.map((id: string) => memoryMap.get(id)).filter(Boolean);
        return ordered;
      }
    } catch {
      // Fallback to text-based search
    }

    // Text-based fallback
    return this.memoryRepo
      .createQueryBuilder('m')
      .where('m.novelId = :novelId', { novelId: dto.novelId })
      .andWhere('(m.title ILIKE :query OR m.content ILIKE :query)', { query: `%${dto.query}%` })
      .orderBy('m.importance', 'DESC')
      .addOrderBy('m.created_at', 'DESC')
      .take(topK)
      .getMany();
  }

  // ---- Context Recall ----

  async recall(dto: RecallMemoryDto) {
    await this.checkNovel(dto.novelId);
    const topK = dto.topK || 10;
    const minImportance = dto.minImportance || 0;

    // Get high-importance + recently created memories, plus semantic matches
    const where: any = {
      novelId: dto.novelId,
      importance: MoreThanOrEqual(minImportance),
    };

    const importantMemories = await this.memoryRepo.find({
      where,
      order: { importance: 'DESC', createdAt: 'DESC' },
      take: topK * 2,
    });

    // Try semantic search to augment
    let semanticIds: string[] = [];
    try {
      const response = await fetch('http://127.0.0.1:18006/api/v1/engine/vector/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: dto.context,
          topK,
          sourceType: 'memory',
          novelId: dto.novelId,
        }),
      });
      const data = await response.json();
      semanticIds = (data.results || []).map((r: any) => r.id);
    } catch {
      // Silent fallback
    }

    // Merge and deduplicate
    const merged = new Map<string, Memory>();
    importantMemories.forEach((m) => merged.set(m.id, m));

    if (semanticIds.length > 0) {
      const semanticMemories = await this.memoryRepo.findByIds(semanticIds);
      semanticMemories.forEach((m) => merged.set(m.id, m));
    }

    // Update recall stats
    const recallIds = Array.from(merged.values())
      .sort((a, b) => b.importance - a.importance)
      .slice(0, topK)
      .map((m) => m.id);

    await this.memoryRepo.update(recallIds, {
      isRecalled: true,
      recallCount: () => 'recall_count + 1',
      lastRecalledAt: new Date(),
    } as any);

    return {
      memories: Array.from(merged.values())
        .filter((m) => recallIds.includes(m.id))
        .sort((a, b) => b.importance - a.importance),
      totalRecalled: recallIds.length,
    };
  }

  // ---- Embedding ----

  async embedMemory(id: string) {
    const memory = await this.findOneOrFail(id);

    try {
      const response = await fetch('http://127.0.0.1:18006/api/v1/engine/vector/embed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: `${memory.title}\n\n${memory.content}`,
          model: 'BAAI/bge-small-zh-v1.5',
          sourceType: 'memory',
          sourceId: memory.id,
          novelId: memory.novelId,
        }),
      });
      const data = await response.json();
      memory.embeddingId = data.vector_id || 'v_' + Date.now();
      await this.memoryRepo.save(memory);
      return { embeddingId: memory.embeddingId, status: 'embedded' };
    } catch (err: any) {
      return { status: 'failed', error: err.message };
    }
  }

  // ---- Important Memories ----

  async getImportant(novelId: string, threshold?: number) {
    await this.checkNovel(novelId);
    const minImportance = threshold || 7;
    return this.memoryRepo.find({
      where: { novelId, importance: MoreThanOrEqual(minImportance) },
      relations: ['sourceChapter'],
      order: { importance: 'DESC', createdAt: 'DESC' },
    });
  }
}

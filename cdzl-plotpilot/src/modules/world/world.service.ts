import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { WorldSetting } from './entities/world-setting.entity';
import { KnowledgeGraph } from './entities/knowledge-graph.entity';
import { Chronicle } from './entities/chronicle.entity';
import { CharacterCast } from './entities/character-cast.entity';

const ENGINE_URL = 'http://127.0.0.1:18006/api/v1/engine/world';

@Injectable()
export class WorldService {
  private readonly logger = new Logger(WorldService.name);

  constructor(
    @InjectRepository(WorldSetting) private settingRepo: Repository<WorldSetting>,
    @InjectRepository(KnowledgeGraph) private kgRepo: Repository<KnowledgeGraph>,
    @InjectRepository(Chronicle) private chronicleRepo: Repository<Chronicle>,
    @InjectRepository(CharacterCast) private castRepo: Repository<CharacterCast>,
  ) {}

  async getSettings(novelId: string, category?: string) {
    const where: any = { novelId };
    if (category) where.category = category;
    return this.settingRepo.find({ where });
  }

  async upsertSetting(novelId: string, data: any) {
    const existing = await this.settingRepo.findOne({ where: { novelId, category: data.category, name: data.name } });
    if (existing) {
      Object.assign(existing, data);
      return this.settingRepo.save(existing);
    }
    return this.settingRepo.save(this.settingRepo.create({ novelId, ...data }));
  }

  async getKnowledgeGraph(novelId: string) {
    return this.kgRepo.find({ where: { novelId } });
  }

  async queryGraph(novelId: string, entityId: string) {
    return this.kgRepo.findOne({ where: { novelId, entityId } });
  }

  async addRelation(novelId: string, data: any) {
    let kg = await this.kgRepo.findOne({ where: { novelId, entityId: data.entityId } });
    if (kg) {
      kg.relations = [...(kg.relations || []), { targetId: data.targetId, targetType: data.targetType, relation: data.relation }];
    } else {
      kg = this.kgRepo.create({ novelId, entityId: data.entityId, entityType: data.entityType, entityName: data.entityName, relations: [{ targetId: data.targetId, targetType: data.targetType, relation: data.relation }] });
    }
    return this.kgRepo.save(kg);
  }

  async getChronicles(novelId: string, chapterNumber?: number) {
    const where: any = { novelId };
    if (chapterNumber) where.chapterNumber = chapterNumber;
    return this.chronicleRepo.find({ where, order: { chapterNumber: 'ASC' } });
  }

  async addChronicleEntry(novelId: string, data: any) {
    return this.chronicleRepo.save(this.chronicleRepo.create({ novelId, ...data }));
  }

  async getCast(novelId: string) {
    return this.castRepo.find({ where: { novelId } });
  }

  async upsertCastMember(novelId: string, data: any) {
    const existing = await this.castRepo.findOne({ where: { novelId, characterId: data.characterId } });
    if (existing) {
      Object.assign(existing, data);
      return this.castRepo.save(existing);
    }
    return this.castRepo.save(this.castRepo.create({ novelId, ...data }));
  }

  async getCastStats(novelId: string) {
    const cast = await this.castRepo.find({ where: { novelId } });
    const stats: Record<string, number> = {};
    for (const m of cast) stats[m.role] = (stats[m.role] || 0) + 1;
    return { total: cast.length, byRole: stats };
  }
}

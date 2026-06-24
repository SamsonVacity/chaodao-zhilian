import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { WorldSetting } from '../bible/entities/world-setting.entity';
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

  async getSettings(userId: string, novelId: string, category?: string) {
    const where: any = { userId, novelId };
    if (category) where.category = category;
    return this.settingRepo.find({ where });
  }

  async upsertSetting(userId: string, novelId: string, data: any) {
    const existing = await this.settingRepo.findOne({ where: { userId, novelId, category: data.category, name: data.name } });
    if (existing) {
      Object.assign(existing, data);
      return this.settingRepo.save(existing);
    }
    return this.settingRepo.save(this.settingRepo.create({ userId, novelId, ...data }));
  }

  async getKnowledgeGraph(userId: string, novelId: string) {
    return this.kgRepo.find({ where: { userId, novelId } });
  }

  async queryGraph(userId: string, novelId: string, entityId: string) {
    return this.kgRepo.findOne({ where: { userId, novelId, entityId } });
  }

  async addRelation(userId: string, novelId: string, data: any) {
    let kg = await this.kgRepo.findOne({ where: { userId, novelId, entityId: data.entityId } });
    if (kg) {
      kg.relations = [...(kg.relations || []), { targetId: data.targetId, targetType: data.targetType, relation: data.relation }];
    } else {
      kg = this.kgRepo.create({ userId, novelId, entityId: data.entityId, entityType: data.entityType, entityName: data.entityName, relations: [{ targetId: data.targetId, targetType: data.targetType, relation: data.relation }] });
    }
    return this.kgRepo.save(kg);
  }

  async getChronicles(userId: string, novelId: string, chapterNumber?: number) {
    const where: any = { userId, novelId };
    if (chapterNumber) where.chapterNumber = chapterNumber;
    return this.chronicleRepo.find({ where, order: { chapterNumber: 'ASC' } });
  }

  async addChronicleEntry(userId: string, novelId: string, data: any) {
    return this.chronicleRepo.save(this.chronicleRepo.create({ userId, novelId, ...data }));
  }

  async getCast(userId: string, novelId: string) {
    return this.castRepo.find({ where: { userId, novelId } });
  }

  async upsertCastMember(userId: string, novelId: string, data: any) {
    const existing = await this.castRepo.findOne({ where: { userId, novelId, characterId: data.characterId } });
    if (existing) {
      Object.assign(existing, data);
      return this.castRepo.save(existing);
    }
    return this.castRepo.save(this.castRepo.create({ userId, novelId, ...data }));
  }

  async getCastStats(userId: string, novelId: string) {
    const cast = await this.castRepo.find({ where: { userId, novelId } });
    const stats: Record<string, number> = {};
    for (const m of cast) stats[m.role] = (stats[m.role] || 0) + 1;
    return { total: cast.length, byRole: stats };
  }
}

import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfluencePoint } from './entities/confluence-point.entity';
import { Novel } from '../novels/entities/novel.entity';
import { CreateConfluenceDto } from './dto/create-confluence.dto';
import { UpdateConfluenceDto } from './dto/update-confluence.dto';
import { ResolveConfluenceDto } from './dto/resolve-confluence.dto';

@Injectable()
export class ConfluenceService {
  constructor(
    @InjectRepository(ConfluencePoint)
    private readonly confluenceRepo: Repository<ConfluencePoint>,
    @InjectRepository(Novel)
    private readonly novelRepo: Repository<Novel>,
  ) {}

  private async checkNovel(novelId: string, userId: string) {
    const novel = await this.novelRepo.findOneBy({ id: novelId, userId });
    if (!novel) throw new NotFoundException('Novel not found');
    return novel;
  }

  async findAll(novelId: string, userId: string) {
    await this.checkNovel(novelId, userId);
    return this.confluenceRepo.find({
      where: { novelId, userId },
      order: { targetChapter: 'ASC', createdAt: 'DESC' },
    });
  }

  async findOne(id: string, userId: string) {
    const entity = await this.confluenceRepo.findOneBy({ id, userId });
    if (!entity) throw new NotFoundException('Confluence point not found');
    return entity;
  }

  async create(userId: string, dto: CreateConfluenceDto) {
    await this.checkNovel(dto.novelId, userId);
    const entity = this.confluenceRepo.create({ ...dto, userId });
    return this.confluenceRepo.save(entity);
  }

  async update(id: string, userId: string, dto: UpdateConfluenceDto) {
    const entity = await this.findOne(id, userId);
    Object.assign(entity, dto);
    return this.confluenceRepo.save(entity);
  }

  async remove(id: string, userId: string) {
    const entity = await this.findOne(id, userId);
    return this.confluenceRepo.remove(entity);
  }

  async resolve(id: string, userId: string, dto: ResolveConfluenceDto) {
    const entity = await this.findOne(id, userId);
    entity.status = 'resolved';
    entity.actualChapter = dto.actualChapter;
    entity.resolutionNotes = dto.resolutionNotes ?? entity.resolutionNotes;
    return this.confluenceRepo.save(entity);
  }
}

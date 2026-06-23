import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ChapterElement } from './entities/chapter-element.entity';
import { Novel } from '../novels/entities/novel.entity';
import { CreateChapterElementDto } from './dto/create-chapter-element.dto';
import { UpdateChapterElementDto } from './dto/update-chapter-element.dto';

@Injectable()
export class ChapterElementService {
  constructor(
    @InjectRepository(ChapterElement)
    private readonly elementRepo: Repository<ChapterElement>,
    @InjectRepository(Novel)
    private readonly novelRepo: Repository<Novel>,
  ) {}

  private async checkNovel(novelId: string, userId: string) {
    const novel = await this.novelRepo.findOneBy({ id: novelId, userId });
    if (!novel) throw new NotFoundException('Novel not found');
    return novel;
  }

  /** List all elements for a chapter, optionally filtered by element_type */
  async findAll(
    userId: string,
    novelId: string,
    chapterNumber: number,
    elementType?: string,
  ): Promise<ChapterElement[]> {
    await this.checkNovel(novelId, userId);

    const where: any = { novelId, chapterNumber, userId };
    if (elementType) {
      where.elementType = elementType;
    }

    return this.elementRepo.find({
      where,
      order: { createdAt: 'DESC' },
    });
  }

  async findOne(userId: string, novelId: string, chapterNumber: number, elementId: string): Promise<ChapterElement> {
    await this.checkNovel(novelId, userId);

    const entity = await this.elementRepo.findOne({
      where: { id: elementId, novelId, chapterNumber, userId },
    });

    if (!entity) {
      throw new NotFoundException('Chapter element not found');
    }

    return entity;
  }

  async create(userId: string, dto: CreateChapterElementDto): Promise<ChapterElement> {
    await this.checkNovel(dto.novelId, userId);

    const entity = this.elementRepo.create({ ...dto, userId });
    return this.elementRepo.save(entity);
  }

  async update(
    userId: string,
    novelId: string,
    chapterNumber: number,
    elementId: string,
    dto: UpdateChapterElementDto,
  ): Promise<ChapterElement> {
    const entity = await this.findOne(userId, novelId, chapterNumber, elementId);
    Object.assign(entity, dto);
    return this.elementRepo.save(entity);
  }

  async remove(userId: string, novelId: string, chapterNumber: number, elementId: string): Promise<void> {
    const entity = await this.findOne(userId, novelId, chapterNumber, elementId);
    await this.elementRepo.remove(entity);
  }
}

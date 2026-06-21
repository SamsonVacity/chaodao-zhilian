import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Chapter } from './entities/chapter.entity';
import { Novel } from '../novels/entities/novel.entity';
import { CreateChapterDto } from './dto/create-chapter.dto';
import { UpdateChapterDto } from './dto/update-chapter.dto';

@Injectable()
export class ChaptersService {
  constructor(
    @InjectRepository(Chapter)
    private readonly chapterRepository: Repository<Chapter>,
    @InjectRepository(Novel)
    private readonly novelRepository: Repository<Novel>,
  ) {}

  private async validateNovelOwnership(
    novelId: string,
    userId: string,
  ): Promise<Novel> {
    const novel = await this.novelRepository.findOne({
      where: { id: novelId, userId },
    });

    if (!novel) {
      throw new NotFoundException(
        `Novel with id ${novelId} not found`,
      );
    }

    return novel;
  }

  async findByNovel(novelId: string, userId: string): Promise<Chapter[]> {
    await this.validateNovelOwnership(novelId, userId);

    return this.chapterRepository.find({
      where: { novelId },
      order: { number: 'ASC' },
    });
  }

  async findOneByNovel(
    novelId: string,
    id: string,
    userId: string,
  ): Promise<Chapter> {
    await this.validateNovelOwnership(novelId, userId);

    const chapter = await this.chapterRepository.findOne({
      where: { id, novelId },
    });

    if (!chapter) {
      throw new NotFoundException(`Chapter with id ${id} not found`);
    }

    return chapter;
  }

  async create(
    novelId: string,
    dto: CreateChapterDto,
    userId: string,
  ): Promise<Chapter> {
    await this.validateNovelOwnership(novelId, userId);

    const chapter = this.chapterRepository.create({
      ...dto,
      novelId,
    });

    return this.chapterRepository.save(chapter);
  }

  async update(
    novelId: string,
    id: string,
    dto: UpdateChapterDto,
    userId: string,
  ): Promise<Chapter> {
    const chapter = await this.findOneByNovel(novelId, id, userId);

    Object.assign(chapter, dto);
    return this.chapterRepository.save(chapter);
  }

  async remove(
    novelId: string,
    id: string,
    userId: string,
  ): Promise<void> {
    const chapter = await this.findOneByNovel(novelId, id, userId);

    await this.chapterRepository.remove(chapter);
  }
}

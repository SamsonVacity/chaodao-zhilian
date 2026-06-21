import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Novel } from './entities/novel.entity';
import { CreateNovelDto } from './dto/create-novel.dto';
import { UpdateNovelDto } from './dto/update-novel.dto';

@Injectable()
export class NovelsService {
  constructor(
    @InjectRepository(Novel)
    private readonly novelRepository: Repository<Novel>,
  ) {}

  async findAllByUser(userId: string): Promise<Novel[]> {
    return this.novelRepository.find({
      where: { userId },
      order: { updatedAt: 'DESC' },
    });
  }

  async findOneByUser(id: string, userId: string): Promise<Novel> {
    const novel = await this.novelRepository.findOne({
      where: { id, userId },
    });

    if (!novel) {
      throw new NotFoundException(`Novel with id ${id} not found`);
    }

    return novel;
  }

  async create(dto: CreateNovelDto, userId: string): Promise<Novel> {
    const novel = this.novelRepository.create({
      ...dto,
      userId,
    });

    return this.novelRepository.save(novel);
  }

  async updateByUser(
    id: string,
    dto: UpdateNovelDto,
    userId: string,
  ): Promise<Novel> {
    const novel = await this.findOneByUser(id, userId);

    Object.assign(novel, dto);
    return this.novelRepository.save(novel);
  }

  async removeByUser(id: string, userId: string): Promise<void> {
    const novel = await this.findOneByUser(id, userId);

    await this.novelRepository.remove(novel);
  }
}

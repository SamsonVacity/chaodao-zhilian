import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Announcement } from './announcement.entity';
import { CreateAnnouncementDto } from './dto/announcement.dto';

@Injectable()
export class AnnouncementService {
  private readonly logger = new Logger(AnnouncementService.name);

  constructor(
    @InjectRepository(Announcement)
    private readonly repo: Repository<Announcement>,
  ) {}

  async findAll(params?: { page?: number; pageSize?: number; isPublished?: boolean }) {
    const page = params?.page || 1;
    const pageSize = Math.min(params?.pageSize || 20, 100);
    const qb = this.repo.createQueryBuilder('a');
    if (params?.isPublished !== undefined) {
      qb.andWhere('a.isPublished = :isPublished', { isPublished: params.isPublished });
    }
    qb.orderBy('a.isPinned', 'DESC').addOrderBy('a.id', 'DESC');
    qb.skip((page - 1) * pageSize).take(pageSize);
    const [data, total] = await qb.getManyAndCount();
    return { data, total, page, pageSize };
  }

  async findPublished() {
    return this.repo.find({
      where: { isPublished: true },
      order: { isPinned: 'DESC', id: 'DESC' },
      take: 20,
    });
  }

  async findOne(id: number): Promise<Announcement> {
    const item = await this.repo.findOne({ where: { id } });
    if (!item) throw new NotFoundException(`公告 #${id} 不存在`);
    return item;
  }

  async create(dto: CreateAnnouncementDto): Promise<Announcement> {
    // 检查 commitRange 去重
    if (dto.commitRange) {
      const existing = await this.repo.findOne({ where: { commitRange: dto.commitRange } });
      if (existing) {
        this.logger.log(`公告已存在 (commitRange: ${dto.commitRange})，跳过`);
        return existing;
      }
    }
    const item = this.repo.create({
      title: dto.title,
      content: dto.content,
      version: dto.version || null,
      type: dto.type || 'update',
      isPublished: dto.isPublished ?? true,
      isPinned: dto.isPinned ?? false,
      commitRange: dto.commitRange || null,
      readBy: '[]',
    } as Announcement);
    const saved = await this.repo.save(item);
    this.logger.log(`创建公告: ${saved.title}`);
    return saved;
  }

  async markAsRead(id: number, userId: string): Promise<void> {
    const item = await this.findOne(id);
    const readList: string[] = JSON.parse(item.readBy || '[]');
    if (!readList.includes(userId)) {
      readList.push(userId);
      item.readBy = JSON.stringify(readList);
      await this.repo.save(item);
    }
  }

  async getUnreadCount(userId: string): Promise<number> {
    const items = await this.repo.find({ where: { isPublished: true } });
    return items.filter(item => {
      const readList: string[] = JSON.parse(item.readBy || '[]');
      return !readList.includes(userId);
    }).length;
  }

  async remove(id: number): Promise<void> {
    const item = await this.findOne(id);
    await this.repo.remove(item);
    this.logger.log(`删除公告: ${item.title}`);
  }
}

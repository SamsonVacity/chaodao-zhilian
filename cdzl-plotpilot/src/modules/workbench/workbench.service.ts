import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Novel } from '../novels/entities/novel.entity';

/** 工作台聚合上下文服务 */
@Injectable()
export class WorkbenchService {
  private readonly logger = new Logger(WorkbenchService.name);

  constructor(
    @InjectRepository(Novel) private novelRepo: Repository<Novel>,
  ) {}

  async getWorkbenchContext(novelId: string) {
    const novel = await this.novelRepo.findOneBy({ id: novelId });
    if (!novel) throw new NotFoundException('Novel not found');

    return {
      novelId,
      novelTitle: novel.title || '',
      storylines: [],
      arcs: [],
      chronicles: [],
      narrativeKnowledge: [],
      relationships: [],
      foreshadows: { total: 0, closed: 0, open: 0 },
      macroState: { phase: 'writing', chapterCount: 0 },
      sandboxDependencies: {},
    };
  }
}

import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { StoryNode } from './entities/story-node.entity';
import { Storyline } from './entities/storyline.entity';
import { PlotArc } from './entities/plot-arc.entity';
import { PlotPoint } from './entities/plot-point.entity';
import { Foreshadow } from './entities/foreshadow.entity';
import { Novel } from '../novels/entities/novel.entity';
import { CreateStoryNodeDto, UpdateStoryNodeDto } from './dto/create-story-node.dto';
import { CreateStorylineDto, UpdateStorylineDto } from './dto/create-storyline.dto';
import { CreatePlotArcDto, UpdatePlotArcDto } from './dto/create-plot-arc.dto';
import { CreatePlotPointDto, UpdatePlotPointDto } from './dto/create-plot-point.dto';
import { CreateForeshadowDto, UpdateForeshadowDto } from './dto/create-foreshadow.dto';

@Injectable()
export class PlanningService {
  constructor(
    @InjectRepository(StoryNode) private storyNodeRepo: Repository<StoryNode>,
    @InjectRepository(Storyline) private storylineRepo: Repository<Storyline>,
    @InjectRepository(PlotArc) private plotArcRepo: Repository<PlotArc>,
    @InjectRepository(PlotPoint) private plotPointRepo: Repository<PlotPoint>,
    @InjectRepository(Foreshadow) private foreshadowRepo: Repository<Foreshadow>,
    @InjectRepository(Novel) private novelRepo: Repository<Novel>,
  ) {}

  private async checkNovel(novelId: string, userId: string) {
    const novel = await this.novelRepo.findOneBy({ id: novelId, userId });
    if (!novel) throw new NotFoundException('Novel not found');
    return novel;
  }

  // Story Nodes
  async findAllStoryNodes(novelId: string, userId: string) { return this.storyNodeRepo.find({ where: { novelId, userId }, order: { sortOrder: 'ASC' } }); }
  async findOneStoryNode(id: string, userId: string) { const e = await this.storyNodeRepo.findOneBy({ id, userId }); if (!e) throw new NotFoundException(); return e; }
  async createStoryNode(userId: string, dto: CreateStoryNodeDto) { await this.checkNovel(dto.novelId, userId); return this.storyNodeRepo.save(this.storyNodeRepo.create({ ...dto, userId })); }
  async updateStoryNode(id: string, userId: string, dto: UpdateStoryNodeDto) { const e = await this.findOneStoryNode(id, userId); Object.assign(e, dto); return this.storyNodeRepo.save(e); }
  async removeStoryNode(id: string, userId: string) { return this.storyNodeRepo.remove(await this.findOneStoryNode(id, userId)); }

  // Storylines
  async findAllStorylines(novelId: string, userId: string) { return this.storylineRepo.find({ where: { novelId, userId }, order: { createdAt: 'DESC' } }); }
  async findOneStoryline(id: string, userId: string) { const e = await this.storylineRepo.findOneBy({ id, userId }); if (!e) throw new NotFoundException(); return e; }
  async createStoryline(userId: string, dto: CreateStorylineDto) { await this.checkNovel(dto.novelId, userId); return this.storylineRepo.save(this.storylineRepo.create({ ...dto, userId })); }
  async updateStoryline(id: string, userId: string, dto: UpdateStorylineDto) { const e = await this.findOneStoryline(id, userId); Object.assign(e, dto); return this.storylineRepo.save(e); }
  async removeStoryline(id: string, userId: string) { return this.storylineRepo.remove(await this.findOneStoryline(id, userId)); }

  // Plot Arcs
  async findAllPlotArcs(novelId: string, userId: string) { return this.plotArcRepo.find({ where: { novelId, userId }, order: { createdAt: 'DESC' } }); }
  async findOnePlotArc(id: string, userId: string) { const e = await this.plotArcRepo.findOneBy({ id, userId }); if (!e) throw new NotFoundException(); return e; }
  async createPlotArc(userId: string, dto: CreatePlotArcDto) { await this.checkNovel(dto.novelId, userId); return this.plotArcRepo.save(this.plotArcRepo.create({ ...dto, userId })); }
  async updatePlotArc(id: string, userId: string, dto: UpdatePlotArcDto) { const e = await this.findOnePlotArc(id, userId); Object.assign(e, dto); return this.plotArcRepo.save(e); }
  async removePlotArc(id: string, userId: string) { return this.plotArcRepo.remove(await this.findOnePlotArc(id, userId)); }

  // Plot Points
  async findAllPlotPoints(novelId: string) { return this.plotPointRepo.find({ where: { novelId }, order: { sortOrder: 'ASC' } }); }
  async findOnePlotPoint(id: string) { const e = await this.plotPointRepo.findOneBy({ id }); if (!e) throw new NotFoundException(); return e; }
  async createPlotPoint(dto: CreatePlotPointDto) { return this.plotPointRepo.save(this.plotPointRepo.create(dto)); }
  async updatePlotPoint(id: string, dto: UpdatePlotPointDto) { const e = await this.findOnePlotPoint(id); Object.assign(e, dto); return this.plotPointRepo.save(e); }
  async removePlotPoint(id: string) { return this.plotPointRepo.remove(await this.findOnePlotPoint(id)); }

  // Foreshadows
  async findAllForeshadows(novelId: string, userId: string) { return this.foreshadowRepo.find({ where: { novelId, userId }, order: { createdAt: 'DESC' } }); }
  async findOneForeshadow(id: string, userId: string) { const e = await this.foreshadowRepo.findOneBy({ id, userId }); if (!e) throw new NotFoundException(); return e; }
  async createForeshadow(userId: string, dto: CreateForeshadowDto) { await this.checkNovel(dto.novelId, userId); return this.foreshadowRepo.save(this.foreshadowRepo.create({ ...dto, userId })); }
  async updateForeshadow(id: string, userId: string, dto: UpdateForeshadowDto) { const e = await this.findOneForeshadow(id, userId); Object.assign(e, dto); return this.foreshadowRepo.save(e); }
  async removeForeshadow(id: string, userId: string) { return this.foreshadowRepo.remove(await this.findOneForeshadow(id, userId)); }
}

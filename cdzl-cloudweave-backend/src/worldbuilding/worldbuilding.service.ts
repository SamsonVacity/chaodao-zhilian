import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { WorldSetting } from './entities/world-setting.entity';
import { Project } from '../projects/entities/project.entity';

@Injectable()
export class WorldbuildingService {
  constructor(
    @InjectRepository(WorldSetting)
    private readonly worldRepo: Repository<WorldSetting>,
    @InjectRepository(Project)
    private readonly projectRepo: Repository<Project>,
  ) {}

  private async validateProject(projectId: string, userId: string): Promise<Project> {
    const project = await this.projectRepo.findOne({ where: { id: projectId } });
    if (!project) throw new NotFoundException('项目不存在');
    if (project.userId !== userId) throw new ForbiddenException('无权访问该项目');
    return project;
  }

  async findAll(projectId: string, userId: string): Promise<WorldSetting[]> {
    await this.validateProject(projectId, userId);
    return this.worldRepo.find({
      where: { projectId },
      order: { category: 'ASC', createdAt: 'ASC' },
    });
  }

  async findOne(projectId: string, settingId: string, userId: string): Promise<WorldSetting> {
    await this.validateProject(projectId, userId);
    const setting = await this.worldRepo.findOne({
      where: { id: settingId, projectId },
    });
    if (!setting) throw new NotFoundException('世界观设定不存在');
    return setting;
  }

  async create(projectId: string, userId: string, data: Partial<WorldSetting>): Promise<WorldSetting> {
    await this.validateProject(projectId, userId);
    const setting = this.worldRepo.create({ ...data, projectId });
    return this.worldRepo.save(setting);
  }

  async update(projectId: string, settingId: string, userId: string, data: Partial<WorldSetting>): Promise<WorldSetting> {
    const setting = await this.findOne(projectId, settingId, userId);
    Object.assign(setting, data);
    return this.worldRepo.save(setting);
  }

  async delete(projectId: string, settingId: string, userId: string): Promise<void> {
    await this.findOne(projectId, settingId, userId);
    await this.worldRepo.delete(settingId);
  }
}

import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, IsNull } from 'typeorm';
import { Outline } from './entities/outline.entity';
import { Project } from '../projects/entities/project.entity';

@Injectable()
export class OutlinesService {
  constructor(
    @InjectRepository(Outline)
    private readonly outlineRepo: Repository<Outline>,
    @InjectRepository(Project)
    private readonly projectRepo: Repository<Project>,
  ) {}

  private async validateProject(projectId: string, userId: string): Promise<Project> {
    const project = await this.projectRepo.findOne({ where: { id: projectId } });
    if (!project) throw new NotFoundException('项目不存在');
    if (project.userId !== userId) throw new ForbiddenException('无权访问该项目');
    return project;
  }

  /** 获取大纲树（嵌套结构） */
  async findTree(projectId: string, userId: string) {
    await this.validateProject(projectId, userId);
    const all = await this.outlineRepo.find({
      where: { projectId },
      order: { sortOrder: 'ASC', createdAt: 'ASC' },
    });
    return this.buildTree(all, null);
  }

  private buildTree(all: Outline[], parentId: string | null): any[] {
    return all
      .filter((o) => (parentId === null ? !o.parentId : o.parentId === parentId))
      .map((o) => ({
        ...o,
        children: this.buildTree(all, o.id),
      }));
  }

  async findOne(projectId: string, outlineId: string, userId: string): Promise<Outline> {
    await this.validateProject(projectId, userId);
    const outline = await this.outlineRepo.findOne({
      where: { id: outlineId, projectId },
    });
    if (!outline) throw new NotFoundException('大纲节点不存在');
    return outline;
  }

  async create(projectId: string, userId: string, data: Partial<Outline>): Promise<Outline> {
    await this.validateProject(projectId, userId);

    // 验证父节点存在且属于同一项目
    if (data.parentId) {
      const parent = await this.outlineRepo.findOne({
        where: { id: data.parentId, projectId },
      });
      if (!parent) throw new NotFoundException('父节点不存在');
    }

    const outline = this.outlineRepo.create({ ...data, projectId });
    return this.outlineRepo.save(outline);
  }

  async update(projectId: string, outlineId: string, userId: string, data: Partial<Outline>): Promise<Outline> {
    const outline = await this.findOne(projectId, outlineId, userId);
    Object.assign(outline, data);
    return this.outlineRepo.save(outline);
  }

  async delete(projectId: string, outlineId: string, userId: string): Promise<void> {
    await this.findOne(projectId, outlineId, userId);
    // onDelete: CASCADE 会自动删除子节点
    await this.outlineRepo.delete(outlineId);
  }
}

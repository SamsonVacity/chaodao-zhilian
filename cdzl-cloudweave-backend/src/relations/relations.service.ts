import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CharacterRelation } from './entities/relation.entity';
import { Project } from '../projects/entities/project.entity';

@Injectable()
export class RelationsService {
  constructor(
    @InjectRepository(CharacterRelation)
    private readonly relationRepo: Repository<CharacterRelation>,
    @InjectRepository(Project)
    private readonly projectRepo: Repository<Project>,
  ) {}

  private async validateProject(projectId: string, userId: string): Promise<Project> {
    const project = await this.projectRepo.findOne({ where: { id: projectId } });
    if (!project) throw new NotFoundException('项目不存在');
    if (project.userId !== userId) throw new ForbiddenException('无权访问该项目');
    return project;
  }

  async findAll(projectId: string, userId: string): Promise<CharacterRelation[]> {
    await this.validateProject(projectId, userId);
    return this.relationRepo.find({
      where: { projectId },
      order: { createdAt: 'ASC' },
    });
  }

  async create(projectId: string, userId: string, data: Partial<CharacterRelation>): Promise<CharacterRelation> {
    await this.validateProject(projectId, userId);
    const relation = this.relationRepo.create({ ...data, projectId });
    return this.relationRepo.save(relation);
  }

  async delete(projectId: string, relationId: string, userId: string): Promise<void> {
    await this.validateProject(projectId, userId);
    const relation = await this.relationRepo.findOne({
      where: { id: relationId, projectId },
    });
    if (!relation) throw new NotFoundException('关系不存在');
    await this.relationRepo.delete(relationId);
  }
}

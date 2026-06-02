import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { ProjectAccessService } from '../common/project-access.service';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Project } from './entities/project.entity';
import { AgentModelConfigDto, DEFAULT_AGENT_MODEL_CONFIG } from './dto/agent-config.dto';

@Injectable()
export class ProjectsService {
  constructor(
    private readonly projectAccess: ProjectAccessService,
    @InjectRepository(Project)
    private readonly repo: Repository<Project>,
  ) {}

  async findAll(userId: string, page = 1, limit = 20) {
    const [items, total] = await this.repo.findAndCount({
      where: { userId },
      order: { updatedAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return { items, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findOne(id: string, userId: string): Promise<Project> {
    const project = await this.repo.findOne({ where: { id } });
    if (!project) throw new NotFoundException('项目不存在');
    if (project.userId !== userId) throw new ForbiddenException('无权访问该项目');
    return project;
  }

  async create(userId: string, data: Partial<Project>): Promise<Project> {
    const project = this.repo.create({ ...data, userId });
    return this.repo.save(project);
  }

  async update(id: string, userId: string, data: Partial<Project>): Promise<Project> {
    const project = await this.findOne(id, userId);
    Object.assign(project, data);
    return this.repo.save(project);
  }

  async delete(id: string, userId: string): Promise<void> {
    await this.findOne(id, userId);
    await this.repo.delete(id);
  }

  async getAgentConfig(id: string, userId: string): Promise<Record<string, string>> {
    const project = await this.findOne(id, userId);
    return project.agentModelConfig || { ...DEFAULT_AGENT_MODEL_CONFIG };
  }

  async saveAgentConfig(id: string, userId: string, dto: AgentModelConfigDto): Promise<Record<string, string>> {
    const project = await this.findOne(id, userId);
    // 合并：保留已有配置，只覆盖传入的字段
    const merged = { ...(project.agentModelConfig || {}), ...dto };
    project.agentModelConfig = merged;
    await this.repo.save(project);
    return merged;
  }
}

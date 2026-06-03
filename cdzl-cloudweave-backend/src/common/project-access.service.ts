import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Project } from '../projects/entities/project.entity';

/**
 * 项目访问校验 — 统一验证项目存在 + 用户权限。
 * 替代各 service 中散落的 validateProject() 方法。
 */
@Injectable()
export class ProjectAccessService {
  constructor(
    @InjectRepository(Project)
    private readonly projectRepo: Repository<Project>,
  ) {}

  /** 校验项目存在且属于该用户，返回项目实体 */
  async requireOwnership(projectId: string, userId: string): Promise<Project> {
    const project = await this.projectRepo.findOne({ where: { id: projectId } });
    if (!project) {
      throw new NotFoundException('项目不存在');
    }
    if (project.userId !== userId) {
      throw new ForbiddenException('无权访问该项目');
    }
    return project;
  }
}

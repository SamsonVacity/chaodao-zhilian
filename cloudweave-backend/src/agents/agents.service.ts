import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AgentTask } from '../projects/entities/agent-task.entity';
import { Project } from '../projects/entities/project.entity';

@Injectable()
export class AgentsService {
  constructor(
    @InjectRepository(AgentTask)
    private readonly taskRepo: Repository<AgentTask>,
    @InjectRepository(Project)
    private readonly projectRepo: Repository<Project>,
  ) {}

  private async validateProject(projectId: string, userId: string): Promise<Project> {
    const project = await this.projectRepo.findOne({ where: { id: projectId } });
    if (!project) throw new NotFoundException('项目不存在');
    if (project.userId !== userId) throw new ForbiddenException('无权访问该项目');
    return project;
  }

  async findAll(projectId: string, userId: string): Promise<AgentTask[]> {
    await this.validateProject(projectId, userId);
    return this.taskRepo.find({
      where: { projectId },
      order: { createdAt: 'DESC' },
    });
  }

  async findOne(projectId: string, taskId: string, userId: string): Promise<AgentTask> {
    await this.validateProject(projectId, userId);
    const task = await this.taskRepo.findOne({
      where: { id: taskId, projectId },
    });
    if (!task) throw new NotFoundException('任务不存在');
    return task;
  }

  async create(projectId: string, userId: string, data: Partial<AgentTask>): Promise<AgentTask> {
    await this.validateProject(projectId, userId);
    const task = this.taskRepo.create({
      ...data,
      projectId,
      status: 'pending',
    });
    return this.taskRepo.save(task);
  }

  async update(projectId: string, taskId: string, userId: string, data: Partial<AgentTask>): Promise<AgentTask> {
    const task = await this.findOne(projectId, taskId, userId);
    Object.assign(task, data);
    if (data.status === 'completed' || data.status === 'failed') {
      task.completedAt = new Date();
    }
    if (data.status === 'running' && !task.startedAt) {
      task.startedAt = new Date();
    }
    return this.taskRepo.save(task);
  }
}

import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AutoTask } from './entities/auto-task.entity';
import { AutoRunLog } from './entities/auto-run-log.entity';
import { AutoSchedule } from './entities/auto-schedule.entity';
import { Novel } from '../novels/entities/novel.entity';
import { CreateAutoTaskDto, UpdateAutoTaskDto } from './dto/create-auto-task.dto';
import { CreateAutoScheduleDto, UpdateAutoScheduleDto } from './dto/create-auto-schedule.dto';

@Injectable()
export class AutopilotService {
  constructor(
    @InjectRepository(AutoTask) private taskRepo: Repository<AutoTask>,
    @InjectRepository(AutoRunLog) private logRepo: Repository<AutoRunLog>,
    @InjectRepository(AutoSchedule) private scheduleRepo: Repository<AutoSchedule>,
    @InjectRepository(Novel) private novelRepo: Repository<Novel>,
  ) {}

  private async checkNovel(novelId: string, userId: string) {
    const novel = await this.novelRepo.findOneBy({ id: novelId, userId });
    if (!novel) throw new NotFoundException('Novel not found');
    return novel;
  }

  // Auto Tasks
  async findAllTasks(novelId: string, userId: string) { return this.taskRepo.find({ where: { novelId, userId }, order: { createdAt: 'DESC' } }); }
  async findOneTask(id: string, userId: string) { const e = await this.taskRepo.findOneBy({ id, userId }); if (!e) throw new NotFoundException(); return e; }
  async createTask(userId: string, dto: CreateAutoTaskDto) { await this.checkNovel(dto.novelId, userId); return this.taskRepo.save(this.taskRepo.create({ ...dto, userId })); }
  async updateTask(id: string, userId: string, dto: UpdateAutoTaskDto) { const e = await this.findOneTask(id, userId); Object.assign(e, dto); return this.taskRepo.save(e); }
  async removeTask(id: string, userId: string) { return this.taskRepo.remove(await this.findOneTask(id, userId)); }

  async executeTask(id: string, userId: string) {
    const task = await this.findOneTask(id, userId);
    task.status = 'running';
    await this.taskRepo.save(task);
    const startTime = Date.now();
    let log: Partial<AutoRunLog> = { userId, taskId: id, trigger: 'manual', inputParams: task.taskParams, status: 'running' };
    try {
      const response = await fetch('http://127.0.0.1:18006/api/v1/engine/llm/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ promptNodeKey: task.promptNodeKey, inputParams: task.taskParams }),
      });
      const data = await response.json();
      log.outputText = data.text || JSON.stringify(data);
      log.status = 'completed';
      log.tokenUsage = data.usage?.total_tokens || 0;
      log.durationMs = Date.now() - startTime;
      task.status = 'idle';
      task.lastOutput = log.outputText;
      task.lastRunAt = new Date();
      task.runCount += 1;
      task.successCount += 1;
    } catch (err: any) {
      log.status = 'failed';
      log.errorMessage = err.message;
      log.durationMs = Date.now() - startTime;
      task.status = 'idle';
      task.lastRunAt = new Date();
      task.runCount += 1;
      task.failCount += 1;
    }
    await this.taskRepo.save(task);
    return this.logRepo.save(this.logRepo.create(log));
  }

  // Run Logs
  async findLogsByTask(taskId: string, userId: string) { return this.logRepo.find({ where: { taskId, userId }, order: { createdAt: 'DESC' } }); }
  async findOneLog(id: string, userId: string) { const e = await this.logRepo.findOneBy({ id, userId }); if (!e) throw new NotFoundException(); return e; }

  // Schedules
  async findAllSchedules(novelId: string, userId: string) { return this.scheduleRepo.find({ where: { novelId, userId }, order: { createdAt: 'DESC' } }); }
  async findOneSchedule(id: string, userId: string) { const e = await this.scheduleRepo.findOneBy({ id, userId }); if (!e) throw new NotFoundException(); return e; }
  async createSchedule(userId: string, dto: CreateAutoScheduleDto) { await this.checkNovel(dto.novelId, userId); return this.scheduleRepo.save(this.scheduleRepo.create({ ...dto, userId })); }
  async updateSchedule(id: string, userId: string, dto: UpdateAutoScheduleDto) { const e = await this.findOneSchedule(id, userId); Object.assign(e, dto); return this.scheduleRepo.save(e); }
  async removeSchedule(id: string, userId: string) { return this.scheduleRepo.remove(await this.findOneSchedule(id, userId)); }
}

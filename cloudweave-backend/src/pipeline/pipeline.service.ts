import { Injectable, NotFoundException, ForbiddenException, BadRequestException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EventEmitter } from 'events';
import { Project } from '../projects/entities/project.entity';
import { ProjectAccessService } from '../common/project-access.service';
import { AiService } from '../ai/ai.service';
import { Logger } from '@nestjs/common';
import {
  ConceptStage,
  CharacterStage,
  OutlineStage,
  DraftStage,
  ReviseStage,
  PolishStage,
  CompileStage,
} from './stages';

export interface PipelineProgressEvent {
  projectId: string;
  stage: string;
  stageName: string;
  event: 'stage-start' | 'stage-progress' | 'stage-complete' | 'completed' | 'failed';
  progress: Record<string, number>;
  totalChapters?: number;
  completedChapters?: number;
  message?: string;
  error?: string;
}

type PipelineStage = 'stage-1' | 'stage-2' | 'stage-3' | 'stage-4' | 'stage-5' | 'stage-6' | 'stage-7';
type PipelineStatus = 'idle' | 'running' | 'paused' | 'completed' | 'failed';

const STAGES: PipelineStage[] = ['stage-1','stage-2','stage-3','stage-4','stage-5','stage-6','stage-7'];
const STAGE_NAMES: Record<PipelineStage, string> = {
  'stage-1': '构思','stage-2': '人物','stage-3': '大纲',
  'stage-4': '初稿','stage-5': '修订','stage-6': '润色','stage-7': '汇编',
};

@Injectable()
export class PipelineService {
  private readonly logger = new Logger(PipelineService.name);
  private readonly logger = new Logger(PipelineService.name);
  private readonly runningProjects = new Set<string>();
  private readonly events = new EventEmitter();

  constructor(
    @InjectRepository(Project)
    private readonly projectRepo: Repository<Project>,
    private readonly projectAccess: ProjectAccessService,
    private readonly aiService: AiService,
    // Stage handlers
    private readonly conceptStage: ConceptStage,
    private readonly characterStage: CharacterStage,
    private readonly outlineStage: OutlineStage,
    private readonly draftStage: DraftStage,
    private readonly reviseStage: ReviseStage,
    private readonly polishStage: PolishStage,
    private readonly compileStage: CompileStage,
  ) {}

  // ── public API ──────────────────────────────────────────────────────────

  subscribe(projectId: string, listener: (evt: PipelineProgressEvent) => void): () => void {
    this.events.on(projectId, listener);
    return () => this.events.off(projectId, listener);
  }

  async start(projectId: string, userId: string, params: {
    chapters?: number; wordsPerChapter?: number; model?: string;
    startFrom?: string; agentModels?: Record<string, string | undefined>;
  }) {
    const project = await this.projectAccess.requireOwnership(projectId, userId);
    if (this.runningProjects.has(projectId)) throw new BadRequestException('流水线正在运行中');

    const startStage = params.startFrom as PipelineStage || 'stage-1';
    const startIndex = STAGES.indexOf(startStage);

    const modelFn = (agentType: string) => {
      return params.agentModels?.[agentType] || params.model || this.aiService.getDefaultModel();
    };

    const chapters = params.chapters || 80;
    const wordsPerChapter = params.wordsPerChapter || 3000;
    const model = params.model || this.aiService.getDefaultModel();

    await this.projectRepo.update(projectId, {
      pipelineStatus: 'running',
      pipelineProgress: {},
      status: 'writing',
    });

    this.runningProjects.add(projectId);
    project.pipelineStatus = 'running';

    this.executePipeline(project, { chapters, wordsPerChapter, model, modelFn, startIndex })
      .catch(err => this.logger.error('流水线异常: ' + err.message))
      .finally(() => {
        this.runningProjects.delete(projectId);
      });

    return { message: '流水线已启动', stage: startStage };
  }

  async getStatus(projectId: string, userId: string) {
    const project = await this.projectAccess.requireOwnership(projectId, userId);
    const progress = project.pipelineProgress || {};
    const currentStage = this.findCurrentStage(progress);
    const status = project.pipelineStatus || 'idle';

    return {
      projectId: project.id,
      status,
      currentStage: currentStage || null,
      progress,
      stages: STAGES.map(s => ({
        stage: s,
        name: STAGE_NAMES[s],
        status: status === 'idle' ? 'pending'
          : status === 'failed' && s === currentStage ? 'failed'
          : STAGES.indexOf(s) < STAGES.indexOf(currentStage || 'stage-1') ? 'completed'
          : s === currentStage && status === 'running' ? 'running'
          : s === currentStage && status === 'paused' ? 'paused'
          : 'pending',
      })),
    };
  }

  async pause(projectId: string, userId: string) {
    await this.projectAccess.requireOwnership(projectId, userId);
    if (!this.runningProjects.has(projectId)) throw new BadRequestException('流水线未在运行中');
    await this.projectRepo.update(projectId, { pipelineStatus: 'paused' });
    return { message: '已暂停' };
  }

  async resume(projectId: string, userId: string) {
    const project = await this.projectAccess.requireOwnership(projectId, userId);
    if (project.pipelineStatus !== 'paused') throw new BadRequestException('流水线未处于暂停状态');
    await this.projectRepo.update(projectId, { pipelineStatus: 'running' });
    return { message: '已恢复' };
  }

  // ── private helpers ─────────────────────────────────────────────────────

  private emitProgress(event: PipelineProgressEvent) {
    this.events.emit(event.projectId, event);
  }

  private findCurrentStage(progress: Record<string, number>): PipelineStage | null {
    for (const s of STAGES) {
      if ((progress[s] ?? 0) < 100) return s;
    }
    return null;
  }

  private async executePipeline(project: Project, p: {
    chapters: number; wordsPerChapter: number; model: string;
    modelFn: (agentType: string) => string; startIndex: number;
  }) {
    const stagesToRun = STAGES.slice(p.startIndex);
    try {
      // Stage 1: 构思
      if (stagesToRun.includes('stage-1')) {
        this.emitProgress({ projectId: project.id, stage: 'stage-1', stageName: '构思', event: 'stage-start', progress: {} });
        await this.projectRepo.update(project.id, { pipelineProgress: { ...project.pipelineProgress, 'stage-1': 50 } });
        await this.conceptStage.execute(project, p.modelFn('concept'));
        await this.projectRepo.update(project.id, { pipelineProgress: { ...project.pipelineProgress, 'stage-1': 100 } });
        this.emitProgress({ projectId: project.id, stage: 'stage-1', stageName: '构思', event: 'stage-complete', progress: { 'stage-1': 100 } });
      }

      // Stage 2: 人物
      if (stagesToRun.includes('stage-2')) {
        this.emitProgress({ projectId: project.id, stage: 'stage-2', stageName: '人物', event: 'stage-start', progress: {} });
        await this.characterStage.execute(project, p.modelFn('character'));
        await this.projectRepo.update(project.id, { pipelineProgress: { ...project.pipelineProgress, 'stage-2': 100 } });
        this.emitProgress({ projectId: project.id, stage: 'stage-2', stageName: '人物', event: 'stage-complete', progress: { 'stage-2': 100 } });
      }

      // Stage 3: 大纲
      if (stagesToRun.includes('stage-3')) {
        this.emitProgress({ projectId: project.id, stage: 'stage-3', stageName: '大纲', event: 'stage-start', progress: {} });
        await this.outlineStage.execute(project, p.chapters, p.modelFn('outline'));
        await this.projectRepo.update(project.id, { pipelineProgress: { ...project.pipelineProgress, 'stage-3': 100 } });
        this.emitProgress({ projectId: project.id, stage: 'stage-3', stageName: '大纲', event: 'stage-complete', progress: { 'stage-3': 100 } });
      }

      // Stage 4: 初稿 (BullMQ)
      if (stagesToRun.includes('stage-4')) {
        this.emitProgress({ projectId: project.id, stage: 'stage-4', stageName: '初稿', event: 'stage-start', progress: {} });
        await this.draftStage.execute(project, p.chapters, p.wordsPerChapter, p.modelFn('draft'));
        await this.waitForQueue(this.draftStage.getQueue(), project, 'stage-4');
        this.emitProgress({ projectId: project.id, stage: 'stage-4', stageName: '初稿', event: 'stage-complete', progress: { 'stage-4': 100 } });
      }

      // Stage 5: 修订
      if (stagesToRun.includes('stage-5')) {
        this.emitProgress({ projectId: project.id, stage: 'stage-5', stageName: '修订', event: 'stage-start', progress: {} });
        await this.reviseStage.execute(project, p.modelFn('revise'));
        await this.waitForQueue(this.reviseStage.getQueue(), project, 'stage-5');
        this.emitProgress({ projectId: project.id, stage: 'stage-5', stageName: '修订', event: 'stage-complete', progress: { 'stage-5': 100 } });
      }

      // Stage 6: 润色
      if (stagesToRun.includes('stage-6')) {
        this.emitProgress({ projectId: project.id, stage: 'stage-6', stageName: '润色', event: 'stage-start', progress: {} });
        await this.polishStage.execute(project, p.modelFn('polish'));
        await this.waitForQueue(this.polishStage.getQueue(), project, 'stage-6');
        this.emitProgress({ projectId: project.id, stage: 'stage-6', stageName: '润色', event: 'stage-complete', progress: { 'stage-6': 100 } });
      }

      // Stage 7: 汇编
      if (stagesToRun.includes('stage-7')) {
        this.emitProgress({ projectId: project.id, stage: 'stage-7', stageName: '汇编', event: 'stage-start', progress: {} });
        await this.compileStage.execute(project);
        await this.projectRepo.update(project.id, { pipelineProgress: { ...project.pipelineProgress, 'stage-7': 100 } });
        this.emitProgress({ projectId: project.id, stage: 'stage-7', stageName: '汇编', event: 'stage-complete', progress: { 'stage-7': 100 } });
      }

      // 全部完成
      await this.projectRepo.update(project.id, { pipelineStatus: 'completed' });
      this.emitProgress({ projectId: project.id, stage: 'stage-7', stageName: '汇编', event: 'completed', progress: { 'stage-7': 100 } });
      this.logger.log(`流水线完成: ${project.title}`);
    } catch (err: any) {
      await this.projectRepo.update(project.id, { pipelineStatus: 'failed' });
      this.emitProgress({
        projectId: project.id, stage: 'stage-1', stageName: '流水线', event: 'failed',
        progress: {}, error: err.message,
      });
      this.logger.error(`流水线失败: ${err.message}`);
      throw err;
    }
  }

  /** 通用的 BullMQ 队列完成等待 */
  private async waitForQueue(queue: any, project: Project, stage: PipelineStage): Promise<void> {
    const total = await queue.getJobCounts().then((c: any) => c.waiting + c.active + c.completed + c.failed) || 0;
    if (total === 0) return;

    const TIMEOUT = 30 * 60 * 1000;
    const start = Date.now();

    while (true) {
      if (Date.now() - start > TIMEOUT) throw new Error(`队列超时: ${stage}`);

      const fresh = await this.projectRepo.findOne({ where: { id: project.id } });
      if (fresh?.pipelineStatus === 'paused') return;

      const counts = await queue.getJobCounts();
      const done = counts.completed;
      const fail = counts.failed;
      const pct = total > 0 ? Math.round((done / total) * 100) : 0;

      await this.projectRepo.update(project.id, {
        pipelineProgress: { ...project.pipelineProgress, [stage]: pct },
      });

      if (done + fail >= total) {
        if (fail > 0) this.logger.warn(`[${stage}] ${fail} 个任务失败`);
        return;
      }

      await new Promise(r => setTimeout(r, 2000));
    }
  }

  /** 取消流水线 — 停止运行并标记为 failed */
  async cancel(projectId: string, userId: string) {
    const project = await this.projectAccess.requireOwnership(projectId, userId);
    if (!this.runningProjects.has(projectId) && project.pipelineStatus !== 'paused') {
      throw new BadRequestException('没有正在运行的流水线');
    }
    this.runningProjects.delete(projectId);
    await this.projectRepo.update(projectId, {
      pipelineStatus: 'failed',
      pipelineProgress: { ...project.pipelineProgress },
    });
    this.logger.log('流水线已取消: ' + project.title);
    return { message: '流水线已取消' };
  }

}
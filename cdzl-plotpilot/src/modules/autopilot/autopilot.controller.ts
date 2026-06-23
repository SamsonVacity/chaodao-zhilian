import { Controller, Get, Post, Patch, Delete, Param, Body, Sse } from '@nestjs/common';
import { Observable, map } from 'rxjs';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AutopilotService, AutopilotConfig, AutopilotStatus } from './autopilot.service';
import { PostChapterPipelineService, PipelineResult } from './post-chapter-pipeline.service';
import { TensionCardiogramService, TensionStats } from './tension-cardiogram.service';
import { CreateAutoTaskDto, UpdateAutoTaskDto } from './dto/create-auto-task.dto';
import { CreateAutoScheduleDto, UpdateAutoScheduleDto } from './dto/create-auto-schedule.dto';

/** 章后管线所需的小说/章节引用 */
interface PipelineNovelRef { id: string; userId: string; }
interface PipelineChapterRef { id: string; novelId: string; userId: string; number: number; title: string; content: string; tensionScore: number; }

@Controller('autopilot')
export class AutopilotController {
  constructor(
    private readonly service: AutopilotService,
    private readonly pipeline: PostChapterPipelineService,
    private readonly tension: TensionCardiogramService,
  ) {}

  // ======================== Tasks CRUD ========================
  @Get('tasks/novel/:novelId') findAllTasks(@Param('novelId') id: string, @CurrentUser('id') uid: string) { return this.service.findAllTasks(id, uid); }
  @Get('tasks/:id') findOneTask(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.findOneTask(id, uid); }
  @Post('tasks') createTask(@CurrentUser('id') uid: string, @Body() dto: CreateAutoTaskDto) { return this.service.createTask(uid, dto); }
  @Patch('tasks/:id') updateTask(@Param('id') id: string, @CurrentUser('id') uid: string, @Body() dto: UpdateAutoTaskDto) { return this.service.updateTask(id, uid, dto); }
  @Delete('tasks/:id') removeTask(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.removeTask(id, uid); }
  @Post('tasks/:id/execute') executeTask(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.executeTask(id, uid); }

  // ======================== Logs ========================
  @Get('logs/task/:taskId') findLogsByTask(@Param('taskId') id: string, @CurrentUser('id') uid: string) { return this.service.findLogsByTask(id, uid); }
  @Get('logs/:id') findOneLog(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.findOneLog(id, uid); }

  // ======================== Schedules CRUD ========================
  @Get('schedules/novel/:novelId') findAllSchedules(@Param('novelId') id: string, @CurrentUser('id') uid: string) { return this.service.findAllSchedules(id, uid); }
  @Get('schedules/:id') findOneSchedule(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.findOneSchedule(id, uid); }
  @Post('schedules') createSchedule(@CurrentUser('id') uid: string, @Body() dto: CreateAutoScheduleDto) { return this.service.createSchedule(uid, dto); }
  @Patch('schedules/:id') updateSchedule(@Param('id') id: string, @CurrentUser('id') uid: string, @Body() dto: UpdateAutoScheduleDto) { return this.service.updateSchedule(id, uid, dto); }
  @Delete('schedules/:id') removeSchedule(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.removeSchedule(id, uid); }

  // ======================== 全自动状态机 ========================
  @Post('start/:novelId')
  async startAutopilot(
    @Param('novelId') novelId: string,
    @CurrentUser('id') uid: string,
    @Body() config: AutopilotConfig,
  ) {
    return this.service.startAutopilot(novelId, uid, config);
  }

  @Post('tasks/:id/pause')
  async pauseAutopilot(@Param('id') id: string, @CurrentUser('id') uid: string) {
    return this.service.pauseAutopilot(id, uid);
  }

  @Post('tasks/:id/resume')
  async resumeAutopilot(@Param('id') id: string, @CurrentUser('id') uid: string) {
    return this.service.resumeAutopilot(id, uid);
  }

  @Post('tasks/:id/stop')
  async stopAutopilot(@Param('id') id: string, @CurrentUser('id') uid: string) {
    return this.service.stopAutopilot(id, uid);
  }

  @Get('tasks/:id/status')
  async getAutopilotStatus(@Param('id') id: string, @CurrentUser('id') uid: string): Promise<AutopilotStatus> {
    return this.service.getAutopilotStatus(id, uid);
  }

  // ======================== 章后管线 ========================
  @Post('pipeline/execute/:novelId/:chapterId')
  async executePipeline(
    @Param('novelId') novelId: string,
    @Param('chapterId') chapterId: string,
    @CurrentUser('id') uid: string,
  ): Promise<PipelineResult> {
    const novel: PipelineNovelRef = { id: novelId, userId: uid };
    const chapter: PipelineChapterRef = { id: chapterId, novelId, userId: uid, number: 0, title: '', content: '', tensionScore: 50 };
    return this.pipeline.execute(chapter as any, novel as any);
  }

  // ======================== 张力心电图 ========================
  @Get('tension/curve/:novelId')
  async getTensionCurve(@Param('novelId') novelId: string) {
    return this.tension.getTensionCurve(novelId);
  }

  @Get('tension/stats/:novelId')
  async getTensionStats(@Param('novelId') novelId: string): Promise<TensionStats> {
    return this.tension.getTensionStats(novelId);
  }

  @Get('tension/anomalies/:novelId')
  async getTensionAnomalies(@Param('novelId') novelId: string) {
    return this.tension.detectAnomalies(novelId);
  }

  // ======================== P2 补强：独立审阅闸门 API ========================

  @Post('review/gate/:novelId/:chapterId')
  async reviewGate(
    @Param('novelId') novelId: string,
    @Param('chapterId') chapterId: string,
    @CurrentUser('id') uid: string,
  ) {
    return this.service.reviewGate(novelId, uid, chapterId);
  }

  @Get('review/chapter/:novelId/:chapterId')
  async reviewChapter(
    @Param('novelId') novelId: string,
    @Param('chapterId') chapterId: string,
    @CurrentUser('id') uid: string,
  ) {
    return this.service.reviewChapter(novelId, uid, chapterId);
  }

  @Get('continue-gate/:novelId')
  async continueGate(
    @Param('novelId') novelId: string,
    @CurrentUser('id') uid: string,
  ) {
    return this.service.continueGate(novelId, uid);
  }

  @Get('quality/:chapterId')
  async checkChapterQuality(@Param('chapterId') chapterId: string) {
    return this.service.checkChapterQuality(chapterId);
  }

  // ======================== SSE 流式推送（对标原始 StreamingBus）========================

  @Sse('stream/:taskId')
  streamAutopilot(@Param('taskId') taskId: string): Observable<MessageEvent> {
    return this.service.subscribeToStream(taskId).pipe(
      map((event) => ({
        data: JSON.stringify(event),
      } as MessageEvent)),
    );
  }
}

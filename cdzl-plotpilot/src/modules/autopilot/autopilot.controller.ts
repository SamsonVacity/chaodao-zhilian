import { Controller, Get, Post, Patch, Delete, Param, Body, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AutopilotService } from './autopilot.service';
import { CreateAutoTaskDto, UpdateAutoTaskDto } from './dto/create-auto-task.dto';
import { CreateAutoScheduleDto, UpdateAutoScheduleDto } from './dto/create-auto-schedule.dto';

@Controller('autopilot')
@UseGuards(JwtAuthGuard)
export class AutopilotController {
  constructor(private readonly service: AutopilotService) {}

  @Get('tasks/novel/:novelId') findAllTasks(@Param('novelId') id: string, @CurrentUser('id') uid: string) { return this.service.findAllTasks(id, uid); }
  @Get('tasks/:id') findOneTask(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.findOneTask(id, uid); }
  @Post('tasks') createTask(@CurrentUser('id') uid: string, @Body() dto: CreateAutoTaskDto) { return this.service.createTask(uid, dto); }
  @Patch('tasks/:id') updateTask(@Param('id') id: string, @CurrentUser('id') uid: string, @Body() dto: UpdateAutoTaskDto) { return this.service.updateTask(id, uid, dto); }
  @Delete('tasks/:id') removeTask(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.removeTask(id, uid); }
  @Post('tasks/:id/execute') executeTask(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.executeTask(id, uid); }

  @Get('logs/task/:taskId') findLogsByTask(@Param('taskId') id: string, @CurrentUser('id') uid: string) { return this.service.findLogsByTask(id, uid); }
  @Get('logs/:id') findOneLog(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.findOneLog(id, uid); }

  @Get('schedules/novel/:novelId') findAllSchedules(@Param('novelId') id: string, @CurrentUser('id') uid: string) { return this.service.findAllSchedules(id, uid); }
  @Get('schedules/:id') findOneSchedule(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.findOneSchedule(id, uid); }
  @Post('schedules') createSchedule(@CurrentUser('id') uid: string, @Body() dto: CreateAutoScheduleDto) { return this.service.createSchedule(uid, dto); }
  @Patch('schedules/:id') updateSchedule(@Param('id') id: string, @CurrentUser('id') uid: string, @Body() dto: UpdateAutoScheduleDto) { return this.service.updateSchedule(id, uid, dto); }
  @Delete('schedules/:id') removeSchedule(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.removeSchedule(id, uid); }
}

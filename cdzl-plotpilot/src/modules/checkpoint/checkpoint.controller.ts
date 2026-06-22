import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CheckpointService } from './checkpoint.service';
import { CreateCheckpointDto } from './dto/create-checkpoint.dto';
import { CreateSnapshotDto } from './dto/create-snapshot.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@Controller('api/v1/plot/checkpoints')
@UseGuards(JwtAuthGuard)
export class CheckpointController {
  constructor(private readonly checkpointService: CheckpointService) {}

  // ========================================================================
  // Checkpoint 端点
  // ========================================================================

  /**
   * 列出某 novel 的所有检查点
   */
  @Get()
  async listCheckpoints(
    @Query('novelId') novelId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.checkpointService.findByNovel(novelId, userId);
  }

  /**
   * 获取单个检查点详情
   */
  @Get(':id')
  async getCheckpoint(
    @Param('id') id: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.checkpointService.findOne(id, userId);
  }

  /**
   * 手动创建检查点
   */
  @Post()
  async createCheckpoint(
    @Body() dto: CreateCheckpointDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.checkpointService.create(dto, userId);
  }

  /**
   * 自动创建检查点（定时/里程碑触发）
   */
  @Post('auto')
  async autoCreateCheckpoint(
    @Body() body: { novelId: string; name?: string; snapshotType?: string },
    @CurrentUser('id') userId: string,
  ) {
    // 验证用户对 novel 的所有权
    return this.checkpointService.autoCreate(
      body.novelId,
      body.name,
      body.snapshotType,
    );
  }

  /**
   * 从检查点恢复
   */
  @Post(':id/restore')
  async restoreCheckpoint(
    @Param('id') id: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.checkpointService.restore(id, userId);
  }

  /**
   * 删除检查点
   */
  @Delete(':id')
  async deleteCheckpoint(
    @Param('id') id: string,
    @CurrentUser('id') userId: string,
  ) {
    await this.checkpointService.remove(id, userId);
    return { message: 'Checkpoint deleted successfully' };
  }

  // ========================================================================
  // Snapshot 端点
  // ========================================================================

  /**
   * 列出检查点下所有快照
   */
  @Get(':id/snapshots')
  async listSnapshots(
    @Param('id') checkpointId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.checkpointService.findSnapshots(checkpointId, userId);
  }

  /**
   * 获取单个快照详情
   */
  @Get(':id/snapshots/:snapId')
  async getSnapshot(
    @Param('id') checkpointId: string,
    @Param('snapId') snapshotId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.checkpointService.findSnapshot(checkpointId, snapshotId, userId);
  }

  /**
   * 在检查点下创建快照
   */
  @Post(':id/snapshots')
  async createSnapshot(
    @Param('id') checkpointId: string,
    @Body() dto: CreateSnapshotDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.checkpointService.createSnapshot(checkpointId, dto, userId);
  }

  /**
   * 比较两个快照差异
   */
  @Get(':id/compare')
  async compareSnapshots(
    @Param('id') checkpointId: string,
    @Query('from') fromSnapshotId: string,
    @Query('to') toSnapshotId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.checkpointService.compareSnapshots(
      checkpointId,
      fromSnapshotId,
      toSnapshotId,
      userId,
    );
  }
}

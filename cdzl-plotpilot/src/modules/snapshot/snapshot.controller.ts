import {
  Controller, Get, Post, Delete, Param, Body, UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { SnapshotService } from './snapshot.service';
import { CreateUnifiedSnapshotDto } from './dto/create-snapshot.dto';

@Controller('api/v1/plot/novels')
@UseGuards(JwtAuthGuard)
export class SnapshotController {
  constructor(private readonly snapshotService: SnapshotService) {}

  @Get(':novelId/snapshots')
  listSnapshots(@Param('novelId') novelId: string) {
    return this.snapshotService.listSnapshots(novelId);
  }

  @Get(':novelId/snapshots/:snapshotId')
  getSnapshot(@Param('novelId') novelId: string, @Param('snapshotId') snapshotId: string) {
    return this.snapshotService.getSnapshot(novelId, snapshotId);
  }

  @Post(':novelId/snapshots')
  createSnapshot(@Param('novelId') novelId: string, @Body() dto: CreateUnifiedSnapshotDto) {
    dto.novelId = novelId;
    return this.snapshotService.createSnapshot(dto);
  }

  @Post(':novelId/snapshots/:snapshotId/rollback')
  rollback(@Param('novelId') novelId: string, @Param('snapshotId') snapshotId: string) {
    return this.snapshotService.rollbackToSnapshot(novelId, snapshotId);
  }

  @Delete(':novelId/snapshots/:snapshotId')
  deleteSnapshot(@Param('novelId') novelId: string, @Param('snapshotId') snapshotId: string) {
    return this.snapshotService.deleteSnapshot(novelId, snapshotId);
  }
}

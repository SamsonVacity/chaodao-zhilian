import {
  Controller, Get, Post, Delete, Param, Body,
} from '@nestjs/common';
import { SnapshotService } from './snapshot.service';
import { CreateUnifiedSnapshotDto } from './dto/create-snapshot.dto';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';

@Controller('api/v1/plot/novels')
export class SnapshotController {
  constructor(private readonly snapshotService: SnapshotService) {}

  @Get(':novelId/snapshots')
  listSnapshots(@CurrentUser('id') uid: string, @Param('novelId') novelId: string) {
    return this.snapshotService.listSnapshots(uid, novelId);
  }

  @Get(':novelId/snapshots/:snapshotId')
  getSnapshot(@CurrentUser('id') uid: string, @Param('novelId') novelId: string, @Param('snapshotId') snapshotId: string) {
    return this.snapshotService.getSnapshot(uid, novelId, snapshotId);
  }

  @Post(':novelId/snapshots')
  createSnapshot(@CurrentUser('id') uid: string, @Param('novelId') novelId: string, @Body() dto: CreateUnifiedSnapshotDto) {
    dto.novelId = novelId;
    return this.snapshotService.createSnapshot(uid, dto);
  }

  @Post(':novelId/snapshots/:snapshotId/rollback')
  rollback(@CurrentUser('id') uid: string, @Param('novelId') novelId: string, @Param('snapshotId') snapshotId: string) {
    return this.snapshotService.rollbackToSnapshot(uid, novelId, snapshotId);
  }

  @Delete(':novelId/snapshots/:snapshotId')
  deleteSnapshot(@CurrentUser('id') uid: string, @Param('novelId') novelId: string, @Param('snapshotId') snapshotId: string) {
    return this.snapshotService.deleteSnapshot(uid, novelId, snapshotId);
  }
}

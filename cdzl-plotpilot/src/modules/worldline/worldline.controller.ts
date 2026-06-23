import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { WorldlineService } from './worldline.service';
import { CreateCheckpointDto } from './dto/create-checkpoint.dto';
import { CreateBranchDto } from './dto/create-branch.dto';
import { CheckoutDto } from './dto/checkout.dto';
import { MergeDto } from './dto/merge.dto';
import { HardResetDto } from './dto/hard-reset.dto';

@Controller('api/v1/novels/:novelId/worldline')
@UseGuards(JwtAuthGuard)
export class WorldlineController {
  constructor(private readonly worldlineService: WorldlineService) {}

  @Get('graph')
  getGraph(
    @Param('novelId') novelId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.worldlineService.getGraph(novelId, userId);
  }

  @Get('checkpoints')
  listCheckpoints(
    @Param('novelId') novelId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.worldlineService.listCheckpoints(novelId, userId);
  }

  @Post('checkpoints')
  createCheckpoint(
    @Param('novelId') novelId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: CreateCheckpointDto,
  ) {
    return this.worldlineService.createCheckpoint(novelId, userId, dto);
  }

  @Get('checkpoints/:checkpointId')
  getCheckpoint(
    @Param('novelId') novelId: string,
    @Param('checkpointId') checkpointId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.worldlineService.getCheckpoint(novelId, checkpointId, userId);
  }

  @Post('branch')
  createBranch(
    @Param('novelId') novelId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: CreateBranchDto,
  ) {
    return this.worldlineService.createBranch(novelId, userId, dto);
  }

  @Post('checkout')
  checkout(
    @Param('novelId') novelId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: CheckoutDto,
  ) {
    return this.worldlineService.checkout(novelId, userId, dto);
  }

  @Post('merge')
  merge(
    @Param('novelId') novelId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: MergeDto,
  ) {
    return this.worldlineService.merge(novelId, userId, dto);
  }

  @Post('hard-reset')
  hardReset(
    @Param('novelId') novelId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: HardResetDto,
  ) {
    return this.worldlineService.hardReset(novelId, userId, dto);
  }
}

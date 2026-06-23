import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Param,
  Body,
  UseGuards,
} from '@nestjs/common';
import { NovelsService, NovelStatistics } from './novels.service';
import { CreateNovelDto } from './dto/create-novel.dto';
import { UpdateNovelDto } from './dto/update-novel.dto';
import { UpdateStageDto } from './dto/update-stage.dto';
import { UpdateAutoApproveDto } from './dto/update-auto-approve.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@Controller('novels')
@UseGuards(JwtAuthGuard)
export class NovelsController {
  constructor(private readonly novelsService: NovelsService) {}

  @Get()
  async findAll(@CurrentUser('id') userId: string) {
    return this.novelsService.findAllByUser(userId);
  }

  @Get(':id')
  async findOne(
    @Param('id') id: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.novelsService.findOneByUser(id, userId);
  }

  @Post()
  async create(
    @Body() dto: CreateNovelDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.novelsService.create(dto, userId);
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateNovelDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.novelsService.updateByUser(id, dto, userId);
  }

  @Delete(':id')
  async remove(
    @Param('id') id: string,
    @CurrentUser('id') userId: string,
  ) {
    await this.novelsService.removeByUser(id, userId);
    return { message: 'Novel deleted successfully' };
  }

  // ======================== Stage & Mode ========================

  @Put(':novelId/stage')
  async updateStage(
    @Param('novelId') novelId: string,
    @Body() dto: UpdateStageDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.novelsService.updateStage(novelId, dto.stage, userId);
  }

  @Patch(':novelId/auto-approve-mode')
  async updateAutoApproveMode(
    @Param('novelId') novelId: string,
    @Body() dto: UpdateAutoApproveDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.novelsService.updateAutoApproveMode(novelId, dto.mode, userId);
  }

  // ======================== Statistics ========================

  @Get(':novelId/statistics')
  async getStatistics(
    @Param('novelId') novelId: string,
    @CurrentUser('id') userId: string,
  ): Promise<NovelStatistics> {
    return this.novelsService.getStatistics(novelId, userId);
  }
}

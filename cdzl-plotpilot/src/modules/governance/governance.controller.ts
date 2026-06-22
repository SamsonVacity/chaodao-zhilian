import {
  Controller, Get, Post, Param, Body, Query, UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { GovernanceService } from './governance.service';
import {
  UpsertContractDto,
  EvaluateChapterDto,
  MergeStorylinesDto,
  CreateStorylineDto,
} from './dto/governance.dto';

@Controller('api/v1/plot/novels')
@UseGuards(JwtAuthGuard)
export class GovernanceController {
  constructor(private readonly governanceService: GovernanceService) {}

  // ======================== Narrative Contract ========================

  @Get(':novelId/governance/contract')
  getContract(@Param('novelId') novelId: string) {
    return this.governanceService.getContract(novelId);
  }

  @Post(':novelId/governance/contract')
  upsertContract(@Param('novelId') novelId: string, @Body() dto: UpsertContractDto) {
    dto.novelId = novelId;
    return this.governanceService.upsertContract(novelId, dto);
  }

  // ======================== Narrative Budget ========================

  @Get(':novelId/governance/budget')
  getBudget(@Param('novelId') novelId: string, @Query('chapter') chapter: string) {
    return this.governanceService.getBudget(novelId, parseInt(chapter));
  }

  // ======================== Chapter Evaluation ========================

  @Post(':novelId/governance/evaluate')
  evaluateChapter(@Param('novelId') novelId: string, @Body() dto: EvaluateChapterDto) {
    dto.novelId = novelId;
    return this.governanceService.evaluateChapter(novelId, dto.chapterNumber, dto.chapterContent);
  }

  // ======================== Storylines ========================

  @Get(':novelId/governance/storylines')
  getStorylines(@Param('novelId') novelId: string) {
    return this.governanceService.getStorylines(novelId);
  }

  @Post(':novelId/governance/storylines')
  createStoryline(@Param('novelId') novelId: string, @Body() dto: CreateStorylineDto) {
    dto.novelId = novelId;
    return this.governanceService.createStoryline(dto);
  }

  @Post(':novelId/governance/storylines/merge')
  mergeStorylines(@Param('novelId') novelId: string, @Body() dto: MergeStorylinesDto) {
    dto.novelId = novelId;
    return this.governanceService.mergeStorylines(novelId, dto.storylineIds);
  }

  // ======================== Review Actions ========================

  @Get(':novelId/governance/review-actions')
  getReviewActions(@Param('novelId') novelId: string) {
    return this.governanceService.getReviewActions(novelId);
  }
}

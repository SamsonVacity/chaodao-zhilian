import {
  Controller, Get, Post, Param, Body, Query,
} from '@nestjs/common';
import { GovernanceService } from './governance.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import {
  UpsertContractDto,
  EvaluateChapterDto,
  MergeStorylinesDto,
  CreateStorylineDto,
} from './dto/governance.dto';

@Controller('api/v1/plot/novels')
export class GovernanceController {
  constructor(private readonly governanceService: GovernanceService) {}

  // ======================== Narrative Contract ========================

  @Get(':novelId/governance/contract')
  getContract(@CurrentUser('id') uid: string, @Param('novelId') novelId: string) {
    return this.governanceService.getContract(uid, novelId);
  }

  @Post(':novelId/governance/contract')
  upsertContract(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Body() dto: UpsertContractDto,
  ) {
    dto.novelId = novelId;
    return this.governanceService.upsertContract(uid, novelId, dto);
  }

  // ======================== Narrative Budget ========================

  @Get(':novelId/governance/budget')
  getBudget(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Query('chapter') chapter: string,
  ) {
    return this.governanceService.getBudget(uid, novelId, parseInt(chapter));
  }

  // ======================== Chapter Evaluation ========================

  @Post(':novelId/governance/evaluate')
  evaluateChapter(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Body() dto: EvaluateChapterDto,
  ) {
    dto.novelId = novelId;
    return this.governanceService.evaluateChapter(uid, novelId, dto.chapterNumber, dto.chapterContent);
  }

  // ======================== Storylines ========================

  @Get(':novelId/governance/storylines')
  getStorylines(@CurrentUser('id') uid: string, @Param('novelId') novelId: string) {
    return this.governanceService.getStorylines(uid, novelId);
  }

  @Post(':novelId/governance/storylines')
  createStoryline(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Body() dto: CreateStorylineDto,
  ) {
    dto.novelId = novelId;
    return this.governanceService.createStoryline(uid, dto);
  }

  @Post(':novelId/governance/storylines/merge')
  mergeStorylines(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Body() dto: MergeStorylinesDto,
  ) {
    dto.novelId = novelId;
    return this.governanceService.mergeStorylines(uid, novelId, dto.storylineIds);
  }

  // ======================== Review Actions ========================

  @Get(':novelId/governance/review-actions')
  getReviewActions(@CurrentUser('id') uid: string, @Param('novelId') novelId: string) {
    return this.governanceService.getReviewActions(uid, novelId);
  }

  // ======================== P2 补强：治理规则检查 API ========================

  @Post(':novelId/governance/contract-check')
  narrativeContractCheck(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Body() body: { chapterContent: string },
  ) {
    return this.governanceService.narrativeContractCheck(uid, novelId, body.chapterContent);
  }

  @Get(':novelId/governance/rule-check/:chapterNumber')
  governanceRuleCheck(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Param('chapterNumber') chapterNumber: string,
  ) {
    return this.governanceService.governanceRuleCheck(uid, novelId, parseInt(chapterNumber));
  }

  @Post(':novelId/governance/theme-check')
  checkThemeAnchors(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Body() body: { chapterContent: string },
  ) {
    return this.governanceService.checkThemeAnchors(uid, novelId, body.chapterContent);
  }

  @Get(':novelId/governance/budget-summary')
  getBudgetSummary(@CurrentUser('id') uid: string, @Param('novelId') novelId: string) {
    return this.governanceService.getBudgetSummary(uid, novelId);
  }
}

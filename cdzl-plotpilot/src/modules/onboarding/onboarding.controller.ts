import { Controller, Get, Post, Param, Body } from '@nestjs/common';
import { OnboardingService } from './onboarding.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UpdateStageDataDto, StageGenerateDto, CompleteStageDto } from './dto/onboarding-stage.dto';

@Controller('onboarding')
export class OnboardingController {
  constructor(private readonly onboardingService: OnboardingService) {}

  /** Get all onboarding stages for a novel */
  @Get(':novelId/stages')
  getStages(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
  ) {
    return this.onboardingService.getStages(uid, novelId);
  }

  /** Get a specific stage */
  @Get(':novelId/stages/:stageKey')
  getStage(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Param('stageKey') stageKey: string,
  ) {
    return this.onboardingService.getStage(uid, novelId, stageKey);
  }

  /** Submit/update stage data */
  @Post(':novelId/stages/:stageKey')
  updateStageData(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Param('stageKey') stageKey: string,
    @Body() dto: UpdateStageDataDto,
  ) {
    return this.onboardingService.updateStageData(uid, novelId, stageKey, dto);
  }

  /** AI generate stage content */
  @Post(':novelId/stages/:stageKey/generate')
  generateStage(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Param('stageKey') stageKey: string,
    @Body() dto: StageGenerateDto,
  ) {
    return this.onboardingService.generateStage(uid, novelId, stageKey, dto);
  }

  /** Skip a stage */
  @Post(':novelId/stages/:stageKey/skip')
  skipStage(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Param('stageKey') stageKey: string,
  ) {
    return this.onboardingService.skipStage(uid, novelId, stageKey);
  }

  /** Mark a stage as complete */
  @Post(':novelId/stages/:stageKey/complete')
  completeStage(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Param('stageKey') stageKey: string,
    @Body() dto: CompleteStageDto,
  ) {
    return this.onboardingService.completeStage(uid, novelId, stageKey, dto.outputData);
  }

  /** Get overall onboarding progress */
  @Get(':novelId/progress')
  getProgress(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
  ) {
    return this.onboardingService.getProgress(uid, novelId);
  }
}

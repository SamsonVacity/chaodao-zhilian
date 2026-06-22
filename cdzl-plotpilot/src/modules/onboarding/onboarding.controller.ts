import { Controller, Get, Post, Param, Body, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { OnboardingService } from './onboarding.service';
import { UpdateStageDataDto, StageGenerateDto, CompleteStageDto } from './dto/onboarding-stage.dto';

@Controller('onboarding')
@UseGuards(JwtAuthGuard)
export class OnboardingController {
  constructor(private readonly onboardingService: OnboardingService) {}

  /** Get all onboarding stages for a novel */
  @Get(':novelId/stages')
  getStages(@Param('novelId') novelId: string) {
    return this.onboardingService.getStages(novelId);
  }

  /** Get a specific stage */
  @Get(':novelId/stages/:stageKey')
  getStage(@Param('novelId') novelId: string, @Param('stageKey') stageKey: string) {
    return this.onboardingService.getStage(novelId, stageKey);
  }

  /** Submit/update stage data */
  @Post(':novelId/stages/:stageKey')
  updateStageData(
    @Param('novelId') novelId: string,
    @Param('stageKey') stageKey: string,
    @Body() dto: UpdateStageDataDto,
  ) {
    return this.onboardingService.updateStageData(novelId, stageKey, dto);
  }

  /** AI generate stage content */
  @Post(':novelId/stages/:stageKey/generate')
  generateStage(
    @Param('novelId') novelId: string,
    @Param('stageKey') stageKey: string,
    @Body() dto: StageGenerateDto,
  ) {
    return this.onboardingService.generateStage(novelId, stageKey, dto);
  }

  /** Skip a stage */
  @Post(':novelId/stages/:stageKey/skip')
  skipStage(@Param('novelId') novelId: string, @Param('stageKey') stageKey: string) {
    return this.onboardingService.skipStage(novelId, stageKey);
  }

  /** Mark a stage as complete */
  @Post(':novelId/stages/:stageKey/complete')
  completeStage(
    @Param('novelId') novelId: string,
    @Param('stageKey') stageKey: string,
    @Body() dto: CompleteStageDto,
  ) {
    return this.onboardingService.completeStage(novelId, stageKey, dto.outputData);
  }

  /** Get overall onboarding progress */
  @Get(':novelId/progress')
  getProgress(@Param('novelId') novelId: string) {
    return this.onboardingService.getProgress(novelId);
  }
}

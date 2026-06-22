import { Controller, Get, Post, Param, Body, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { BlueprintService } from './blueprint.service';

@Controller('api/v1/plot/novels/:novelId/blueprint')
@UseGuards(JwtAuthGuard)
export class BlueprintController {
  constructor(private readonly service: BlueprintService) {}

  @Get('structure')
  async getStructure(@Param('novelId') novelId: string) {
    const data = await this.service.getStructure(novelId);
    return { code: 200, data };
  }

  @Post('structure')
  async upsertStructure(@Param('novelId') novelId: string, @Body() body: any) {
    const data = await this.service.upsertStructure(novelId, body);
    return { code: 200, data };
  }

  @Post('plan-act')
  async planAct(@Param('novelId') novelId: string, @Body() body: any) {
    const data = await this.service.planAct(novelId, body);
    return { code: 200, data };
  }

  @Post('plan-chapter')
  async planChapter(@Param('novelId') novelId: string, @Body() body: any) {
    const data = await this.service.planChapter(novelId, body);
    return { code: 200, data };
  }

  @Get('chapter/:chapterNumber')
  async getBlueprint(@Param('novelId') novelId: string, @Param('chapterNumber') cn: string) {
    const data = await this.service.getChapterBlueprint(novelId, parseInt(cn, 10));
    return { code: 200, data };
  }

  @Post('evaluate')
  async evaluate(@Param('novelId') novelId: string, @Body() body: any) {
    const data = await this.service.evaluatePlan(novelId, body);
    return { code: 200, data };
  }

  @Post('adjust')
  async adjust(@Param('novelId') novelId: string, @Body() body: any) {
    const data = await this.service.adjustPlan(novelId, body);
    return { code: 200, data };
  }
}

import { Controller, Get, Post, Patch, Delete, Param, Body, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PlanningService } from './planning.service';
import { CreateStoryNodeDto, UpdateStoryNodeDto } from './dto/create-story-node.dto';
import { CreateStorylineDto, UpdateStorylineDto } from './dto/create-storyline.dto';
import { CreatePlotArcDto, UpdatePlotArcDto } from './dto/create-plot-arc.dto';
import { CreatePlotPointDto, UpdatePlotPointDto } from './dto/create-plot-point.dto';
import { CreateForeshadowDto, UpdateForeshadowDto } from './dto/create-foreshadow.dto';

@Controller('planning')
@UseGuards(JwtAuthGuard)
export class PlanningController {
  constructor(private readonly service: PlanningService) {}

  @Get('story-nodes/novel/:novelId') findAllStoryNodes(@Param('novelId') id: string, @CurrentUser('id') uid: string) { return this.service.findAllStoryNodes(id, uid); }
  @Get('story-nodes/:id') findOneStoryNode(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.findOneStoryNode(id, uid); }
  @Post('story-nodes') createStoryNode(@CurrentUser('id') uid: string, @Body() dto: CreateStoryNodeDto) { return this.service.createStoryNode(uid, dto); }
  @Patch('story-nodes/:id') updateStoryNode(@Param('id') id: string, @CurrentUser('id') uid: string, @Body() dto: UpdateStoryNodeDto) { return this.service.updateStoryNode(id, uid, dto); }
  @Delete('story-nodes/:id') removeStoryNode(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.removeStoryNode(id, uid); }

  @Get('storylines/novel/:novelId') findAllStorylines(@Param('novelId') id: string, @CurrentUser('id') uid: string) { return this.service.findAllStorylines(id, uid); }
  @Get('storylines/:id') findOneStoryline(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.findOneStoryline(id, uid); }
  @Post('storylines') createStoryline(@CurrentUser('id') uid: string, @Body() dto: CreateStorylineDto) { return this.service.createStoryline(uid, dto); }
  @Patch('storylines/:id') updateStoryline(@Param('id') id: string, @CurrentUser('id') uid: string, @Body() dto: UpdateStorylineDto) { return this.service.updateStoryline(id, uid, dto); }
  @Delete('storylines/:id') removeStoryline(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.removeStoryline(id, uid); }

  @Get('plot-arcs/novel/:novelId') findAllPlotArcs(@Param('novelId') id: string, @CurrentUser('id') uid: string) { return this.service.findAllPlotArcs(id, uid); }
  @Get('plot-arcs/:id') findOnePlotArc(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.findOnePlotArc(id, uid); }
  @Post('plot-arcs') createPlotArc(@CurrentUser('id') uid: string, @Body() dto: CreatePlotArcDto) { return this.service.createPlotArc(uid, dto); }
  @Patch('plot-arcs/:id') updatePlotArc(@Param('id') id: string, @CurrentUser('id') uid: string, @Body() dto: UpdatePlotArcDto) { return this.service.updatePlotArc(id, uid, dto); }
  @Delete('plot-arcs/:id') removePlotArc(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.removePlotArc(id, uid); }

  @Get('plot-points/novel/:novelId') findAllPlotPoints(@Param('novelId') id: string) { return this.service.findAllPlotPoints(id); }
  @Get('plot-points/:id') findOnePlotPoint(@Param('id') id: string) { return this.service.findOnePlotPoint(id); }
  @Post('plot-points') createPlotPoint(@Body() dto: CreatePlotPointDto) { return this.service.createPlotPoint(dto); }
  @Patch('plot-points/:id') updatePlotPoint(@Param('id') id: string, @Body() dto: UpdatePlotPointDto) { return this.service.updatePlotPoint(id, dto); }
  @Delete('plot-points/:id') removePlotPoint(@Param('id') id: string) { return this.service.removePlotPoint(id); }

  @Get('foreshadows/novel/:novelId') findAllForeshadows(@Param('novelId') id: string, @CurrentUser('id') uid: string) { return this.service.findAllForeshadows(id, uid); }
  @Get('foreshadows/:id') findOneForeshadow(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.findOneForeshadow(id, uid); }
  @Post('foreshadows') createForeshadow(@CurrentUser('id') uid: string, @Body() dto: CreateForeshadowDto) { return this.service.createForeshadow(uid, dto); }
  @Patch('foreshadows/:id') updateForeshadow(@Param('id') id: string, @CurrentUser('id') uid: string, @Body() dto: UpdateForeshadowDto) { return this.service.updateForeshadow(id, uid, dto); }
  @Delete('foreshadows/:id') removeForeshadow(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.removeForeshadow(id, uid); }
}

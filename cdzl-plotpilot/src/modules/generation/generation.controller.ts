import { Controller, Get, Post, Patch, Delete, Param, Body, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { GenerationService } from './generation.service';
import { CreateGenerationRunDto } from './dto/create-generation-run.dto';
import { CreateGenerationPresetDto, UpdateGenerationPresetDto } from './dto/create-generation-preset.dto';
import { CreateGenerationTemplateDto, UpdateGenerationTemplateDto } from './dto/create-generation-template.dto';

@Controller('generation')
@UseGuards(JwtAuthGuard)
export class GenerationController {
  constructor(private readonly service: GenerationService) {}

  @Get('runs/novel/:novelId') findAllRuns(@Param('novelId') id: string, @CurrentUser('id') uid: string) { return this.service.findAllRuns(id, uid); }
  @Get('runs/:id') findOneRun(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.findOneRun(id, uid); }
  @Post('runs') createRun(@CurrentUser('id') uid: string, @Body() dto: CreateGenerationRunDto) { return this.service.createRun(uid, dto); }
  @Post('generate') generate(@CurrentUser('id') uid: string, @Body() dto: CreateGenerationRunDto) { return this.service.generate(uid, dto); }

  @Get('presets/novel/:novelId') findAllPresets(@Param('novelId') id: string, @CurrentUser('id') uid: string) { return this.service.findAllPresets(id, uid); }
  @Get('presets/:id') findOnePreset(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.findOnePreset(id, uid); }
  @Post('presets') createPreset(@CurrentUser('id') uid: string, @Body() dto: CreateGenerationPresetDto) { return this.service.createPreset(uid, dto); }
  @Patch('presets/:id') updatePreset(@Param('id') id: string, @CurrentUser('id') uid: string, @Body() dto: UpdateGenerationPresetDto) { return this.service.updatePreset(id, uid, dto); }
  @Delete('presets/:id') removePreset(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.removePreset(id, uid); }

  @Get('templates/novel/:novelId') findAllTemplates(@Param('novelId') id: string, @CurrentUser('id') uid: string) { return this.service.findAllTemplates(id, uid); }
  @Get('templates/:id') findOneTemplate(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.findOneTemplate(id, uid); }
  @Post('templates') createTemplate(@CurrentUser('id') uid: string, @Body() dto: CreateGenerationTemplateDto) { return this.service.createTemplate(uid, dto); }
  @Patch('templates/:id') updateTemplate(@Param('id') id: string, @CurrentUser('id') uid: string, @Body() dto: UpdateGenerationTemplateDto) { return this.service.updateTemplate(id, uid, dto); }
  @Delete('templates/:id') removeTemplate(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.removeTemplate(id, uid); }
}

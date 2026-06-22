import { Controller, Get, Post, Patch, Delete, Param, Body, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { GenerationService } from './generation.service';
import { StoryPipelineService, GenerationResult } from './pipeline/story-pipeline.service';
import { EvolutionEngineService } from './engines/evolution-engine.service';
import { GovernanceEngineService, ContractResult } from './engines/governance-engine.service';
import { MemoryEngineService, NovelContext, CharacterContext, Memory } from './engines/memory-engine.service';
import { CreateGenerationRunDto } from './dto/create-generation-run.dto';
import { CreateGenerationPresetDto, UpdateGenerationPresetDto } from './dto/create-generation-preset.dto';
import { CreateGenerationTemplateDto, UpdateGenerationTemplateDto } from './dto/create-generation-template.dto';

/** 引擎管线所需的章节引用（仅传递必要字段） */
interface ChapterRef {
  id: string;
  novelId: string;
  userId: string;
  number: number;
  title: string;
  content: string;
  tensionScore: number;
}

/** 引擎管线所需的小说引用 */
interface NovelRef {
  id: string;
  userId: string;
  title: string;
  premise: string;
}

@Controller('generation')
@UseGuards(JwtAuthGuard)
export class GenerationController {
  constructor(
    private readonly service: GenerationService,
    private readonly pipeline: StoryPipelineService,
    private readonly evolution: EvolutionEngineService,
    private readonly governance: GovernanceEngineService,
    private readonly memory: MemoryEngineService,
  ) {}

  // ======================== Runs ========================
  @Get('runs/novel/:novelId') findAllRuns(@Param('novelId') id: string, @CurrentUser('id') uid: string) { return this.service.findAllRuns(id, uid); }
  @Get('runs/:id') findOneRun(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.findOneRun(id, uid); }
  @Post('runs') createRun(@CurrentUser('id') uid: string, @Body() dto: CreateGenerationRunDto) { return this.service.createRun(uid, dto); }
  @Post('generate') generate(@CurrentUser('id') uid: string, @Body() dto: CreateGenerationRunDto) { return this.service.generate(uid, dto); }

  // ======================== 十步管线 ========================
  @Post('pipeline/execute/:novelId/:chapterNumber')
  async executePipeline(
    @Param('novelId') novelId: string,
    @Param('chapterNumber') chapterNumber: number,
    @CurrentUser('id') uid: string,
  ): Promise<GenerationResult> {
    return this.pipeline.execute(novelId, chapterNumber, uid);
  }

  // ======================== Presets ========================
  @Get('presets/novel/:novelId') findAllPresets(@Param('novelId') id: string, @CurrentUser('id') uid: string) { return this.service.findAllPresets(id, uid); }
  @Get('presets/:id') findOnePreset(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.findOnePreset(id, uid); }
  @Post('presets') createPreset(@CurrentUser('id') uid: string, @Body() dto: CreateGenerationPresetDto) { return this.service.createPreset(uid, dto); }
  @Patch('presets/:id') updatePreset(@Param('id') id: string, @CurrentUser('id') uid: string, @Body() dto: UpdateGenerationPresetDto) { return this.service.updatePreset(id, uid, dto); }
  @Delete('presets/:id') removePreset(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.removePreset(id, uid); }

  // ======================== Templates ========================
  @Get('templates/novel/:novelId') findAllTemplates(@Param('novelId') id: string, @CurrentUser('id') uid: string) { return this.service.findAllTemplates(id, uid); }
  @Get('templates/:id') findOneTemplate(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.findOneTemplate(id, uid); }
  @Post('templates') createTemplate(@CurrentUser('id') uid: string, @Body() dto: CreateGenerationTemplateDto) { return this.service.createTemplate(uid, dto); }
  @Patch('templates/:id') updateTemplate(@Param('id') id: string, @CurrentUser('id') uid: string, @Body() dto: UpdateGenerationTemplateDto) { return this.service.updateTemplate(id, uid, dto); }
  @Delete('templates/:id') removeTemplate(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.removeTemplate(id, uid); }

  // ======================== Evolution Engine ========================
  @Post('evolution/character-states/:novelId/:chapterId')
  async evolveCharacterStates(@Param('novelId') novelId: string, @Param('chapterId') chapterId: string, @CurrentUser('id') uid: string) {
    const chapter: ChapterRef = { id: chapterId, novelId, userId: uid, number: 0, title: '', content: '', tensionScore: 50 };
    return this.evolution.evolveCharacterStates(novelId, chapter);
  }

  @Post('evolution/relationships/:novelId/:chapterId')
  async evolveRelationships(@Param('novelId') novelId: string, @Param('chapterId') chapterId: string, @CurrentUser('id') uid: string) {
    const chapter: ChapterRef = { id: chapterId, novelId, userId: uid, number: 0, title: '', content: '', tensionScore: 50 };
    return this.evolution.evolveRelationships(novelId, chapter);
  }

  // ======================== Governance Engine ========================
  @Post('governance/check/:novelId/:chapterId')
  async checkContract(@Param('novelId') novelId: string, @Param('chapterId') chapterId: string, @CurrentUser('id') uid: string): Promise<ContractResult> {
    const chapter: ChapterRef = { id: chapterId, novelId, userId: uid, number: 0, title: '', content: '', tensionScore: 50 };
    const novel: NovelRef = { id: novelId, userId: uid, title: '', premise: '' };
    return this.governance.enforceContract(chapter, novel);
  }

  // ======================== Memory Engine ========================
  @Get('memory/character/:novelId/:characterId')
  async getCharacterContext(@Param('novelId') novelId: string, @Param('characterId') characterId: string): Promise<CharacterContext> {
    return this.memory.compileCharacterContext(characterId, novelId);
  }

  @Get('memory/novel/:novelId')
  async getNovelContext(@Param('novelId') novelId: string): Promise<NovelContext> {
    return this.memory.compileAllContexts(novelId);
  }

  @Get('memory/character/:novelId/:characterId/memories')
  async getCharacterMemories(@Param('novelId') novelId: string, @Param('characterId') characterId: string): Promise<Memory[]> {
    return this.memory.extractKeyMemories(characterId, novelId);
  }
}

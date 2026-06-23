import {
  Controller, Get, Post, Patch, Delete, Param, Body, Query, HttpCode, HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiParam, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ManuscriptService } from './manuscript.service';
import { IndexChapterDto, SearchManuscriptDto, ReindexNovelDto } from './dto/manuscript.dto';
import { CreatePropDto } from './dto/create-prop.dto';
import { UpdatePropDto } from './dto/update-prop.dto';
import { EntityLexiconResponseDto } from './dto/entity-lexicon-response.dto';
import { ChapterMentionDto, ReindexMentionsDto } from './dto/chapter-mention.dto';

@ApiTags('Manuscript — 手稿实体管理')
@Controller('novels')
@ApiBearerAuth()
export class ManuscriptController {
  constructor(private readonly manuscriptService: ManuscriptService) {}

  // ============================================================
  // Entity Lexicon
  // ============================================================

  @Get(':novelId/manuscript/entity-lexicon')
  @ApiOperation({ summary: 'Get character+location+prop lexicon for a novel' })
  @ApiParam({ name: 'novelId', description: 'Novel ID' })
  @ApiResponse({ status: 200, description: 'Entity lexicon', type: EntityLexiconResponseDto })
  async getEntityLexicon(
    @Param('novelId') novelId: string,
    @CurrentUser('id') userId: string,
  ): Promise<EntityLexiconResponseDto> {
    return this.manuscriptService.getEntityLexicon(userId, novelId);
  }

  // ============================================================
  // Chapter Entity Mentions
  // ============================================================

  @Get(':novelId/chapters/:chapterNumber/entity-mentions')
  @ApiOperation({ summary: 'Get entity mentions for a chapter' })
  @ApiParam({ name: 'novelId', description: 'Novel ID' })
  @ApiParam({ name: 'chapterNumber', description: 'Chapter number' })
  @ApiResponse({ status: 200, description: 'Chapter entity mentions', type: [ChapterMentionDto] })
  async getChapterEntityMentions(
    @Param('novelId') novelId: string,
    @Param('chapterNumber') chapterNumber: number,
    @CurrentUser('id') userId: string,
  ) {
    return this.manuscriptService.getChapterEntityMentions(userId, novelId, chapterNumber);
  }

  @Post(':novelId/chapters/:chapterNumber/entity-mentions/reindex')
  @ApiOperation({ summary: 'Reindex entity mentions from chapter content' })
  @ApiParam({ name: 'novelId', description: 'Novel ID' })
  @ApiParam({ name: 'chapterNumber', description: 'Chapter number' })
  @ApiResponse({ status: 200, description: 'Reindexed mentions', type: [ChapterMentionDto] })
  async reindexChapterMentions(
    @Param('novelId') novelId: string,
    @Param('chapterNumber') chapterNumber: number,
    @Body() dto: ReindexMentionsDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.manuscriptService.reindexChapterMentions(userId, novelId, chapterNumber, dto.content);
  }

  // ============================================================
  // Bible Props CRUD
  // ============================================================

  @Get(':novelId/manuscript/props')
  @ApiOperation({ summary: 'List all bible props for a novel' })
  @ApiParam({ name: 'novelId', description: 'Novel ID' })
  async findAllProps(
    @Param('novelId') novelId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.manuscriptService.findAllProps(userId, novelId);
  }

  @Post(':novelId/manuscript/props')
  @ApiOperation({ summary: 'Create a bible prop' })
  @ApiParam({ name: 'novelId', description: 'Novel ID' })
  async createProp(
    @Param('novelId') novelId: string,
    @Body() dto: CreatePropDto,
    @CurrentUser('id') userId: string,
  ) {
    // Ensure novelId from path overrides body
    dto.novelId = novelId;
    return this.manuscriptService.createProp(userId, dto);
  }

  @Patch(':novelId/manuscript/props/:propId')
  @ApiOperation({ summary: 'Update a bible prop' })
  @ApiParam({ name: 'novelId', description: 'Novel ID' })
  @ApiParam({ name: 'propId', description: 'Prop ID' })
  async updateProp(
    @Param('novelId') novelId: string,
    @Param('propId') propId: string,
    @Body() dto: UpdatePropDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.manuscriptService.updateProp(userId, novelId, propId, dto);
  }

  @Delete(':novelId/manuscript/props/:propId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a bible prop' })
  @ApiParam({ name: 'novelId', description: 'Novel ID' })
  @ApiParam({ name: 'propId', description: 'Prop ID' })
  @ApiResponse({ status: 204, description: 'Prop deleted' })
  async deleteProp(
    @Param('novelId') novelId: string,
    @Param('propId') propId: string,
    @CurrentUser('id') userId: string,
  ): Promise<void> {
    await this.manuscriptService.deleteProp(userId, novelId, propId);
  }

  // ============================================================
  // Legacy manuscript index endpoints (preserved for backward compat)
  // ============================================================

  /** Index a chapter (extract entities from content) */
  @Post('manuscript/index')
  @ApiOperation({ summary: '[Legacy] Index a chapter — extract entities from content' })
  indexChapter(@Body() dto: IndexChapterDto, @CurrentUser('id') userId: string) {
    return this.manuscriptService.indexChapter(userId, dto.novelId, dto.chapterId);
  }

  /** List indexed entries for a novel */
  @Get('manuscript')
  @ApiOperation({ summary: '[Legacy] List indexed entries for a novel' })
  findAll(@Query('novelId') novelId: string, @CurrentUser('id') userId: string) {
    return this.manuscriptService.findAll(userId, novelId);
  }

  /** Search manuscript entries */
  @Get('manuscript/search')
  @ApiOperation({ summary: '[Legacy] Search manuscript entries' })
  search(@Query('q') q: string, @Query('novelId') novelId: string, @Query('entryType') entryType?: string, @CurrentUser('id') userId?: string) {
    return this.manuscriptService.search(userId || '', novelId, q, entryType);
  }

  /** Get all mentions of a specific entity */
  @Get('manuscript/entity/:entityType/:entityId')
  @ApiOperation({ summary: '[Legacy] Get all mentions of a specific entity' })
  getEntityMentions(@Param('entityType') entityType: string, @Param('entityId') entityId: string, @CurrentUser('id') userId: string) {
    return this.manuscriptService.getEntityMentions(userId, entityType, entityId);
  }

  /** Get all entries for a specific chapter */
  @Get('manuscript/chapter/:chapterId')
  @ApiOperation({ summary: '[Legacy] Get all entries for a specific chapter' })
  getChapterEntries(@Param('chapterId') chapterId: string, @CurrentUser('id') userId: string) {
    return this.manuscriptService.getChapterEntries(userId, chapterId);
  }

  /** Reindex entire novel */
  @Post('manuscript/reindex/:novelId')
  @ApiOperation({ summary: '[Legacy] Reindex entire novel' })
  reindexNovel(@Param('novelId') novelId: string, @CurrentUser('id') userId: string) {
    return this.manuscriptService.reindexNovel(userId, novelId);
  }
}

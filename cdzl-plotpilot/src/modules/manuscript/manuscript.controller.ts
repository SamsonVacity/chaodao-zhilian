import { Controller, Get, Post, Param, Body, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { ManuscriptService } from './manuscript.service';
import { IndexChapterDto, ReindexNovelDto } from './dto/manuscript.dto';

@Controller('manuscript')
@UseGuards(JwtAuthGuard)
export class ManuscriptController {
  constructor(private readonly manuscriptService: ManuscriptService) {}

  /** Index a chapter (extract entities from content) */
  @Post('index')
  indexChapter(@Body() dto: IndexChapterDto) {
    return this.manuscriptService.indexChapter(dto.novelId, dto.chapterId);
  }

  /** List indexed entries for a novel */
  @Get()
  findAll(@Query('novelId') novelId: string) {
    return this.manuscriptService.findAll(novelId);
  }

  /** Search manuscript entries */
  @Get('search')
  search(@Query('q') q: string, @Query('novelId') novelId: string, @Query('entryType') entryType?: string) {
    return this.manuscriptService.search(novelId, q, entryType);
  }

  /** Get all mentions of a specific entity */
  @Get('entity/:entityType/:entityId')
  getEntityMentions(@Param('entityType') entityType: string, @Param('entityId') entityId: string) {
    return this.manuscriptService.getEntityMentions(entityType, entityId);
  }

  /** Get all entries for a specific chapter */
  @Get('chapter/:chapterId')
  getChapterEntries(@Param('chapterId') chapterId: string) {
    return this.manuscriptService.getChapterEntries(chapterId);
  }

  /** Reindex entire novel */
  @Post('reindex/:novelId')
  reindexNovel(@Param('novelId') novelId: string) {
    return this.manuscriptService.reindexNovel(novelId);
  }
}

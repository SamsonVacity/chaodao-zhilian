import {
  Controller, Get, Post, Patch, Delete, Param, Body, UseGuards,
} from '@nestjs/common';
import { ChaptersService } from './chapters.service';
import { StyleAnalyzerService, StyleReport, StyleDriftResult } from './style-analyzer.service';
import { ChapterReviewService, ChapterReview, ConsistencyCheck, RevisionSuggestion } from './chapter-review.service';
import { CreateChapterDto } from './dto/create-chapter.dto';
import { UpdateChapterDto } from './dto/update-chapter.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

/** 章节评审/风格分析所需的小说摘要引用 */
interface NovelSummary {
  id: string;
  title: string;
  premise: string;
}

@Controller('novels/:novelId/chapters')
@UseGuards(JwtAuthGuard)
export class ChaptersController {
  constructor(
    private readonly chaptersService: ChaptersService,
    private readonly styleAnalyzer: StyleAnalyzerService,
    private readonly chapterReview: ChapterReviewService,
  ) {}

  // ======================== 原有 CRUD ========================
  @Get()
  async findByNovel(@Param('novelId') novelId: string, @CurrentUser('id') userId: string) {
    return this.chaptersService.findByNovel(novelId, userId);
  }

  @Get(':id')
  async findOne(@Param('novelId') novelId: string, @Param('id') id: string, @CurrentUser('id') userId: string) {
    return this.chaptersService.findOneByNovel(novelId, id, userId);
  }

  @Post()
  async create(@Param('novelId') novelId: string, @Body() dto: CreateChapterDto, @CurrentUser('id') userId: string) {
    return this.chaptersService.create(novelId, dto, userId);
  }

  @Patch(':id')
  async update(@Param('novelId') novelId: string, @Param('id') id: string, @Body() dto: UpdateChapterDto, @CurrentUser('id') userId: string) {
    return this.chaptersService.update(novelId, id, dto, userId);
  }

  @Delete(':id')
  async remove(@Param('novelId') novelId: string, @Param('id') id: string, @CurrentUser('id') userId: string) {
    await this.chaptersService.remove(novelId, id, userId);
    return { message: 'Chapter deleted successfully' };
  }

  // ======================== 风格分析 ========================
  @Get('style/baseline')
  async buildStyleBaseline(@Param('novelId') novelId: string) {
    return this.styleAnalyzer.buildStyleBaseline(novelId);
  }

  @Get(':id/style')
  async analyzeChapterStyle(@Param('id') id: string, @CurrentUser('id') userId: string) {
    const chapter = await this.chaptersService.findOneByNovel('', id, userId);
    return this.styleAnalyzer.analyzeChapterStyle(chapter);
  }

  @Get(':id/style/drift')
  async detectStyleDrift(@Param('novelId') novelId: string, @Param('id') id: string, @CurrentUser('id') userId: string): Promise<StyleDriftResult> {
    const chapter = await this.chaptersService.findOneByNovel(novelId, id, userId);
    const baseline = await this.styleAnalyzer.buildStyleBaseline(novelId);
    return this.styleAnalyzer.detectStyleDrift(chapter, baseline);
  }

  @Get('style/report')
  async getStyleReport(@Param('novelId') novelId: string): Promise<StyleReport> {
    return this.styleAnalyzer.getStyleReport(novelId);
  }

  // ======================== 章节评审 ========================
  @Get(':id/review')
  async reviewChapter(@Param('novelId') novelId: string, @Param('id') id: string, @CurrentUser('id') userId: string): Promise<ChapterReview> {
    const chapter = await this.chaptersService.findOneByNovel(novelId, id, userId);
    const novel: NovelSummary = { id: novelId, title: '', premise: '' };
    return this.chapterReview.reviewChapter(chapter, novel);
  }

  @Get(':id/consistency')
  async checkConsistency(@Param('novelId') novelId: string, @Param('id') id: string, @CurrentUser('id') userId: string): Promise<ConsistencyCheck> {
    const chapter = await this.chaptersService.findOneByNovel(novelId, id, userId);
    const novel: NovelSummary = { id: novelId, title: '', premise: '' };
    return this.chapterReview.checkNarrativeConsistency(chapter, novel);
  }

  @Get(':id/revisions')
  async suggestRevisions(@Param('novelId') novelId: string, @Param('id') id: string, @CurrentUser('id') userId: string): Promise<RevisionSuggestion[]> {
    const chapter = await this.chaptersService.findOneByNovel(novelId, id, userId);
    const novel: NovelSummary = { id: novelId, title: '', premise: '' };
    const review = await this.chapterReview.reviewChapter(chapter, novel);
    return this.chapterReview.suggestRevisions(chapter, review);
  }
}

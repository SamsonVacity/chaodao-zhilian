import {
  Controller, Get, Post, Patch, Delete, Param, Body, UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { KnowledgeService } from './knowledge.service';
import { CreateTripleDto, UpdateTripleDto } from './dto/create-triple.dto';
import { CreateChapterSummaryDto, UpdateChapterSummaryDto } from './dto/create-chapter-summary.dto';
import { CreateKnowledgeNoteDto, UpdateKnowledgeNoteDto } from './dto/create-knowledge-note.dto';

@Controller('knowledge')
@UseGuards(JwtAuthGuard)
export class KnowledgeController {
  constructor(private readonly service: KnowledgeService) {}

  @Get('triples/novel/:novelId')
  findAllTriples(@Param('novelId') novelId: string, @CurrentUser('id') userId: string) { return this.service.findAllTriples(novelId, userId); }
  @Get('triples/:id')
  findOneTriple(@Param('id') id: string, @CurrentUser('id') userId: string) { return this.service.findOneTriple(id, userId); }
  @Post('triples')
  createTriple(@CurrentUser('id') userId: string, @Body() dto: CreateTripleDto) { return this.service.createTriple(userId, dto); }
  @Patch('triples/:id')
  updateTriple(@Param('id') id: string, @CurrentUser('id') userId: string, @Body() dto: UpdateTripleDto) { return this.service.updateTriple(id, userId, dto); }
  @Delete('triples/:id')
  removeTriple(@Param('id') id: string, @CurrentUser('id') userId: string) { return this.service.removeTriple(id, userId); }

  @Get('chapter-summaries/novel/:novelId')
  findAllChapterSummaries(@Param('novelId') novelId: string) { return this.service.findAllChapterSummaries(novelId); }
  @Get('chapter-summaries/:id')
  findOneChapterSummary(@Param('id') id: string) { return this.service.findOneChapterSummary(id); }
  @Post('chapter-summaries')
  createChapterSummary(@Body() dto: CreateChapterSummaryDto) { return this.service.createChapterSummary(dto); }
  @Patch('chapter-summaries/:id')
  updateChapterSummary(@Param('id') id: string, @Body() dto: UpdateChapterSummaryDto) { return this.service.updateChapterSummary(id, dto); }
  @Delete('chapter-summaries/:id')
  removeChapterSummary(@Param('id') id: string) { return this.service.removeChapterSummary(id); }

  @Get('notes/novel/:novelId')
  findAllNotes(@Param('novelId') novelId: string, @CurrentUser('id') userId: string) { return this.service.findAllNotes(novelId, userId); }
  @Get('notes/:id')
  findOneNote(@Param('id') id: string, @CurrentUser('id') userId: string) { return this.service.findOneNote(id, userId); }
  @Post('notes')
  createNote(@CurrentUser('id') userId: string, @Body() dto: CreateKnowledgeNoteDto) { return this.service.createNote(userId, dto); }
  @Patch('notes/:id')
  updateNote(@Param('id') id: string, @CurrentUser('id') userId: string, @Body() dto: UpdateKnowledgeNoteDto) { return this.service.updateNote(id, userId, dto); }
  @Delete('notes/:id')
  removeNote(@Param('id') id: string, @CurrentUser('id') userId: string) { return this.service.removeNote(id, userId); }
}

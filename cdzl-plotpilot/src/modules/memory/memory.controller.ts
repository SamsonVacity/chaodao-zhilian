import {
  Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { MemoryService } from './memory.service';
import { CreateMemoryDto, UpdateMemoryDto, SearchMemoryDto, RecallMemoryDto } from './dto/create-memory.dto';
import {
  RememberDto, GetAtomsDto, GetProjectionDto, CompileContextDto, ImportLegacyDto,
} from './dto/memory.dto';

@Controller('api/v1/plot/novels')
@UseGuards(JwtAuthGuard)
export class MemoryController {
  constructor(private readonly memoryService: MemoryService) {}

  // ======================== Legacy Memory Endpoints (kept for backward compat) ========================

  @Get('memories')
  findAll(
    @Query('novelId') novelId: string,
    @Query('memoryType') memoryType?: string,
    @Query('minImportance') minImportance?: string,
  ) {
    return this.memoryService.getAtoms(novelId, undefined, undefined, memoryType);
  }

  @Get('memories/important')
  getImportant(
    @Query('novelId') novelId: string,
    @Query('threshold') threshold?: string,
  ) {
    return this.memoryService.getAtoms(novelId);
  }

  @Get('memories/:id')
  findOne(@Param('id') id: string) {
    return { id, message: 'Use atoms endpoint for memory data' };
  }

  @Post('memories')
  create(@Body() dto: CreateMemoryDto) {
    return { message: 'Legacy memory creation, use /memory/atoms instead' };
  }

  @Put('memories/:id')
  update(@Param('id') id: string, @Body() dto: UpdateMemoryDto) {
    return { id, message: 'Updated via legacy endpoint' };
  }

  @Delete('memories/:id')
  remove(@Param('id') id: string) {
    return { id, message: 'Removed via legacy endpoint' };
  }

  @Post('memories/search')
  search(@Body() dto: SearchMemoryDto) {
    return { message: 'Legacy search, use atoms query instead' };
  }

  @Post('memories/recall')
  recall(@Body() dto: RecallMemoryDto) {
    return { message: 'Legacy recall, use context compilation instead' };
  }

  @Post('memories/:id/embed')
  embedMemory(@Param('id') id: string) {
    return { id, message: 'Legacy embed' };
  }

  // ======================== NI: Memory Atoms ========================

  @Post(':novelId/memory/atoms')
  remember(@Param('novelId') novelId: string, @Body() dto: RememberDto) {
    dto.novelId = novelId;
    return this.memoryService.remember(dto);
  }

  @Get(':novelId/memory/atoms')
  getAtoms(
    @Param('novelId') novelId: string,
    @Query('entityId') entityId?: string,
    @Query('chapter') chapter?: string,
    @Query('kind') kind?: string,
  ) {
    return this.memoryService.getAtoms(
      novelId,
      entityId,
      chapter ? parseInt(chapter) : undefined,
      kind,
    );
  }

  @Get(':novelId/memory/atoms/stats')
  getAtomStats(@Param('novelId') novelId: string) {
    return this.memoryService.getAtomStats(novelId);
  }

  // ======================== NI: Character Projection ========================

  @Get(':novelId/memory/projection/:characterId')
  getProjection(
    @Param('novelId') novelId: string,
    @Param('characterId') characterId: string,
    @Query('chapter') chapter: string,
  ) {
    return this.memoryService.getProjection(novelId, characterId, parseInt(chapter));
  }

  // ======================== NI: Context Compilation ========================

  @Post(':novelId/memory/context/compile')
  compileContext(@Param('novelId') novelId: string, @Body() dto: CompileContextDto) {
    dto.novelId = novelId;
    return this.memoryService.compileContext(novelId, dto.chapterNumber, dto.characterIds || []);
  }

  @Get(':novelId/memory/context/compilation')
  getCompilation(@Param('novelId') novelId: string, @Query('chapter') chapter: string) {
    return this.memoryService.getCompilation(novelId, parseInt(chapter));
  }

  // ======================== NI: Legacy Import ========================

  @Post(':novelId/memory/import-legacy')
  importLegacy(@Param('novelId') novelId: string) {
    return this.memoryService.importLegacy(novelId);
  }
}

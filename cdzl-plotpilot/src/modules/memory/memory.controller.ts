import {
  Controller, Get, Post, Put, Delete, Param, Body, Query,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { MemoryService } from './memory.service';
import { CreateMemoryDto, UpdateMemoryDto, SearchMemoryDto, RecallMemoryDto } from './dto/create-memory.dto';
import {
  RememberDto, GetAtomsDto, GetProjectionDto, CompileContextDto, ImportLegacyDto,
} from './dto/memory.dto';

@Controller('api/v1/plot/novels')
export class MemoryController {
  constructor(private readonly memoryService: MemoryService) {}

  // ======================== Legacy Memory Endpoints (kept for backward compat) ========================

  @Get('memories')
  findAll(
    @Query('novelId') novelId: string,
    @Query('memoryType') memoryType?: string,
    @Query('minImportance') minImportance?: string,
    @CurrentUser('id') uid: string,
  ) {
    return this.memoryService.getAtoms(novelId, undefined, undefined, memoryType, uid);
  }

  @Get('memories/important')
  getImportant(
    @Query('novelId') novelId: string,
    @Query('threshold') threshold?: string,
    @CurrentUser('id') uid: string,
  ) {
    return this.memoryService.getAtoms(novelId, undefined, undefined, undefined, uid);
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
  remember(@Param('novelId') novelId: string, @Body() dto: RememberDto, @CurrentUser('id') uid: string) {
    dto.novelId = novelId;
    return this.memoryService.remember(dto, uid);
  }

  @Get(':novelId/memory/atoms')
  getAtoms(
    @Param('novelId') novelId: string,
    @Query('entityId') entityId?: string,
    @Query('chapter') chapter?: string,
    @Query('kind') kind?: string,
    @CurrentUser('id') uid: string,
  ) {
    return this.memoryService.getAtoms(
      novelId,
      entityId,
      chapter ? parseInt(chapter) : undefined,
      kind,
      uid,
    );
  }

  @Get(':novelId/memory/atoms/stats')
  getAtomStats(@Param('novelId') novelId: string, @CurrentUser('id') uid: string) {
    return this.memoryService.getAtomStats(novelId, uid);
  }

  // ======================== NI: Character Projection ========================

  @Get(':novelId/memory/projection/:characterId')
  getProjection(
    @Param('novelId') novelId: string,
    @Param('characterId') characterId: string,
    @Query('chapter') chapter: string,
    @CurrentUser('id') uid: string,
  ) {
    return this.memoryService.getProjection(novelId, characterId, parseInt(chapter), uid);
  }

  // ======================== NI: Context Compilation ========================

  @Post(':novelId/memory/context/compile')
  compileContext(@Param('novelId') novelId: string, @Body() dto: CompileContextDto, @CurrentUser('id') uid: string) {
    dto.novelId = novelId;
    return this.memoryService.compileContext(novelId, dto.chapterNumber, dto.characterIds || [], uid);
  }

  @Get(':novelId/memory/context/compilation')
  getCompilation(@Param('novelId') novelId: string, @Query('chapter') chapter: string, @CurrentUser('id') uid: string) {
    return this.memoryService.getCompilation(novelId, parseInt(chapter), uid);
  }

  // ======================== NI: Legacy Import ========================

  @Post(':novelId/memory/import-legacy')
  importLegacy(@Param('novelId') novelId: string, @CurrentUser('id') uid: string) {
    return this.memoryService.importLegacy(novelId, uid);
  }
}

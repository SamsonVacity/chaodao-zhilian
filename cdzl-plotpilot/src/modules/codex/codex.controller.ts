import { Controller, Get, Post, Put, Delete, Param, Body, Query } from '@nestjs/common';
import { CodexService } from './codex.service';
import { CreateCodexEntryDto, UpdateCodexEntryDto, SearchCodexDto } from './dto/codex-entry.dto';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';

@Controller('codex')
export class CodexController {
  constructor(private readonly codexService: CodexService) {}

  /** Create a codex entry */
  @Post()
  create(@CurrentUser('id') uid: string, @Body() dto: CreateCodexEntryDto) {
    return this.codexService.create(uid, dto);
  }

  /** List codex entries, optionally filtered by novelId */
  @Get()
  findAll(@CurrentUser('id') uid: string, @Query('novelId') novelId?: string) {
    return this.codexService.findAll(uid, novelId);
  }

  /** Get a single codex entry */
  @Get(':id')
  findOne(@CurrentUser('id') uid: string, @Param('id') id: string) {
    return this.codexService.findOne(uid, id);
  }

  /** Update a codex entry */
  @Put(':id')
  update(@CurrentUser('id') uid: string, @Param('id') id: string, @Body() dto: UpdateCodexEntryDto) {
    return this.codexService.update(uid, id, dto);
  }

  /** Delete a codex entry */
  @Delete(':id')
  remove(@CurrentUser('id') uid: string, @Param('id') id: string) {
    return this.codexService.remove(uid, id);
  }

  /** List distinct categories for a novel */
  @Get('categories/:novelId')
  getCategories(@CurrentUser('id') uid: string, @Param('novelId') novelId: string) {
    return this.codexService.getCategories(uid, novelId);
  }

  /** Search codex entries */
  @Post('search')
  search(@CurrentUser('id') uid: string, @Body() dto: SearchCodexDto) {
    return this.codexService.search(uid, dto);
  }
}

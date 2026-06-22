import { Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CodexService } from './codex.service';
import { CreateCodexEntryDto, UpdateCodexEntryDto, SearchCodexDto } from './dto/codex-entry.dto';

@Controller('codex')
@UseGuards(JwtAuthGuard)
export class CodexController {
  constructor(private readonly codexService: CodexService) {}

  /** Create a codex entry */
  @Post()
  create(@Body() dto: CreateCodexEntryDto) {
    return this.codexService.create(dto);
  }

  /** List codex entries, optionally filtered by novelId */
  @Get()
  findAll(@Query('novelId') novelId?: string) {
    return this.codexService.findAll(novelId);
  }

  /** Get a single codex entry */
  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.codexService.findOne(id);
  }

  /** Update a codex entry */
  @Put(':id')
  update(@Param('id') id: string, @Body() dto: UpdateCodexEntryDto) {
    return this.codexService.update(id, dto);
  }

  /** Delete a codex entry */
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.codexService.remove(id);
  }

  /** List distinct categories for a novel */
  @Get('categories/:novelId')
  getCategories(@Param('novelId') novelId: string) {
    return this.codexService.getCategories(novelId);
  }

  /** Search codex entries */
  @Post('search')
  search(@Body() dto: SearchCodexDto) {
    return this.codexService.search(dto);
  }
}

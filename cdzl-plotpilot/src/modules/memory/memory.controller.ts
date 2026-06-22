import {
  Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { MemoryService } from './memory.service';
import { CreateMemoryDto, UpdateMemoryDto, SearchMemoryDto, RecallMemoryDto } from './dto/create-memory.dto';

@Controller('memories')
@UseGuards(JwtAuthGuard)
export class MemoryController {
  constructor(private readonly memoryService: MemoryService) {}

  @Get()
  findAll(
    @Query('novelId') novelId: string,
    @Query('memoryType') memoryType?: string,
    @Query('minImportance') minImportance?: string,
  ) {
    return this.memoryService.findAll(novelId, {
      memoryType,
      minImportance: minImportance ? parseInt(minImportance) : undefined,
    });
  }

  @Get('important')
  getImportant(
    @Query('novelId') novelId: string,
    @Query('threshold') threshold?: string,
  ) {
    return this.memoryService.getImportant(novelId, threshold ? parseInt(threshold) : undefined);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.memoryService.findOne(id);
  }

  @Post()
  create(@Body() dto: CreateMemoryDto) {
    return this.memoryService.create(dto);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() dto: UpdateMemoryDto) {
    return this.memoryService.update(id, dto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.memoryService.remove(id);
  }

  @Post('search')
  search(@Body() dto: SearchMemoryDto) {
    return this.memoryService.search(dto);
  }

  @Post('recall')
  recall(@Body() dto: RecallMemoryDto) {
    return this.memoryService.recall(dto);
  }

  @Post(':id/embed')
  embedMemory(@Param('id') id: string) {
    return this.memoryService.embedMemory(id);
  }
}

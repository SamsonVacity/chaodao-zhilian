import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { ChapterElementService } from './chapter-element.service';
import { CreateChapterElementDto } from './dto/create-chapter-element.dto';
import { UpdateChapterElementDto } from './dto/update-chapter-element.dto';

@Controller('novels/:novelId/chapters/:chapterNumber/elements')
@UseGuards(JwtAuthGuard)
export class ChapterElementController {
  constructor(private readonly elementService: ChapterElementService) {}

  /** List all elements for a chapter, optionally filtered by element_type */
  @Get()
  findAll(
    @Param('novelId') novelId: string,
    @Param('chapterNumber') chapterNumber: number,
    @Query('type') type?: string,
  ) {
    return this.elementService.findAll(novelId, chapterNumber, type);
  }

  /** Create element association */
  @Post()
  create(@Body() dto: CreateChapterElementDto) {
    return this.elementService.create(dto);
  }

  /** Update element */
  @Patch(':elementId')
  update(
    @Param('novelId') novelId: string,
    @Param('chapterNumber') chapterNumber: number,
    @Param('elementId') elementId: string,
    @Body() dto: UpdateChapterElementDto,
  ) {
    return this.elementService.update(novelId, chapterNumber, elementId, dto);
  }

  /** Delete element */
  @Delete(':elementId')
  remove(
    @Param('novelId') novelId: string,
    @Param('chapterNumber') chapterNumber: number,
    @Param('elementId') elementId: string,
  ) {
    return this.elementService.remove(novelId, chapterNumber, elementId);
  }
}

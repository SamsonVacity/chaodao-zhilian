import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ChapterElementService } from './chapter-element.service';
import { CreateChapterElementDto } from './dto/create-chapter-element.dto';
import { UpdateChapterElementDto } from './dto/update-chapter-element.dto';

@Controller('novels/:novelId/chapters/:chapterNumber/elements')
export class ChapterElementController {
  constructor(private readonly elementService: ChapterElementService) {}

  /** List all elements for a chapter, optionally filtered by element_type */
  @Get()
  findAll(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Param('chapterNumber') chapterNumber: number,
    @Query('type') type?: string,
  ) {
    return this.elementService.findAll(uid, novelId, chapterNumber, type);
  }

  /** Create element association */
  @Post()
  create(@CurrentUser('id') uid: string, @Body() dto: CreateChapterElementDto) {
    return this.elementService.create(uid, dto);
  }

  /** Update element */
  @Patch(':elementId')
  update(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Param('chapterNumber') chapterNumber: number,
    @Param('elementId') elementId: string,
    @Body() dto: UpdateChapterElementDto,
  ) {
    return this.elementService.update(uid, novelId, chapterNumber, elementId, dto);
  }

  /** Delete element */
  @Delete(':elementId')
  remove(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Param('chapterNumber') chapterNumber: number,
    @Param('elementId') elementId: string,
  ) {
    return this.elementService.remove(uid, novelId, chapterNumber, elementId);
  }
}

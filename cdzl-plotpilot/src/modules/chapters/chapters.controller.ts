import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  UseGuards,
} from '@nestjs/common';
import { ChaptersService } from './chapters.service';
import { CreateChapterDto } from './dto/create-chapter.dto';
import { UpdateChapterDto } from './dto/update-chapter.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@Controller('novels/:novelId/chapters')
@UseGuards(JwtAuthGuard)
export class ChaptersController {
  constructor(private readonly chaptersService: ChaptersService) {}

  @Get()
  async findByNovel(
    @Param('novelId') novelId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.chaptersService.findByNovel(novelId, userId);
  }

  @Get(':id')
  async findOne(
    @Param('novelId') novelId: string,
    @Param('id') id: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.chaptersService.findOneByNovel(novelId, id, userId);
  }

  @Post()
  async create(
    @Param('novelId') novelId: string,
    @Body() dto: CreateChapterDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.chaptersService.create(novelId, dto, userId);
  }

  @Patch(':id')
  async update(
    @Param('novelId') novelId: string,
    @Param('id') id: string,
    @Body() dto: UpdateChapterDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.chaptersService.update(novelId, id, dto, userId);
  }

  @Delete(':id')
  async remove(
    @Param('novelId') novelId: string,
    @Param('id') id: string,
    @CurrentUser('id') userId: string,
  ) {
    await this.chaptersService.remove(novelId, id, userId);
    return { message: 'Chapter deleted successfully' };
  }
}

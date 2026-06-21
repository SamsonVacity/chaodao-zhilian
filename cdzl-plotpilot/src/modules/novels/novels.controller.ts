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
import { NovelsService } from './novels.service';
import { CreateNovelDto } from './dto/create-novel.dto';
import { UpdateNovelDto } from './dto/update-novel.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@Controller('novels')
@UseGuards(JwtAuthGuard)
export class NovelsController {
  constructor(private readonly novelsService: NovelsService) {}

  @Get()
  async findAll(@CurrentUser('id') userId: string) {
    return this.novelsService.findAllByUser(userId);
  }

  @Get(':id')
  async findOne(
    @Param('id') id: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.novelsService.findOneByUser(id, userId);
  }

  @Post()
  async create(
    @Body() dto: CreateNovelDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.novelsService.create(dto, userId);
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateNovelDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.novelsService.updateByUser(id, dto, userId);
  }

  @Delete(':id')
  async remove(
    @Param('id') id: string,
    @CurrentUser('id') userId: string,
  ) {
    await this.novelsService.removeByUser(id, userId);
    return { message: 'Novel deleted successfully' };
  }
}

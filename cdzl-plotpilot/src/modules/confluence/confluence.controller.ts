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
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ConfluenceService } from './confluence.service';
import { CreateConfluenceDto } from './dto/create-confluence.dto';
import { UpdateConfluenceDto } from './dto/update-confluence.dto';
import { ResolveConfluenceDto } from './dto/resolve-confluence.dto';

@Controller('api/v1/novels/:novelId/confluence')
@UseGuards(JwtAuthGuard)
export class ConfluenceController {
  constructor(private readonly confluenceService: ConfluenceService) {}

  @Get()
  findAll(
    @Param('novelId') novelId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.confluenceService.findAll(novelId, userId);
  }

  @Post()
  create(
    @Param('novelId') novelId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: CreateConfluenceDto,
  ) {
    return this.confluenceService.create(userId, { ...dto, novelId });
  }

  @Get(':id')
  findOne(
    @Param('id') id: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.confluenceService.findOne(id, userId);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @CurrentUser('id') userId: string,
    @Body() dto: UpdateConfluenceDto,
  ) {
    return this.confluenceService.update(id, userId, dto);
  }

  @Delete(':id')
  remove(
    @Param('id') id: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.confluenceService.remove(id, userId);
  }

  @Post(':id/resolve')
  resolve(
    @Param('id') id: string,
    @CurrentUser('id') userId: string,
    @Body() dto: ResolveConfluenceDto,
  ) {
    return this.confluenceService.resolve(id, userId, dto);
  }
}

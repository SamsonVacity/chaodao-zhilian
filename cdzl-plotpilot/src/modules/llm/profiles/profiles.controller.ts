import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
} from '@nestjs/common';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { LlmProfilesService } from './profiles.service';
import { CreateLlmProfileDto } from './dto/create-profile.dto';
import { UpdateLlmProfileDto } from './dto/update-profile.dto';

@Controller('llm-profiles')
export class LlmProfilesController {
  constructor(private readonly profilesService: LlmProfilesService) {}

  @Get()
  async findAll(@CurrentUser('id') uid: string) {
    return this.profilesService.findAll(uid);
  }

  @Get(':id')
  async findOne(@Param('id') id: string, @CurrentUser('id') uid: string) {
    return this.profilesService.findOne(uid, id);
  }

  @Post()
  async create(@Body() dto: CreateLlmProfileDto, @CurrentUser('id') uid: string) {
    return this.profilesService.create(uid, dto);
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body() dto: UpdateLlmProfileDto, @CurrentUser('id') uid: string) {
    return this.profilesService.update(uid, id, dto);
  }

  @Delete(':id')
  async remove(@Param('id') id: string, @CurrentUser('id') uid: string) {
    await this.profilesService.remove(uid, id);
    return { message: 'LLM profile deleted successfully' };
  }
}

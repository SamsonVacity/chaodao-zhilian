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
import { LlmProfilesService } from './profiles.service';
import { CreateLlmProfileDto } from './dto/create-profile.dto';
import { UpdateLlmProfileDto } from './dto/update-profile.dto';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';

@Controller('llm-profiles')
@UseGuards(JwtAuthGuard)
export class LlmProfilesController {
  constructor(private readonly profilesService: LlmProfilesService) {}

  @Get()
  async findAll() {
    return this.profilesService.findAll();
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    return this.profilesService.findOne(id);
  }

  @Post()
  async create(@Body() dto: CreateLlmProfileDto) {
    return this.profilesService.create(dto);
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body() dto: UpdateLlmProfileDto) {
    return this.profilesService.update(id, dto);
  }

  @Delete(':id')
  async remove(@Param('id') id: string) {
    await this.profilesService.remove(id);
    return { message: 'LLM profile deleted successfully' };
  }
}
